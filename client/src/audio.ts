import type { Vec3 } from '@lost-signal/shared';
import type { Settings } from './settings.js';

type MusicMode = 'none' | 'menu' | 'explore' | 'tension' | 'victory';

export type SfxName =
  | 'footstep'
  | 'footstep_run'
  | 'jump'
  | 'land'
  | 'prop_pickup'
  | 'prop_drop'
  | 'prop_throw'
  | 'prop_impact'
  | 'door_open'
  | 'door_close'
  | 'door_locked'
  | 'keycard_pickup'
  | 'keycard_ok'
  | 'core_install'
  | 'heavy_lift'
  | 'breaker_on'
  | 'breaker_fail'
  | 'terminal_code'
  | 'keypad_deny'
  | 'flashlight_boost'
  | 'player_join'
  | 'player_down'
  | 'revive_done'
  | 'watcher_idle'
  | 'watcher_alert'
  | 'watcher_flee'
  | 'watcher_hit'
  | 'scrambler_giggle'
  | 'scrambler_steal'
  | 'mission_start'
  | 'mission_success'
  | 'mission_failed'
  | 'ui_hover'
  | 'ui_click'
  | 'ui_error'
  | 'ui_ready';

const MIN_INTERVAL: Partial<Record<SfxName, number>> = {
  footstep: 0.24,
  footstep_run: 0.2,
  prop_impact: 0.08,
  ui_hover: 0.05,
};

export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master!: GainNode;
  private musicBus!: GainNode;
  private sfxBus!: GainNode;
  private ambienceGain!: GainNode;
  private padGain!: GainNode;
  private tensionGain!: GainNode;
  private pads: OscillatorNode[] = [];
  private noiseBuffer: AudioBuffer | null = null;
  private mode: MusicMode = 'none';
  private lastPlayed = new Map<string, number>();
  private musicTimer: number | null = null;
  private ambienceTimer: number | null = null;
  private settings: Settings | null = null;
  private ready = false;

  /** Must be called from a user gesture. Safe to call repeatedly. */
  init(settings?: Settings): void {
    if (settings) this.settings = settings;
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const Ctor: typeof AudioContext | undefined =
      window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    this.ctx = ctx;

    this.master = ctx.createGain();
    this.master.gain.value = 0.85;
    this.master.connect(ctx.destination);

    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = 0.4;
    this.musicBus.connect(this.master);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = 0.8;
    this.sfxBus.connect(this.master);

    this.ambienceGain = ctx.createGain();
    this.ambienceGain.gain.value = 0.55;
    this.ambienceGain.connect(this.master);

    this.noiseBuffer = this.makeNoise(ctx, 2);
    this.buildAmbience(ctx);
    this.buildPads(ctx);
    this.applySettings(this.settings);

    if (ctx.state === 'suspended') void ctx.resume();
    this.ready = true;
  }

  private makeNoise(ctx: AudioContext, seconds: number): AudioBuffer {
    const buffer = ctx.createBuffer(1, ctx.sampleRate * seconds, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let last = 0;
    for (let i = 0; i < data.length; i++) {
      const white = Math.random() * 2 - 1;
      last = (last + 0.02 * white) / 1.02;
      data[i] = last * 3.2;
    }
    return buffer;
  }

  private buildAmbience(ctx: AudioContext): void {
    const hum = ctx.createGain();
    hum.gain.value = 0.05;
    const humFilter = ctx.createBiquadFilter();
    humFilter.type = 'lowpass';
    humFilter.frequency.value = 220;
    humFilter.Q.value = 2;
    hum.connect(humFilter).connect(this.ambienceGain);

    const oscA = ctx.createOscillator();
    oscA.type = 'sawtooth';
    oscA.frequency.value = 55;
    const oscB = ctx.createOscillator();
    oscB.type = 'sine';
    oscB.frequency.value = 82.5;
    const oscGainB = ctx.createGain();
    oscGainB.gain.value = 0.4;
    oscA.connect(hum);
    oscB.connect(oscGainB).connect(hum);
    oscA.start();
    oscB.start();

    // Slow electrical wobble.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.12;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.018;
    lfo.connect(lfoGain).connect(hum.gain);
    lfo.start();

    if (!this.noiseBuffer) return;
    const air = ctx.createBufferSource();
    air.buffer = this.noiseBuffer;
    air.loop = true;
    const airFilter = ctx.createBiquadFilter();
    airFilter.type = 'bandpass';
    airFilter.frequency.value = 520;
    airFilter.Q.value = 0.6;
    const airGain = ctx.createGain();
    airGain.gain.value = 0.12;
    air.connect(airFilter).connect(airGain).connect(this.ambienceGain);
    air.start();

    // Ventilation pulse.
    const vent = ctx.createOscillator();
    vent.type = 'triangle';
    vent.frequency.value = 0.23;
    const ventGain = ctx.createGain();
    ventGain.gain.value = 90;
    vent.connect(ventGain).connect(airFilter.frequency);
    vent.start();
  }

  private buildPads(ctx: AudioContext): void {
    this.padGain = ctx.createGain();
    this.padGain.gain.value = 0;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 1200;
    filter.Q.value = 0.8;
    this.padGain.connect(filter).connect(this.musicBus);

    const freqs = [146.83, 220, 293.66, 440];
    this.pads = freqs.map((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sawtooth' : 'triangle';
      osc.frequency.value = freq;
      osc.detune.value = (i - 1.5) * 7;
      const gain = ctx.createGain();
      gain.gain.value = 0.22;
      osc.connect(gain).connect(this.padGain);
      osc.start();
      return osc;
    });

    this.tensionGain = ctx.createGain();
    this.tensionGain.gain.value = 0;
    const tensionFilter = ctx.createBiquadFilter();
    tensionFilter.type = 'lowpass';
    tensionFilter.frequency.value = 420;
    this.tensionGain.connect(tensionFilter).connect(this.musicBus);
    for (const freq of [58.27, 61.74, 87.31]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = freq;
      osc.detune.value = Math.random() * 12;
      const gain = ctx.createGain();
      gain.gain.value = 0.18;
      osc.connect(gain).connect(this.tensionGain);
      osc.start();
    }
  }

  applySettings(settings: Settings | null): void {
    this.settings = settings;
    if (!this.ctx || !settings) return;
    this.master.gain.value = settings.master;
    this.musicBus.gain.value = settings.music * 0.55;
    this.sfxBus.gain.value = settings.sfx;
  }

  setTension(value: number): void {
    if (!this.ctx || !this.ready) return;
    const target = Math.min(0.16, value * 0.16);
    this.tensionGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.6);
    if (this.mode === 'tension') {
      const blip = 0.12 + value * 0.1;
      this.padGain.gain.setTargetAtTime(blip, this.ctx.currentTime, 0.8);
    }
  }

  setMusic(mode: MusicMode): void {
    if (this.mode === mode) return;
    this.mode = mode;
    if (!this.ctx || !this.ready) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const chords: Record<Exclude<MusicMode, 'none'>, number[]> = {
      menu: [146.83, 220, 293.66, 369.99],
      explore: [110, 164.81, 220, 277.18],
      tension: [98, 155.56, 207.65, 233.08],
      victory: [130.81, 164.81, 196, 261.63],
    };
    const gains: Record<Exclude<MusicMode, 'none'>, number> = {
      menu: 0.2,
      explore: 0.12,
      tension: 0.24,
      victory: 0.26,
    };
    if (mode === 'none') {
      this.padGain.gain.setTargetAtTime(0, now, 1.2);
      this.tensionGain.gain.setTargetAtTime(0, now, 1.2);
      return;
    }
    const chord = chords[mode];
    this.pads.forEach((osc, i) => {
      if (chord[i]) osc.frequency.setTargetAtTime(chord[i] as number, now, 2.4);
    });
    this.padGain.gain.setTargetAtTime(gains[mode], now, 1.6);
    this.tensionGain.gain.setTargetAtTime(mode === 'tension' ? 0.14 : 0.02, now, 1.6);
    if (mode === 'victory') this.play('mission_success');
  }

  updateListener(position: Vec3, forward: Vec3): void {
    if (!this.ctx) return;
    const listener = this.ctx.listener as AudioListener & {
      setPosition?: (x: number, y: number, z: number) => void;
      setOrientation?: (x: number, y: number, z: number, ux: number, uy: number, uz: number) => void;
    };
    if (listener.positionX) {
      listener.positionX.setValueAtTime(position.x, this.ctx.currentTime);
      listener.positionY.setValueAtTime(position.y, this.ctx.currentTime);
      listener.positionZ.setValueAtTime(position.z, this.ctx.currentTime);
      listener.forwardX.setValueAtTime(forward.x, this.ctx.currentTime);
      listener.forwardY.setValueAtTime(forward.y, this.ctx.currentTime);
      listener.forwardZ.setValueAtTime(forward.z, this.ctx.currentTime);
      listener.upX.setValueAtTime(0, this.ctx.currentTime);
      listener.upY.setValueAtTime(1, this.ctx.currentTime);
      listener.upZ.setValueAtTime(0, this.ctx.currentTime);
    } else {
      listener.setPosition?.(position.x, position.y, position.z);
      listener.setOrientation?.(forward.x, forward.y, forward.z, 0, 1, 0);
    }
  }

  play(name: SfxName, options: { pos?: Vec3; volume?: number; rate?: number } = {}): void {
    if (!this.ctx || !this.ready) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const interval = MIN_INTERVAL[name];
    if (interval) {
      const last = this.lastPlayed.get(name) ?? 0;
      if (now - last < interval) return;
      this.lastPlayed.set(name, now);
    }
    const volume = options.volume ?? 1;
    let dest: AudioNode = this.sfxBus;
    if (options.pos) {
      const panner = ctx.createPanner();
      panner.panningModel = 'HRTF';
      panner.distanceModel = 'inverse';
      panner.refDistance = 1.6;
      panner.maxDistance = 40;
      panner.rolloffFactor = 1.4;
      panner.positionX.value = options.pos.x;
      panner.positionY.value = options.pos.y;
      panner.positionZ.value = options.pos.z;
      panner.connect(this.sfxBus);
      dest = panner;
    }

    const tone = (
      freq: number,
      type: OscillatorType,
      duration: number,
      gainValue: number,
      slideTo?: number,
      delay = 0,
    ): void => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = type;
      const start = now + delay;
      osc.frequency.setValueAtTime(freq, start);
      if (slideTo !== undefined) osc.frequency.exponentialRampToValueAtTime(Math.max(20, slideTo), start + duration);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainValue * volume), start + 0.008);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      osc.connect(gain).connect(dest);
      osc.start(start);
      osc.stop(start + duration + 0.05);
    };

    const noise = (
      duration: number,
      filterType: BiquadFilterType,
      freq: number,
      q: number,
      gainValue: number,
      slideTo?: number,
      delay = 0,
    ): void => {
      if (!this.noiseBuffer) return;
      const source = ctx.createBufferSource();
      source.buffer = this.noiseBuffer;
      const filter = ctx.createBiquadFilter();
      filter.type = filterType;
      const start = now + delay;
      filter.frequency.setValueAtTime(freq, start);
      if (slideTo !== undefined) filter.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), start + duration);
      filter.Q.value = q;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, gainValue * volume), start + 0.01);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      source.connect(filter).connect(gain).connect(dest);
      source.start(start);
      source.stop(start + duration + 0.05);
    };

    switch (name) {
      case 'footstep':
        noise(0.12, 'lowpass', 780, 0.9, 0.5, 220);
        tone(92, 'sine', 0.09, 0.08);
        break;
      case 'footstep_run':
        noise(0.1, 'lowpass', 1050, 0.8, 0.55, 260);
        tone(82, 'sine', 0.08, 0.1);
        break;
      case 'jump':
        tone(220, 'triangle', 0.16, 0.14, 420);
        noise(0.1, 'highpass', 1400, 0.6, 0.14);
        break;
      case 'land':
        noise(0.2, 'lowpass', 380, 1.1, 0.5, 120);
        tone(72, 'sine', 0.18, 0.16, 48);
        break;
      case 'prop_pickup':
        tone(440, 'triangle', 0.09, 0.12, 620);
        tone(660, 'sine', 0.07, 0.07, 880, 0.04);
        break;
      case 'prop_drop':
        noise(0.18, 'lowpass', 420, 1.2, 0.45, 160);
        tone(120, 'sine', 0.14, 0.12, 70);
        break;
      case 'prop_throw':
        noise(0.24, 'bandpass', 900, 1.2, 0.3, 300);
        break;
      case 'prop_impact':
        noise(0.22, 'lowpass', 700, 0.9, 0.5, 180);
        tone(96, 'sine', 0.16, 0.12, 60);
        break;
      case 'door_open':
        noise(0.6, 'bandpass', 380, 1.4, 0.35, 1100);
        tone(68, 'sawtooth', 0.5, 0.06, 48);
        break;
      case 'door_close':
        noise(0.4, 'bandpass', 900, 1.2, 0.3, 240);
        noise(0.16, 'lowpass', 300, 1.1, 0.35, 110, 0.34);
        break;
      case 'door_locked':
        tone(140, 'square', 0.16, 0.1, 110);
        tone(140, 'square', 0.16, 0.1, 110, 0.2);
        break;
      case 'keycard_pickup':
        tone(880, 'sine', 0.1, 0.12, 1320);
        tone(1320, 'sine', 0.08, 0.07, 1760, 0.07);
        break;
      case 'keycard_ok':
        tone(660, 'triangle', 0.1, 0.12, 880);
        tone(990, 'triangle', 0.12, 0.1, 1320, 0.1);
        break;
      case 'core_install':
        tone(58, 'sine', 0.5, 0.3, 40);
        noise(0.4, 'lowpass', 500, 1.2, 0.4, 120);
        tone(330, 'triangle', 0.4, 0.12, 660, 0.15);
        break;
      case 'heavy_lift':
        noise(0.5, 'lowpass', 260, 1.3, 0.4, 90);
        tone(64, 'sawtooth', 0.4, 0.09, 52);
        break;
      case 'breaker_on':
        noise(0.06, 'highpass', 2600, 0.8, 0.35);
        tone(96, 'sawtooth', 0.3, 0.12, 120, 0.04);
        tone(440, 'sine', 0.2, 0.06, 660, 0.06);
        break;
      case 'breaker_fail':
        tone(180, 'square', 0.2, 0.12, 90);
        noise(0.2, 'lowpass', 900, 1, 0.2);
        break;
      case 'terminal_code':
        for (let i = 0; i < 4; i++) tone(520 + i * 120, 'square', 0.06, 0.06, undefined, i * 0.09);
        break;
      case 'keypad_deny':
        tone(220, 'square', 0.12, 0.14, 160);
        tone(160, 'square', 0.18, 0.12, 110, 0.16);
        break;
      case 'flashlight_boost':
        noise(0.22, 'highpass', 900, 0.9, 0.3, 3200);
        tone(880, 'sawtooth', 0.18, 0.06, 440);
        break;
      case 'player_join':
        tone(523, 'triangle', 0.12, 0.1);
        tone(784, 'triangle', 0.16, 0.08, undefined, 0.1);
        break;
      case 'player_down':
        tone(220, 'sawtooth', 0.6, 0.16, 110);
        tone(174, 'sawtooth', 0.7, 0.12, 87, 0.1);
        break;
      case 'revive_done':
        tone(330, 'sine', 0.4, 0.1, 660);
        tone(495, 'sine', 0.5, 0.08, 990, 0.1);
        break;
      case 'watcher_idle':
        tone(72, 'sawtooth', 1.4, 0.1, 58);
        noise(1.2, 'bandpass', 240, 2.4, 0.12);
        tone(240, 'sine', 0.9, 0.04, 180, 0.3);
        break;
      case 'watcher_alert':
        tone(140, 'sawtooth', 0.7, 0.2, 62);
        tone(180, 'square', 0.5, 0.1, 90, 0.12);
        noise(0.6, 'bandpass', 700, 1.6, 0.22);
        break;
      case 'watcher_flee':
        tone(900, 'sawtooth', 0.6, 0.12, 180);
        noise(0.5, 'highpass', 1800, 1, 0.15, 600);
        break;
      case 'watcher_hit':
        tone(90, 'square', 0.35, 0.22, 40);
        noise(0.35, 'lowpass', 600, 0.8, 0.35);
        break;
      case 'scrambler_giggle':
        for (let i = 0; i < 5; i++) {
          tone(700 + Math.random() * 900, 'square', 0.05, 0.06, 500 + Math.random() * 700, i * 0.07);
        }
        break;
      case 'scrambler_steal':
        noise(0.25, 'bandpass', 1600, 2, 0.22, 700);
        tone(1200, 'triangle', 0.12, 0.06, 500);
        break;
      case 'mission_start':
        tone(55, 'sine', 1.2, 0.3, 40);
        tone(110, 'sawtooth', 0.9, 0.08, 82);
        noise(0.8, 'lowpass', 700, 0.7, 0.16, 180);
        break;
      case 'mission_success':
        [261.63, 329.63, 392, 523.25].forEach((freq, i) =>
          tone(freq, 'triangle', 1.5, 0.12, undefined, i * 0.14),
        );
        break;
      case 'mission_failed':
        [220, 174.61, 146.83, 110].forEach((freq, i) =>
          tone(freq, 'sawtooth', 1.4, 0.09, freq * 0.94, i * 0.22),
        );
        break;
      case 'ui_hover':
        tone(880, 'sine', 0.04, 0.035, 1040);
        break;
      case 'ui_click':
        tone(520, 'square', 0.05, 0.06, 760);
        break;
      case 'ui_error':
        tone(200, 'square', 0.12, 0.1, 150);
        break;
      case 'ui_ready':
        tone(660, 'triangle', 0.08, 0.07, 880);
        tone(990, 'triangle', 0.1, 0.05, undefined, 0.06);
        break;
      default:
        break;
    }
  }

  /** Periodically scheduled distant metallic sounds to keep the facility alive. */
  startAmbienceDetails(): void {
    if (!this.ctx || this.ambienceTimer !== null) return;
    const schedule = (): void => {
      if (Math.random() > 0.35) {
        const distant = 8 + Math.random() * 18;
        this.play('prop_impact', {
          pos: { x: (Math.random() - 0.5) * distant, y: 2, z: (Math.random() - 0.5) * distant },
          volume: 0.35,
        });
      }
      this.ambienceTimer = window.setTimeout(schedule, 9000 + Math.random() * 16000);
    };
    this.ambienceTimer = window.setTimeout(schedule, 6000);
  }

  stopAmbienceDetails(): void {
    if (this.ambienceTimer !== null) window.clearTimeout(this.ambienceTimer);
    this.ambienceTimer = null;
    if (this.musicTimer !== null) window.clearInterval(this.musicTimer);
    this.musicTimer = null;
  }

  get isReady(): boolean {
    return this.ready;
  }
}

export const audio = new AudioEngine();
