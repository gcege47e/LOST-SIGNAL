import { Client, Room } from 'colyseus.js';
import {
  MSG,
  ROOM_NAME,
  sanitizeName,
  type ActionMessage,
  type GameEvent,
  type NetCreature,
  type NetDoor,
  type NetItem,
  type NetMission,
  type NetPlayer,
  type NetProp,
  type Snapshot,
} from '@lost-signal/shared';

export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'closed';

export interface NetworkState {
  players: Map<string, NetPlayer>;
  props: Map<string, NetProp>;
  items: Map<string, NetItem>;
  doors: Map<string, NetDoor>;
  creatures: NetCreature[];
  mission: NetMission | null;
  started: boolean;
  tick: number;
  lastSnapshotAt: number;
}

export interface NetworkEvents {
  onStatus?: (status: ConnectionStatus, detail?: string) => void;
  onEvent?: (event: GameEvent) => void;
  onSnapshot?: (state: NetworkState) => void;
  onJoined?: (code: string, selfId: string, hostId: string) => void;
  onLeft?: (code: number, reason?: string) => void;
}

function serverUrl(): string {
  const fromEnv = import.meta.env.VITE_SERVER_URL as string | undefined;
  if (fromEnv) return fromEnv;
  return window.location.origin;
}

export class Network {
  private client: Client | null = null;
  private room: Room | null = null;
  private pingTimer: number | null = null;
  private reconnectAttempts = 0;
  private intentionallyLeft = false;
  readonly events: NetworkEvents;
  status: ConnectionStatus = 'idle';
  myId = '';
  code = '';
  hostId = '';
  latency = 0;
  name = '';
  color = 0;

  state: NetworkState = {
    players: new Map(),
    props: new Map(),
    items: new Map(),
    doors: new Map(),
    creatures: [],
    mission: null,
    started: false,
    tick: 0,
    lastSnapshotAt: 0,
  };

  constructor(events: NetworkEvents = {}) {
    this.events = events;
  }

  private setStatus(status: ConnectionStatus, detail?: string): void {
    this.status = status;
    this.events.onStatus?.(status, detail);
  }

  async createRoom(name: string, color: number): Promise<string> {
    this.intentionallyLeft = false;
    this.name = sanitizeName(name);
    this.color = color;
    this.setStatus('connecting');
    try {
      this.client = new Client(serverUrl());
      const room = await this.client.create(ROOM_NAME, { name: this.name, color });
      await this.setupRoom(room);
      return room.roomId;
    } catch (error) {
      this.setStatus('closed', friendlyError(error));
      throw error;
    }
  }

  async joinRoom(code: string, name: string, color: number): Promise<string> {
    this.intentionallyLeft = false;
    this.name = sanitizeName(name);
    this.color = color;
    this.setStatus('connecting');
    try {
      this.client = new Client(serverUrl());
      const room = await this.client.joinById(code.trim(), { name: this.name, color });
      await this.setupRoom(room);
      return room.roomId;
    } catch (error) {
      this.setStatus('closed', friendlyError(error));
      throw error;
    }
  }

  private async setupRoom(room: Room): Promise<void> {
    this.room = room;
    this.code = room.roomId;
    this.myId = room.sessionId;
    this.status = 'connected';
    this.reconnectAttempts = 0;

    room.onMessage(MSG.welcome, (message: { id: string; code: string; hostId: string }) => {
      this.myId = message.id;
      this.code = message.code;
      this.hostId = message.hostId;
      this.events.onJoined?.(this.code, this.myId, this.hostId);
      this.setStatus('connected');
    });
    room.onMessage(MSG.snapshot, (snapshot: Partial<Snapshot>) => this.applySnapshot(snapshot));
    room.onMessage(MSG.pong, (message: { t: number }) => {
      if (typeof message?.t === 'number') {
        this.latency = Math.max(0, Math.round(performance.now() - message.t));
      }
    });
    room.onMessage(MSG.error, (message: { message?: string }) => {
      if (message?.message) this.events.onEvent?.({ type: 'toast', data: message.message });
    });

    room.onLeave((code) => {
      this.stopPing();
      if (this.intentionallyLeft) {
        this.setStatus('closed');
        this.events.onLeft?.(code, undefined);
        return;
      }
      this.setStatus('reconnecting', 'Connection lost — reconnecting…');
      void this.attemptReconnect(code);
    });

    room.onError((code, message) => {
      this.setStatus('closed', message ?? `Room error ${code}`);
    });

    this.startPing();
    this.setStatus('connected');
  }

  private async attemptReconnect(code: number): Promise<void> {
    const room = this.room;
    if (!room) {
      this.events.onLeft?.(code, 'Connection closed');
      return;
    }
    const token = room.reconnectionToken;
    while (this.reconnectAttempts < 4 && !this.intentionallyLeft) {
      this.reconnectAttempts++;
      try {
        const client = this.client ?? new Client(serverUrl());
        this.client = client;
        const next = await client.reconnect(token);
        this.room = next;
        await this.setupRoom(next);
        this.events.onEvent?.({ type: 'toast', data: 'Reconnected to Sector 09', });
        return;
      } catch {
        await new Promise((resolve) => setTimeout(resolve, 1200));
      }
    }
    this.setStatus('closed', 'Connection lost');
    this.events.onLeft?.(code, 'Connection lost');
  }

  private applySnapshot(partial: Partial<Snapshot>): void {
    const s = this.state;
    if (partial.players) {
      s.players.clear();
      for (const player of partial.players) s.players.set(player.id, player);
    }
    if (partial.props) {
      if (partial.full) {
        s.props.clear();
        for (const prop of partial.props) {
          if (!prop.removed) s.props.set(prop.id, prop);
        }
      } else {
        for (const prop of partial.props) {
          if (prop.removed) s.props.delete(prop.id);
          else s.props.set(prop.id, prop);
        }
      }
    }
    if (partial.items) s.items = new Map(partial.items.map((item) => [item.id, item]));
    if (partial.doors) s.doors = new Map(partial.doors.map((door) => [door.id, door]));
    if (partial.creatures) s.creatures = partial.creatures;
    if (partial.mission) s.mission = partial.mission;
    if (typeof partial.started === 'boolean') s.started = partial.started;
    if (typeof partial.tick === 'number') s.tick = partial.tick;
    s.lastSnapshotAt = performance.now();
    if (partial.events) {
      for (const event of partial.events) this.events.onEvent?.(event);
    }
    this.events.onSnapshot?.(s);
    const host = [...s.players.values()].find((p) => p.host);
    if (host) this.hostId = host.id;
  }

  private startPing(): void {
    this.stopPing();
    this.pingTimer = window.setInterval(() => {
      this.room?.send(MSG.ping, { t: performance.now() });
    }, 2000);
  }

  private stopPing(): void {
    if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
    this.pingTimer = null;
  }

  sendInput(
    position: { x: number; y: number; z: number },
    yaw: number,
    pitch: number,
    anim: string,
    moveSpeed: number,
    sequence: number,
  ): void {
    if (!this.room) return;
    this.room.send(MSG.input, {
      p: [round(position.x), round(position.y), round(position.z)],
      y: round(yaw, 3),
      pt: round(pitch, 3),
      a: anim,
      m: round(moveSpeed, 2),
      q: sequence,
    });
  }

  action(message: ActionMessage): void {
    this.room?.send(MSG.action, message);
  }

  setReady(value: boolean): void {
    this.room?.send(MSG.ready, value);
  }

  start(): void {
    this.room?.send(MSG.start, {});
  }

  updateProfile(name: string, color: number): void {
    this.name = sanitizeName(name);
    this.color = color;
    this.room?.send(MSG.profile, { name: this.name, color });
  }

  async leave(): Promise<void> {
    this.intentionallyLeft = true;
    this.stopPing();
    try {
      await this.room?.leave(true);
    } catch {
      /* already gone */
    }
    this.room = null;
    this.state = {
      players: new Map(),
      props: new Map(),
      items: new Map(),
      doors: new Map(),
      creatures: [],
      mission: null,
      started: false,
      tick: 0,
      lastSnapshotAt: 0,
    };
    this.setStatus('idle');
  }

  get isConnected(): boolean {
    return this.status === 'connected' && Boolean(this.room);
  }

  get me(): NetPlayer | null {
    return this.state.players.get(this.myId) ?? null;
  }

  get playerCount(): number {
    return [...this.state.players.values()].filter((p) => p.connected).length;
  }
}

function round(v: number, digits = 3): number {
  const m = 10 ** digits;
  return Math.round(v * m) / m;
}

function friendlyError(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  if (/not found|404/i.test(text)) return 'Room not found. Check the invite code.';
  if (/full/i.test(text)) return 'That room is already full (4 explorers max).';
  if (/ECONNREFUSED|Failed to fetch|NetworkError/i.test(text)) return 'Cannot reach the game server.';
  if (/seat reservation|expired/i.test(text)) return 'That invitation expired. Ask the host for a new code.';
  return text || 'Connection failed.';
}
