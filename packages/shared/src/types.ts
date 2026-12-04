/** Shared geometry, world and network data types for LOST SIGNAL. */

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

export type Side = 'n' | 's' | 'e' | 'w';

export interface Theme {
  floor: string;
  wall: string;
  wallTrim: string;
  accent: string;
  light: string;
  fog: string;
}

export interface RoomDef {
  id: string;
  name: string;
  rect: Rect;
  height: number;
  theme: Theme;
  /** Which perimeter walls to build. Defaults to all four. */
  wallSides?: Side[];
  /** Connectors are narrow links between rooms. */
  kind?: 'room' | 'connector';
  /** Short label used by the HUD location readout. */
  tag: string;
}

export type DoorLock = 'open' | 'keycard' | 'power' | 'code';

export interface DoorDef {
  id: string;
  label: string;
  x: number;
  z: number;
  width: number;
  height: number;
  /** Direction the doorway opening spans. */
  axis: 'x' | 'z';
  lock: DoorLock;
  room: string;
}

export interface WallBox {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
}

export interface LightDef {
  id: string;
  room: string;
  x: number;
  y: number;
  z: number;
  color: string;
  intensity: number;
  range: number;
  /** 0 = steady, otherwise the light flickers at this speed. */
  flicker: number;
}

export type PropKind =
  | 'crate'
  | 'barrel'
  | 'canister'
  | 'core'
  | 'chair'
  | 'mug'
  | 'toolbox'
  | 'cone'
  | 'desk'
  | 'shelf'
  | 'terminal'
  | 'console'
  | 'tank'
  | 'pipe'
  | 'vent'
  | 'sign'
  | 'specimen'
  | 'gurney'
  | 'pillar'
  | 'screen'
  | 'cable'
  | 'pallet'
  | 'bucket'
  | 'medcab';

export interface PropDef {
  id: string;
  kind: PropKind;
  x: number;
  y: number;
  z: number;
  rotY: number;
  scale: number;
  /** Simulated by the authoritative physics server. */
  dynamic: boolean;
  /** Can be picked up and carried. */
  carry: boolean;
  mass: number;
  room: string;
  /** Cores must be carried by two players. */
  heavy?: boolean;
  /** Randomised objective item slot (core / keycard). */
  objective?: 'core' | 'keycard';
  /** Candidate spots that share a group are interchangeable. */
  spawnGroup?: string;
  label?: string;
}

export interface Facility {
  rooms: RoomDef[];
  doors: DoorDef[];
  walls: WallBox[];
  lights: LightDef[];
  props: PropDef[];
  bounds: Rect;
  spawn: Vec3;
  /** Named gameplay anchors. */
  anchors: {
    sockets: Vec3[];
    breaker: Vec3;
    breakerFacing: number;
    controlTerminal: Vec3;
    controlFacing: number;
    keypad: Vec3;
    keypadFacing: number;
    evacPad: Vec3;
    keycardSpots: Vec3[];
    coreSpots: Record<string, Vec3[]>;
    watcherPatrol: Vec3[];
    scramblerPatrol: Vec3[];
  };
}

export interface Palette {
  navy: string;
  deepTeal: string;
  teal: string;
  cyan: string;
  turquoise: string;
  orange: string;
  red: string;
  yellow: string;
  grey: string;
  lightGrey: string;
}

/* ------------------------------------------------------------------ */
/* Network state                                                       */
/* ------------------------------------------------------------------ */

export type PlayerAnim =
  | 'idle'
  | 'walk'
  | 'run'
  | 'jump'
  | 'fall'
  | 'carry'
  | 'downed'
  | 'interact'
  | 'startled';

export interface NetPlayer {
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
  flashlight: boolean;
  hasKeycard: boolean;
  ready: boolean;
  host: boolean;
  connected: boolean;
  area: string;
}

export interface NetProp {
  id: string;
  kind: PropKind;
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
  held: boolean;
  /** Number of players currently holding a heavy object. */
  holders: number;
  /** Socket index for generator cores that have been installed. */
  socket: number;
  removed: boolean;
  label?: string;
}

export interface NetCreature {
  id: 'watcher' | 'scrambler';
  x: number;
  y: number;
  z: number;
  yaw: number;
  state: 'patrol' | 'investigate' | 'chase' | 'wander' | 'carry' | 'flee';
  alert: number;
  carrying: string | null;
}

export interface NetDoor {
  id: string;
  open: boolean;
  locked: boolean;
}

export type MissionStage = 'collect' | 'power' | 'control' | 'extract' | 'success' | 'failed';

export interface NetMission {
  stage: MissionStage;
  coresPlaced: number;
  sockets: boolean[];
  switches: boolean[];
  code: string;
  codeKnown: boolean;
  extractionOpen: boolean;
  progress: number;
  message: string;
}

export interface Snapshot {
  t: number;
  tick: number;
  /** True when every prop is included (periodic resync). */
  full?: boolean;
  /** Has the expedition been launched in this room? */
  started: boolean;
  players: NetPlayer[];
  props: NetProp[];
  creatures: NetCreature[];
  doors: NetDoor[];
  items: NetItem[];
  mission: NetMission;
  events: GameEvent[];
}

export interface NetItem {
  id: string;
  kind: 'keycard' | 'core';
  x: number;
  y: number;
  z: number;
  taken: boolean;
}

export type GameEventType =
  | 'toast'
  | 'sound'
  | 'mission'
  | 'pickup'
  | 'impact'
  | 'startle'
  | 'downed'
  | 'revived'
  | 'victory'
  | 'failed'
  | 'door';

export interface GameEvent {
  type: GameEventType;
  /** Event specific payload. */
  data: string;
  x?: number;
  y?: number;
  z?: number;
  /** Player the event is aimed at, if any. */
  to?: string;
}

export interface PlayerProfile {
  name: string;
  color: number;
  missions: number;
  playtime: number;
}
