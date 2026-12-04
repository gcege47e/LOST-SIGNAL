import type { Snapshot } from './types.js';

export const ROOM_NAME = 'sector09';
export const TICK_HZ = 20;
export const INPUT_HZ = 20;
export const SNAPSHOT_HZ = 15;

export const MSG = {
  welcome: 'welcome',
  snapshot: 'snap',
  input: 'in',
  action: 'act',
  ready: 'ready',
  start: 'start',
  profile: 'profile',
  error: 'err',
  ping: 'ping',
  pong: 'pong',
} as const;

export type ActionType =
  | 'grab'
  | 'drop'
  | 'throw'
  | 'socket'
  | 'breaker'
  | 'terminal'
  | 'keypad'
  | 'door'
  | 'keycard'
  | 'revive'
  | 'boost';

export interface ActionMessage {
  a: ActionType;
  id?: string;
  code?: string;
  on?: boolean;
}

export interface InputMessage {
  /** Authoritative position candidate [x, y, z]. */
  p: [number, number, number];
  /** Yaw in radians. */
  y: number;
  /** Pitch in radians. */
  pt: number;
  /** Animation hint. */
  a: string;
  /** Horizontal speed in m/s. */
  m: number;
  /** Client tick number. */
  q: number;
}

export interface WelcomeMessage {
  id: string;
  code: string;
  hostId: string;
  missionCodeVisible: false;
  serverTime: number;
}

export interface ProfileMessage {
  name: string;
  color: number;
}

export interface ErrorMessage {
  code: string;
  message: string;
}

export type SnapshotMessage = Snapshot;

export interface PingMessage {
  t: number;
  c: number;
}
