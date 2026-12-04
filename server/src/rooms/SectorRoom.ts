import { Client, Room } from 'colyseus';
import {
  BREAKER_WINDOW_MS,
  CollisionWorld,
  EVAC_PAD_RADIUS,
  FACILITY,
  MAX_PLAYERS,
  MSG,
  Mission,
  NavGrid,
  PLAYER_COLORS,
  RUN_SPEED,
  RateLimiter,
  areaTag,
  clamp,
  colliderBoxes,
  distance2D,
  forwardVector,
  mulberry32,
  pick,
  randomCode,
  sanitizeCode,
  sanitizeColor,
  sanitizeName,
  type ActionMessage,
  type DoorDef,
  type GameEvent,
  type InputMessage,
  type NetCreature,
  type NetDoor,
  type NetItem,
  type NetPlayer,
  type NetProp,
  type PlayerAnim,
  type PropDef,
  type Snapshot,
  type Vec3,
} from '@lost-signal/shared';
import { PropPhysics, initRapier } from '../game/physics.js';
import { CreatureSystem, type CreatureHooks, type CreaturePlayer } from '../game/creatures.js';

const ALLOWED_ANIMS = new Set<PlayerAnim>([
  'idle',
  'walk',
  'run',
  'jump',
  'fall',
  'carry',
  'downed',
  'interact',
  'startled',
]);

interface Player {
  id: string;
  name: string;
  color: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  anim: PlayerAnim;
  carry: string | null;
  downed: boolean;
  revive: number;
  suit: number;
  battery: number;
  boostUntil: number;
  flashlight: boolean;
  ready: boolean;
  host: boolean;
  connected: boolean;
  hasKeycard: boolean;
  joinedAt: number;
  lastInputAt: number;
  sprinting: boolean;
  area: string;
  inputRate: RateLimiter;
  actionRate: RateLimiter;
}

interface WorldItem {
  id: string;
  kind: 'keycard';
  x: number;
  y: number;
  z: number;
  taken: boolean;
}

export class SectorRoom extends Room {
  private players = new Map<string, Player>();
  private mission!: Mission;
  private physics!: PropPhysics;
  private collision!: CollisionWorld;
  private nav!: NavGrid;
  private creatures!: CreatureSystem;
  private doors = new Map<string, { open: boolean; locked: boolean }>();
  private items = new Map<string, WorldItem>();
  private events: GameEvent[] = [];
  private heavyGrabs = new Map<string, { propId: string; until: number }>();
  private removedProps: string[] = [];
  private propHash = new Map<string, string>();
  private started = false;
  private hostId = '';
  private seed = Date.now();
  private tickCount = 0;
  private lastTickAt = Date.now();
  private lastResult: 'success' | 'failed' | null = null;

  override async onCreate(): Promise<void> {
    this.maxClients = MAX_PLAYERS;
    await initRapier();
    this.mission = new Mission(randomCode(mulberry32(this.seed)));
    this.physics = new PropPhysics(FACILITY);
    this.rebuildCollision();
    this.nav = new NavGrid(new CollisionWorld(FACILITY.walls), FACILITY.bounds);
    this.resetDoors();
    this.spawnItems();
    this.creatures = new CreatureSystem(this.creatureHooks());

    this.onMessage(MSG.input, (client: Client, message: InputMessage) => {
      this.handleInput(client.sessionId, message);
    });
    this.onMessage(MSG.action, (client: Client, message: ActionMessage) => {
      this.handleAction(client.sessionId, message);
    });
    this.onMessage(MSG.ready, (client: Client, value: boolean) => {
      const p = this.players.get(client.sessionId);
      if (!p) return;
      p.ready = Boolean(value);
      this.broadcast(MSG.snapshot, this.makeSnapshot(true));
    });
    this.onMessage(MSG.profile, (client: Client, message: { name?: string; color?: number }) => {
      const p = this.players.get(client.sessionId);
      if (!p || this.started) return;
      if (typeof message?.name === 'string') p.name = sanitizeName(message.name);
      if (typeof message?.color === 'number') p.color = sanitizeColor(message.color);
      this.broadcast(MSG.snapshot, this.makeSnapshot(true));
    });
    this.onMessage(MSG.start, (client: Client) => this.handleStart(client.sessionId));
    this.onMessage(MSG.ping, (client: Client, message: { t?: number }) => {
      client.send(MSG.pong, { t: message?.t ?? 0, now: Date.now() });
    });

    this.setSimulationInterval((deltaMs) => this.simulate(deltaMs), 50);
    console.log(`[SectorRoom] created ${this.roomId}`);
  }

  override onJoin(client: Client, options: { name?: string; color?: number }): void {
    const index = this.players.size;
    const color =
      typeof options?.color === 'number'
        ? sanitizeColor(options.color)
        : index % PLAYER_COLORS.length;
    const spawn = FACILITY.spawn;
    const player: Player = {
      id: client.sessionId,
      name: sanitizeName(options?.name),
      color,
      x: spawn.x,
      y: 0,
      z: spawn.z - index * 1.1,
      yaw: 0,
      pitch: 0,
      anim: 'idle',
      carry: null,
      downed: false,
      revive: 0,
      suit: 100,
      battery: 100,
      boostUntil: 0,
      flashlight: true,
      ready: false,
      host: this.players.size === 0,
      connected: true,
      hasKeycard: false,
      joinedAt: Date.now(),
      lastInputAt: Date.now(),
      sprinting: false,
      area: 'MAIN ENTRANCE',
      inputRate: new RateLimiter(45, 45),
      actionRate: new RateLimiter(14, 14),
    };
    if (player.host) this.hostId = player.id;
    this.players.set(client.sessionId, player);

    client.send(MSG.welcome, {
      id: client.sessionId,
      code: this.roomId,
      hostId: this.hostId,
      serverTime: Date.now(),
    });
    client.send(MSG.snapshot, this.makeSnapshot(true));
    this.pushEvent({ type: 'toast', data: `${player.name} joined the expedition` });
    this.pushEvent({ type: 'sound', data: 'player_join' });
    this.broadcast(MSG.snapshot, this.makeSnapshot(true));
  }

  override async onLeave(client: Client, consented: boolean): Promise<void> {
    const player = this.players.get(client.sessionId);
    if (!player) return;
    player.connected = false;
    player.anim = 'idle';
    this.releaseAllFor(player.id);
    this.pushEvent({ type: 'toast', data: `${player.name} lost connection` });

    if (!consented) {
      try {
        const reconnected = await this.allowReconnection(client, 30);
        const back = this.players.get(reconnected.sessionId);
        if (back) {
          back.connected = true;
          reconnected.send(MSG.welcome, {
            id: back.id,
            code: this.roomId,
            hostId: this.hostId,
            serverTime: Date.now(),
          });
          reconnected.send(MSG.snapshot, this.makeSnapshot(true));
          this.pushEvent({ type: 'toast', data: `${back.name} reconnected` });
          return;
        }
      } catch {
        /* Grace period expired — fall through and remove the player. */
      }
    }

    this.players.delete(client.sessionId);
    if (this.hostId === client.sessionId) {
      const nextHost = [...this.players.values()].find((p) => p.connected);
      this.hostId = nextHost?.id ?? '';
      for (const p of this.players.values()) p.host = p.id === this.hostId;
    }
    this.pushEvent({ type: 'toast', data: `${player.name} left the facility` });
    this.checkFailure(Date.now());
    if (this.players.size === 0) {
      this.lastResult = null;
      this.started = false;
    }
  }

  override onDispose(): void {
    try {
      this.physics?.world.free();
    } catch {
      /* The world may already be freed. */
    }
    console.log(`[SectorRoom] disposed ${this.roomId}`);
  }

  /* ---------------------------------------------------------------- */
  /* Setup helpers                                                     */
  /* ---------------------------------------------------------------- */

  private resetDoors(): void {
    this.doors.clear();
    for (const door of FACILITY.doors) {
      this.doors.set(door.id, {
        open: door.lock === 'open',
        locked: door.lock !== 'open',
      });
    }
    this.rebuildCollision();
  }

  private rebuildCollision(): void {
    const open: string[] = [];
    for (const [id, state] of this.doors) if (state.open) open.push(id);
    this.collision = new CollisionWorld(colliderBoxes(FACILITY, open));
  }

  private spawnItems(): void {
    const rng = mulberry32(this.seed ^ 0x9e3779b9);
    const rooms = ['chemistry', 'storage', 'quarantine'] as const;
    for (const room of rooms) {
      const spots = FACILITY.anchors.coreSpots[room];
      const spot = pick(rng, spots);
      this.physics.addCore(`core_${room}`, spot);
    }
    const cardSpot = pick(rng, FACILITY.anchors.keycardSpots);
    this.items.set('keycard', {
      id: 'keycard',
      kind: 'keycard',
      x: cardSpot.x,
      y: 0.9,
      z: cardSpot.z,
      taken: false,
    });
  }

  private creatureHooks(): CreatureHooks {
    return {
      world: this.collision,
      nav: this.nav,
      patrolPoints: FACILITY.anchors.watcherPatrol as unknown as Vec3[],
      players: () => this.creaturePlayers(),
      drain: (playerId, amount) => {
        const p = this.players.get(playerId);
        if (!p || p.downed) return;
        p.suit = clamp(p.suit - amount, 0, 100);
        if (p.suit <= 0) this.downPlayer(p);
      },
      startle: (playerId) => {
        const p = this.players.get(playerId);
        if (!p) return;
        p.anim = 'startled';
        this.pushEvent({ type: 'startle', data: 'scrambler', to: playerId });
      },
      stealCandidate: (x, z, radius) => {
        let best: { id: string; mass: number } | null = null;
        let bestDist = radius;
        for (const prop of this.physics.props.values()) {
          if (!prop.carry || prop.heavy || prop.holders.length > 0) continue;
          if (prop.kind === 'core') continue;
          const d = Math.hypot(prop.x - x, prop.z - z);
          if (d < bestDist) {
            bestDist = d;
            best = { id: prop.id, mass: prop.mass };
          }
        }
        return best;
      },
      beginSteal: (propId) => {
        const prop = this.physics.get(propId);
        if (!prop || prop.holders.length > 0) return false;
        prop.holders = ['scrambler'];
        this.physics.hold(propId);
        return true;
      },
      carryTo: (propId, x, y, z) => {
        this.physics.setKinematic(propId, x, y, z);
      },
      dropSteal: (propId, x, z) => {
        const prop = this.physics.get(propId);
        if (!prop) return;
        prop.body.setTranslation({ x, y: 1.1, z }, true);
        prop.holders = [];
        this.physics.release(propId, { x: 0, y: 0.4, z: 0 });
        this.pushEvent({ type: 'sound', data: 'prop_drop', x, y: 0.4, z });
      },
      sound: (name, x, y, z) => {
        this.pushEvent({ type: 'sound', data: name, x, y, z });
      },
    };
  }

  private creaturePlayers(): CreaturePlayer[] {
    const now = Date.now();
    return [...this.players.values()].map((p) => ({
      id: p.id,
      x: p.x,
      z: p.z,
      yaw: p.yaw,
      downed: p.downed,
      connected: p.connected,
      sprinting: p.sprinting,
      boosting: p.boostUntil > now,
    }));
  }

  /* ---------------------------------------------------------------- */
  /* Input and actions                                                 */
  /* ---------------------------------------------------------------- */

  private handleInput(sessionId: string, message: InputMessage): void {
    const p = this.players.get(sessionId);
    if (!p || !p.connected || p.downed) return;
    if (!p.inputRate.take()) return;
    if (!message || !Array.isArray(message.p) || message.p.length !== 3) return;
    const [x, y, z] = message.p;
    if (![x, y, z].every((v) => typeof v === 'number' && Number.isFinite(v))) return;
    if (Math.abs(x) > 120 || Math.abs(z) > 120 || y < -2 || y > 12) return;

    const now = Date.now();
    const dt = clamp((now - p.lastInputAt) / 1000, 0.02, 0.3);
    p.lastInputAt = now;

    const maxDist = RUN_SPEED * dt * 1.45 + 0.6;
    const dist = Math.hypot(x - p.x, z - p.z);
    if (dist > maxDist) {
      const scale = maxDist / dist;
      p.x += (x - p.x) * scale;
      p.z += (z - p.z) * scale;
    } else {
      p.x = x;
      p.z = z;
    }
    const resolved = this.collision.resolve(p.x, p.z);
    p.x = resolved.x;
    p.z = resolved.z;
    p.y = clamp(y, 0, 1.4);
    p.yaw = Number.isFinite(message.y) ? message.y : p.yaw;
    p.pitch = clamp(Number.isFinite(message.pt) ? message.pt : 0, -1.45, 1.45);
    const anim = message.a as PlayerAnim;
    if (ALLOWED_ANIMS.has(anim)) p.anim = anim;
    p.sprinting = typeof message.m === 'number' && message.m > 4.6;
    p.area = areaTag(p.x, p.z);
  }

  private handleAction(sessionId: string, message: ActionMessage): void {
    const p = this.players.get(sessionId);
    if (!p || !p.connected) return;
    if (!p.actionRate.take()) return;
    if (!message || typeof message.a !== 'string') return;
    const now = Date.now();

    switch (message.a) {
      case 'grab':
        if (!p.downed && message.id) this.grab(p, message.id, now);
        break;
      case 'drop':
        this.releaseHeld(p, false);
        break;
      case 'throw':
        this.releaseHeld(p, true);
        break;
      case 'socket':
        if (!p.downed) this.installCore(p);
        break;
      case 'breaker':
        if (!p.downed) this.flipBreaker(p, message, now);
        break;
      case 'terminal':
        if (!p.downed) this.readTerminal(p);
        break;
      case 'keypad':
        if (!p.downed) this.enterKeypad(p, message);
        break;
      case 'door':
        if (!p.downed) this.useDoor(p, message.id);
        break;
      case 'keycard':
        if (!p.downed) this.pickupKeycard(p);
        break;
      case 'revive':
        if (!p.downed) this.revivePlayer(p, message.id);
        break;
      case 'boost':
        if (!p.downed) this.boostFlashlight(p, now);
        break;
      default:
        break;
    }
  }

  private grab(p: Player, propId: string, now: number): void {
    if (p.carry) return;
    const prop = this.physics.get(propId);
    if (!prop || prop.removed || !prop.carry) return;
    if (distance2D(p, prop) > 3.6) return;
    if (prop.holders.length > 0 && prop.holders.includes(p.id)) return;

    if (prop.holders.length > 0 && prop.holders[0] !== 'scrambler') {
      this.toast(p.id, 'Another explorer is holding that.');
      return;
    }
    if (prop.holders[0] === 'scrambler') {
      this.toast(p.id, 'The Scrambler is not letting go.');
      return;
    }

    if (prop.heavy) {
      const soloAllowed = this.connectedPlayers().length <= 1;
      const ally = this.connectedPlayers().find(
        (o) =>
          o.id !== p.id &&
          !o.downed &&
          !o.carry &&
          distance2D(o, prop) < 3.8,
      );
      const pending = [...this.heavyGrabs.entries()].find(
        ([pid, req]) => pid !== p.id && req.propId === prop.id && now < req.until,
      );
      if (pending) {
        const other = this.players.get(pending[0]);
        this.heavyGrabs.delete(pending[0]);
        this.heavyGrabs.delete(p.id);
        if (other && !other.carry) {
          prop.holders = [other.id, p.id];
          other.carry = prop.id;
          p.carry = prop.id;
          this.physics.hold(prop.id);
          this.pushEvent({ type: 'sound', data: 'heavy_lift', x: prop.x, y: prop.y, z: prop.z });
          this.pushEvent({ type: 'toast', data: `${p.name} and ${other.name} are carrying a core together` });
          return;
        }
      }
      if (soloAllowed) {
        prop.holders = [p.id];
        p.carry = prop.id;
        this.physics.hold(prop.id);
        this.pushEvent({ type: 'toast', data: 'Solo assist: heavy core lifted alone' });
        return;
      }
      this.heavyGrabs.set(p.id, { propId: prop.id, until: now + 3500 });
      this.toast(p.id, 'Too heavy! A teammate must grab it at the same time.');
      this.allyToast(p, ally);
      return;
    }

    if (prop.holders.length > 0) return;
    prop.holders = [p.id];
    p.carry = prop.id;
    this.physics.hold(prop.id);
    this.pushEvent({ type: 'sound', data: 'prop_pickup', x: prop.x, y: prop.y, z: prop.z });
  }

  private allyToast(p: Player, ally: Player | undefined): void {
    if (!ally) return;
    ally.anim = 'idle';
    this.toast(ally.id, `${p.name} needs help lifting a generator core!`);
  }

  private releaseHeld(p: Player, thrown: boolean): void {
    if (!p.carry) return;
    const prop = this.physics.get(p.carry);
    p.carry = null;
    if (!prop) return;
    const others = prop.holders.filter((id) => id !== p.id && id !== 'scrambler');
    prop.holders = others;
    for (const id of others) {
      const other = this.players.get(id);
      if (other) {
        other.carry = null;
        this.toast(other.id, 'Your teammate dropped the core.');
      }
    }
    if (thrown && !prop.heavy) {
      const dir = forwardVector(p.yaw, p.pitch);
      this.physics.release(prop.id, { x: dir.x * 9, y: dir.y * 9 + 3.2, z: dir.z * 9 });
      this.pushEvent({ type: 'sound', data: 'prop_throw', x: prop.x, y: prop.y, z: prop.z });
    } else {
      this.physics.release(prop.id);
      this.pushEvent({ type: 'sound', data: 'prop_drop', x: prop.x, y: prop.y, z: prop.z });
    }
  }

  private releaseAllFor(playerId: string): void {
    const p = this.players.get(playerId);
    if (p?.carry) this.releaseHeld(p, false);
    for (const prop of this.physics.props.values()) {
      if (prop.holders.includes(playerId)) {
        prop.holders = prop.holders.filter((id) => id !== playerId);
        if (prop.holders.length === 0) this.physics.release(prop.id);
      }
    }
    this.heavyGrabs.delete(playerId);
  }

  private installCore(p: Player): void {
    const prop = p.carry ? this.physics.get(p.carry) : undefined;
    if (!prop || prop.kind !== 'core') {
      this.toast(p.id, 'Pick up a generator core first.');
      return;
    }
    const free = this.mission.firstFreeSocket();
    const socket = FACILITY.anchors.sockets[free];
    if (free < 0 || !socket) {
      this.toast(p.id, 'All three sockets are already powered.');
      return;
    }
    if (distance2D(prop, socket) > 4.2) {
      this.toast(p.id, 'Bring the core to an empty generator socket.');
      return;
    }
    if (prop.holders.length < 2 && this.connectedPlayers().length > 1) {
      this.toast(p.id, 'The core needs two explorers to slot it in.');
      return;
    }
    const result = this.mission.placeCore(free);
    if (!result.ok) {
      this.toast(p.id, result.message);
      return;
    }
    const holders = prop.holders.slice();
    this.physics.remove(prop.id);
    this.removedProps.push(prop.id);
    for (const id of holders) {
      const o = this.players.get(id);
      if (o) o.carry = null;
    }
    p.carry = null;
    this.pushEvent({ type: 'sound', data: 'core_install', x: socket.x, y: socket.y, z: socket.z });
    this.pushEvent({ type: 'mission', data: result.message });
    if (this.mission.powerOn) this.applyPowerDoors();
  }

  private flipBreaker(p: Player, message: ActionMessage, now: number): void {
    if (distance2D(p, FACILITY.anchors.breaker) > 4.2) {
      this.toast(p.id, 'Stand closer to the breaker panel.');
      return;
    }
    const index = typeof message.id === 'string' ? Number(message.id) : Number(message.id ?? 0);
    const result = this.mission.setSwitch(
      Number.isFinite(index) ? Math.trunc(index) : 0,
      message.on !== false,
      now,
    );
    this.pushEvent({ type: 'mission', data: result.message });
    this.pushEvent({
      type: 'sound',
      data: result.ok ? 'breaker_on' : 'breaker_fail',
      x: FACILITY.anchors.breaker.x,
      y: 1.4,
      z: FACILITY.anchors.breaker.z,
    });
    if (result.ok && this.mission.powerOn) this.applyPowerDoors();
  }

  private readTerminal(p: Player): void {
    if (distance2D(p, FACILITY.anchors.controlTerminal) > 3.6) return;
    const result = this.mission.readControl();
    if (!result.ok) {
      this.toast(p.id, result.message);
      return;
    }
    this.pushEvent({ type: 'mission', data: `EXTRACTION CODE: ${this.mission.code}` });
    this.pushEvent({ type: 'sound', data: 'terminal_code', x: p.x, y: 1.4, z: p.z });
    this.toast(p.id, `Extraction code: ${this.mission.code}`);
  }

  private enterKeypad(p: Player, message: ActionMessage): void {
    if (distance2D(p, FACILITY.anchors.keypad) > 3.8) {
      this.toast(p.id, 'Use the keypad beside the blast door.');
      return;
    }
    const result = this.mission.enterCode(sanitizeCode(message.code));
    if (!result.ok) {
      this.toast(p.id, result.message);
      this.pushEvent({ type: 'sound', data: 'keypad_deny', x: p.x, y: 1.3, z: p.z });
      return;
    }
    const door = this.doors.get('d_ext_blast');
    if (door) {
      door.locked = false;
      door.open = true;
    }
    this.rebuildCollision();
    this.pushEvent({ type: 'sound', data: 'door_open', x: 0, y: 1.5, z: -32 });
    this.pushEvent({ type: 'mission', data: result.message });
  }

  private useDoor(p: Player, id: string | undefined): void {
    const door = FACILITY.doors.find((d) => d.id === id);
    const state = id ? this.doors.get(id) : undefined;
    if (!door || !state) return;
    if (distance2D(p, door) > 4.2) return;

    if (state.locked) {
      if (door.lock === 'keycard' && p.hasKeycard) {
        state.locked = false;
        state.open = true;
        p.hasKeycard = false;
        this.rebuildCollision();
        this.pushEvent({ type: 'toast', data: `${p.name} unlocked ${door.label}` });
        this.pushEvent({ type: 'sound', data: 'keycard_ok', x: door.x, y: 1.4, z: door.z });
        return;
      }
      if (door.lock === 'power' && this.mission.powerOn) {
        state.locked = false;
        state.open = true;
        this.rebuildCollision();
        this.pushEvent({ type: 'sound', data: 'door_open', x: door.x, y: 1.4, z: door.z });
        return;
      }
      const reason =
        door.lock === 'keycard'
          ? 'Locked — find the keycard in Equipment Storage.'
          : door.lock === 'power'
            ? 'Sealed — restore facility power.'
            : 'Locked — enter the extraction code on the keypad.';
      this.toast(p.id, reason);
      this.pushEvent({ type: 'sound', data: 'door_locked', x: door.x, y: 1.4, z: door.z });
      return;
    }
    state.open = !state.open;
    this.rebuildCollision();
    this.pushEvent({
      type: 'sound',
      data: state.open ? 'door_open' : 'door_close',
      x: door.x,
      y: 1.4,
      z: door.z,
    });
  }

  private pickupKeycard(p: Player): void {
    const item = this.items.get('keycard');
    if (!item || item.taken) {
      if (p.hasKeycard) this.toast(p.id, 'You already carry the quarantine keycard.');
      return;
    }
    if (distance2D(p, item) > 3) return;
    item.taken = true;
    p.hasKeycard = true;
    this.pushEvent({ type: 'toast', data: `${p.name} found the quarantine keycard` });
    this.pushEvent({ type: 'sound', data: 'keycard_pickup', x: item.x, y: item.y, z: item.z });
  }

  private revivePlayer(p: Player, targetId: string | undefined): void {
    if (!targetId) return;
    const target = this.players.get(targetId);
    if (!target || !target.downed || !target.connected) return;
    if (distance2D(p, target) > 3) {
      this.toast(p.id, 'Move closer to revive.');
      return;
    }
    target.revive = clamp(target.revive + 22, 0, 100);
    if (target.revive >= 100) {
      target.downed = false;
      target.revive = 0;
      target.suit = 55;
      this.pushEvent({ type: 'revived', data: target.name });
      this.pushEvent({ type: 'sound', data: 'revive_done', x: target.x, y: 1, z: target.z });
    }
  }

  private boostFlashlight(p: Player, now: number): void {
    if (p.battery < 18) {
      this.toast(p.id, 'Flashlight battery is too low.');
      return;
    }
    p.battery = clamp(p.battery - 18, 0, 100);
    p.boostUntil = now + 1300;
    this.pushEvent({ type: 'sound', data: 'flashlight_boost', x: p.x, y: 1.4, z: p.z });
  }

  private downPlayer(p: Player): void {
    if (p.downed) return;
    p.downed = true;
    p.revive = 0;
    p.anim = 'downed';
    if (p.carry) this.releaseHeld(p, false);
    this.pushEvent({ type: 'downed', data: p.name, x: p.x, y: 1, z: p.z });
    this.pushEvent({ type: 'sound', data: 'player_down', x: p.x, y: 1, z: p.z });
    this.pushEvent({ type: 'toast', data: `${p.name} is down — a teammate can revive them` });
  }

  private applyPowerDoors(): void {
    for (const door of FACILITY.doors) {
      if (door.lock !== 'power') continue;
      const state = this.doors.get(door.id);
      if (!state) continue;
      if (state.locked) {
        state.locked = false;
        state.open = true;
        this.pushEvent({ type: 'sound', data: 'door_open', x: door.x, y: 1.4, z: door.z });
      }
    }
    this.rebuildCollision();
  }

  private handleStart(sessionId: string): void {
    const p = this.players.get(sessionId);
    if (!p || p.id !== this.hostId) return;
    if (this.started) {
      if (this.mission.stage === 'success' || this.mission.stage === 'failed') {
        this.resetRound();
      }
      return;
    }
    const connected = this.connectedPlayers();
    if (connected.length < 1) return;
    this.started = true;
    this.lastResult = null;
    // Line the team up down the middle of the entrance so nobody spawns
    // behind a door jamb, and every explorer faces the facility.
    connected.forEach((player, i) => {
      player.x = FACILITY.spawn.x;
      player.z = FACILITY.spawn.z - i * 1.1;
      player.y = 0;
      player.yaw = 0;
      player.pitch = 0;
      player.ready = false;
      player.suit = 100;
    });
    this.pushEvent({ type: 'mission', data: 'MISSION START — restore Sector 09' });
    this.pushEvent({ type: 'sound', data: 'mission_start' });
  }

  private resetRound(): void {
    this.seed = Date.now();
    this.mission = new Mission(randomCode(mulberry32(this.seed)));
    this.items.clear();
    this.removedProps = [];
    this.propHash.clear();
    this.heavyGrabs.clear();
    for (const prop of [...this.physics.props.values()]) this.physics.remove(prop.id);
    for (const def of FACILITY.props as PropDef[]) {
      if (def.dynamic) this.physics.addProp(def);
    }
    this.spawnItems();
    this.resetDoors();
    this.creatures.reset();
    this.started = true;
    this.lastResult = null;
    const connected = this.connectedPlayers();
    connected.forEach((p, i) => {
      p.x = FACILITY.spawn.x;
      p.z = FACILITY.spawn.z - i * 1.1;
      p.y = 0;
      p.yaw = 0;
      p.pitch = 0;
      p.downed = false;
      p.suit = 100;
      p.battery = 100;
      p.carry = null;
      p.revive = 0;
      p.hasKeycard = false;
      p.anim = 'idle';
    });
    this.pushEvent({ type: 'mission', data: 'NEW EXPEDITION — restore Sector 09' });
    this.pushEvent({ type: 'sound', data: 'mission_start' });
  }

  /* ---------------------------------------------------------------- */
  /* Simulation                                                        */
  /* ---------------------------------------------------------------- */

  private simulate(deltaMs: number): void {
    const now = Date.now();
    const dt = clamp(deltaMs / 1000, 0.01, 0.1);
    this.tickCount++;
    this.lastTickAt = now;
    this.mission.tick(now);

    const running = this.mission.stage !== 'success' && this.mission.stage !== 'failed';
    if (this.started && running) {
      this.creatures.update(dt, now);
    }

    for (const p of this.players.values()) {
      if (!p.connected) continue;
      if (!p.downed) {
        p.suit = clamp(p.suit + dt * 0.6, 0, 100);
        p.battery = clamp(p.battery + dt * (p.boostUntil > now ? 0 : 2.4), 0, 100);
        if (p.suit <= 0) this.downPlayer(p);
      } else {
        p.revive = clamp(p.revive - dt * 6, 0, 100);
        p.anim = 'downed';
      }
      p.area = areaTag(p.x, p.z);
    }

    // Carry the held props with their holders.
    for (const p of this.players.values()) {
      if (!p.carry) continue;
      const prop = this.physics.get(p.carry);
      if (!prop) {
        p.carry = null;
        continue;
      }
      const players = prop.holders
        .map((id) => this.players.get(id))
        .filter((x): x is Player => Boolean(x && x.connected));
      if (players.length === 0) {
        p.carry = null;
        prop.holders = [];
        this.physics.release(prop.id);
        continue;
      }
      if (players.length >= 2) {
        const a = players[0] as Player;
        const b = players[1] as Player;
        this.physics.setKinematic(prop.id, (a.x + b.x) / 2, 0.95, (a.z + b.z) / 2);
      } else {
        const holder = players[0] as Player;
        const dir = forwardVector(holder.yaw, holder.pitch * 0.6);
        this.physics.setKinematic(
          prop.id,
          holder.x + dir.x * 1.15,
          1.05 + Math.max(-0.35, dir.y * 0.6),
          holder.z + dir.z * 1.15,
        );
      }
    }

    this.physics.step(dt);

    if (this.started && running) {
      this.checkEvacuation();
      this.checkFailure(now);
    }

    if (this.tickCount % 2 === 0) {
      this.broadcast(MSG.snapshot, this.makeSnapshot(this.tickCount % 40 === 0));
    }
    this.flushEvents();
  }

  private checkEvacuation(): void {
    if (!this.mission.extractionOpen) return;
    const alive = this.connectedPlayers().filter((p) => !p.downed);
    if (alive.length === 0) return;
    const pad = FACILITY.anchors.evacPad;
    const onPad = alive.filter((p) => distance2D(p, pad) <= EVAC_PAD_RADIUS).length;
    const result = this.mission.evacuate(onPad, alive.length);
    if (result.ok && this.mission.stage === 'success') {
      this.lastResult = 'success';
      this.pushEvent({ type: 'victory', data: 'MISSION COMPLETE' });
      this.pushEvent({ type: 'sound', data: 'mission_success' });
    }
  }

  private checkFailure(now: number): void {
    if (!this.started) return;
    if (this.mission.stage === 'success' || this.mission.stage === 'failed') return;
    const connected = this.connectedPlayers();
    if (connected.length === 0) return;
    if (connected.every((p) => p.downed)) {
      const result = this.mission.fail();
      if (result.ok) {
        this.lastResult = 'failed';
        this.pushEvent({ type: 'failed', data: 'SIGNAL LOST' });
        this.pushEvent({ type: 'sound', data: 'mission_failed' });
      }
    }
    void now;
  }

  private makeSnapshot(fullProps: boolean): Snapshot {
    const now = Date.now();
    const players: NetPlayer[] = [...this.players.values()].map((p) => ({
      id: p.id,
      name: p.name,
      color: p.color,
      x: round(p.x),
      y: round(p.y),
      z: round(p.z),
      yaw: round(p.yaw, 3),
      pitch: round(p.pitch, 3),
      anim: p.anim,
      carry: p.carry,
      downed: p.downed,
      revive: round(p.revive, 1),
      suit: round(p.suit, 1),
      battery: round(p.battery, 1),
      flashlight: p.flashlight,
      hasKeycard: p.hasKeycard,
      ready: p.ready,
      host: p.id === this.hostId,
      connected: p.connected,
      area: p.area,
    }));

    const allProps = this.physics.snapshot();
    let props: NetProp[] = allProps;
    if (!fullProps) {
      const changed: NetProp[] = [];
      for (const prop of allProps) {
        const key = `${prop.x},${prop.y},${prop.z},${prop.qx},${prop.qy},${prop.qz},${prop.qw},${prop.held},${prop.holders},${prop.socket}`;
        if (this.propHash.get(prop.id) !== key) {
          this.propHash.set(prop.id, key);
          changed.push(prop);
        }
      }
      props = changed;
    } else {
      this.propHash.clear();
      for (const prop of allProps) {
        this.propHash.set(
          prop.id,
          `${prop.x},${prop.y},${prop.z},${prop.qx},${prop.qy},${prop.qz},${prop.qw},${prop.held},${prop.holders},${prop.socket}`,
        );
      }
    }
    for (const id of this.removedProps) {
      props.push({
        id,
        kind: 'core',
        x: 0,
        y: 0,
        z: 0,
        qx: 0,
        qy: 0,
        qz: 0,
        qw: 1,
        held: false,
        holders: 0,
        socket: -1,
        removed: true,
      });
    }
    this.removedProps = [];

    const items: NetItem[] = [...this.items.values()].map((i) => ({
      id: i.id,
      kind: i.kind,
      x: i.x,
      y: i.y,
      z: i.z,
      taken: i.taken,
    }));

    const doors: NetDoor[] = [...this.doors.entries()].map(([id, d]) => ({
      id,
      open: d.open,
      locked: d.locked,
    }));

    const creatures: NetCreature[] = [
      {
        id: 'watcher',
        x: round(this.creatures.watcher.x),
        y: 0,
        z: round(this.creatures.watcher.z),
        yaw: round(this.creatures.watcher.yaw, 3),
        state: this.creatures.watcher.state === 'chase' ? 'chase' : this.creatures.watcher.state,
        alert: round(this.creatures.watcher.alert, 2),
        carrying: null,
      },
      {
        id: 'scrambler',
        x: round(this.creatures.scrambler.x),
        y: 0,
        z: round(this.creatures.scrambler.z),
        yaw: round(this.creatures.scrambler.yaw, 3),
        state:
          this.creatures.scrambler.state === 'carry'
            ? 'carry'
            : this.creatures.scrambler.state === 'follow'
              ? 'wander'
              : this.creatures.scrambler.state === 'startled'
                ? 'flee'
                : this.creatures.scrambler.state === 'steal'
                  ? 'wander'
                  : this.creatures.scrambler.state,
        alert: this.creatures.scrambler.state === 'follow' ? 0.4 : 0,
        carrying: this.creatures.scrambler.carrying,
      },
    ];

    return {
      t: now,
      tick: this.tickCount,
      full: fullProps,
      started: this.started,
      players,
      props,
      creatures,
      doors,
      items,
      mission: this.mission.toNet(),
      events: [],
    };
  }

  /* ---------------------------------------------------------------- */
  /* Events and helpers                                                */
  /* ---------------------------------------------------------------- */

  private pushEvent(event: GameEvent): void {
    this.events.push(event);
    if (this.events.length > 40) this.events.shift();
  }

  private flushEvents(): void {
    if (this.events.length === 0) return;
    const general: GameEvent[] = [];
    const targeted = new Map<string, GameEvent[]>();
    for (const event of this.events) {
      if (event.to) {
        const list = targeted.get(event.to) ?? [];
        list.push(event);
        targeted.set(event.to, list);
      } else {
        general.push(event);
      }
    }
    this.events = [];
    if (general.length > 0) this.broadcast(MSG.snapshot, { events: general } as Partial<Snapshot>);
    for (const [id, list] of targeted) {
      const client = this.clients.find((c) => c.sessionId === id);
      if (client) client.send(MSG.snapshot, { events: list });
    }
  }

  private toast(playerId: string, message: string): void {
    this.pushEvent({ type: 'toast', data: message, to: playerId });
  }

  private connectedPlayers(): Player[] {
    return [...this.players.values()].filter((p) => p.connected);
  }
}

function round(v: number, digits = 2): number {
  const m = 10 ** digits;
  return Math.round(v * m) / m;
}
