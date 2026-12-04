import type { MissionStage, NetMission } from './types.js';

export const CORE_COUNT = 3;
export const SWITCH_COUNT = 3;
/** All three breakers must be flipped inside this window. */
export const BREAKER_WINDOW_MS = 20_000;
export const EVAC_PAD_RADIUS = 3.4;

export interface MissionResult {
  ok: boolean;
  message: string;
  event?: 'power' | 'code' | 'door' | 'victory' | 'failed' | 'trip';
}

/**
 * Pure, deterministic mission state machine. The server owns one instance per
 * room; tests drive it directly so the rules are covered without networking.
 */
export class Mission {
  readonly sockets: boolean[] = Array.from({ length: CORE_COUNT }, () => false);
  readonly switches: boolean[] = Array.from({ length: SWITCH_COUNT }, () => false);
  readonly code: string;
  stage: MissionStage = 'collect';
  codeKnown = false;
  extractionOpen = false;
  message = 'Restore the facility: find three generator cores.';
  private switchOnTimes: number[] = [];
  private coreCount = 0;

  constructor(code: string) {
    this.code = code;
  }

  get coresPlaced(): number {
    return this.sockets.filter(Boolean).length;
  }

  /** Returns the first free socket index, or -1. */
  firstFreeSocket(): number {
    return this.sockets.findIndex((filled) => !filled);
  }

  placeCore(socketIndex: number): MissionResult {
    if (this.stage === 'success' || this.stage === 'failed') {
      return { ok: false, message: 'Mission already resolved.' };
    }
    if (this.stage !== 'collect' && this.stage !== 'power') {
      return { ok: false, message: 'The generator is already running.' };
    }
    if (socketIndex < 0 || socketIndex >= CORE_COUNT) {
      return { ok: false, message: 'That socket does not exist.' };
    }
    if (this.sockets[socketIndex]) {
      return { ok: false, message: 'That socket is already powered.' };
    }
    this.sockets[socketIndex] = true;
    this.coreCount++;
    if (this.coresPlaced >= CORE_COUNT) {
      this.stage = 'power';
      this.message = 'Cores installed. Flip all three breakers together.';
      return { ok: true, message: 'Cores installed — all three breakers, quickly!', event: 'power' };
    }
    this.message = `Core installed (${this.coresPlaced}/${CORE_COUNT}).`;
    return { ok: true, message: this.message };
  }

  /** Returns the socket the player can install a core into. */
  nextSocket(): number {
    return this.firstFreeSocket();
  }

  setSwitch(index: number, on: boolean, now: number): MissionResult {
    if (this.stage !== 'power') {
      if (this.stage === 'collect') return { ok: false, message: 'No power: install all three cores first.' };
      if (this.stage === 'control' || this.stage === 'extract' || this.stage === 'success') {
        return { ok: false, message: 'Power is already online.' };
      }
      return { ok: false, message: 'The breaker panel is dead.' };
    }
    if (index < 0 || index >= SWITCH_COUNT) return { ok: false, message: 'Unknown breaker.' };

    if (on) {
      if (!this.switches[index]) {
        this.switches[index] = true;
        this.switchOnTimes.push(now);
        this.switchOnTimes.sort((a, b) => a - b);
      }
    } else {
      this.switches[index] = false;
      if (this.switchOnTimes.length > 0) this.switchOnTimes.shift();
    }

    const allOn = this.switches.every(Boolean);
    if (allOn) {
      const windowStart = this.switchOnTimes[0] ?? now;
      if (now - windowStart <= BREAKER_WINDOW_MS) {
        this.stage = 'control';
        this.message = 'Power restored. Access the control room for the extraction code.';
        return { ok: true, message: 'POWER RESTORED', event: 'power' };
      }
      this.resetSwitches();
      return {
        ok: false,
        message: 'Breaker tripped — flip all three within 20 seconds.',
        event: 'trip',
      };
    }

    this.message = `Breakers online: ${this.switches.filter(Boolean).length}/${SWITCH_COUNT}.`;
    return { ok: true, message: this.message };
  }

  /** Breakers fall back down if the window expires without success. */
  tick(now: number): void {
    if (this.stage !== 'power') return;
    if (this.switchOnTimes.length === 0) return;
    const windowStart = this.switchOnTimes[0] as number;
    if (now - windowStart > BREAKER_WINDOW_MS && !this.switches.every(Boolean)) {
      this.resetSwitches();
    }
  }

  private resetSwitches(): void {
    this.switches.fill(false);
    this.switchOnTimes = [];
    this.message = 'Breaker tripped. Try again together.';
  }

  get powerOn(): boolean {
    return this.stage === 'control' || this.stage === 'extract' || this.stage === 'success';
  }

  readControl(): MissionResult & { code?: string } {
    if (this.stage === 'collect' || this.stage === 'power') {
      return { ok: false, message: 'The control room is sealed until power is restored.' };
    }
    this.codeKnown = true;
    return {
      ok: true,
      message: `Extraction code: ${this.code}`,
      code: this.code,
      event: 'code',
    };
  }

  enterCode(input: string): MissionResult {
    if (!this.powerOn) {
      return { ok: false, message: 'The keypad is dead. Restore power first.' };
    }
    if (this.extractionOpen) {
      return { ok: true, message: 'Blast door already open — go go go!' };
    }
    if (input !== this.code) {
      return { ok: false, message: 'ACCESS DENIED — wrong code.' };
    }
    this.extractionOpen = true;
    this.stage = 'extract';
    this.message = 'Extraction door open. Everyone into the pad!';
    return { ok: true, message: 'EXTRACTION UNLOCKED', event: 'door' };
  }

  /** Called when every living player stands on the evac pad. */
  evacuate(aliveOnPad: number, aliveTotal: number): MissionResult {
    if (!this.extractionOpen) return { ok: false, message: 'The extraction door is still sealed.' };
    if (aliveTotal > 0 && aliveOnPad >= aliveTotal) {
      this.stage = 'success';
      this.message = 'Signal recovered. Team extracted.';
      return { ok: true, message: 'MISSION COMPLETE', event: 'victory' };
    }
    const missing = Math.max(0, aliveTotal - aliveOnPad);
    return { ok: false, message: `${missing} teammate(s) still outside the pad.` };
  }

  fail(): MissionResult {
    if (this.stage === 'success' || this.stage === 'failed') {
      return { ok: false, message: 'Mission already resolved.' };
    }
    this.stage = 'failed';
    this.message = 'All explorers are down. Signal lost.';
    return { ok: true, message: 'SIGNAL LOST', event: 'failed' };
  }

  get progress(): number {
    let p = (this.coresPlaced / CORE_COUNT) * 0.45;
    if (this.powerOn) p += 0.2;
    if (this.codeKnown) p += 0.15;
    if (this.extractionOpen) p += 0.1;
    if (this.stage === 'success') p = 1;
    return Math.min(1, p);
  }

  objectiveText(): string {
    switch (this.stage) {
      case 'collect':
        return `Recover generator cores (${this.coresPlaced}/${CORE_COUNT})`;
      case 'power':
        return 'Install the cores, then flip all 3 breakers together';
      case 'control':
        return this.codeKnown ? `Enter extraction code ${this.code} at the airlock` : 'Read the extraction code in the Control Room';
      case 'extract':
        return 'Get every explorer onto the extraction pad';
      case 'success':
        return 'Mission complete — signal recovered';
      case 'failed':
        return 'Signal lost — all explorers down';
      default:
        return 'Explore Sector 09';
    }
  }

  toNet(): NetMission {
    return {
      stage: this.stage,
      coresPlaced: this.coresPlaced,
      sockets: this.sockets.slice(),
      switches: this.switches.slice(),
      code: this.codeKnown ? this.code : '----',
      codeKnown: this.codeKnown,
      extractionOpen: this.extractionOpen,
      progress: this.progress,
      message: this.message,
    };
  }
}
