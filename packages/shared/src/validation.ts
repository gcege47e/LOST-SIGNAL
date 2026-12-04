import { clamp } from './rng.js';

export const PLAYER_COLORS = [
  '#ff9a3c',
  '#39d3d9',
  '#ffd166',
  '#f26d85',
] as const;

export const MAX_PLAYERS = 4;
export const MIN_PLAYERS = 2;

const RESERVED = new Set(['admin', 'host', 'server', 'system', 'null', 'undefined', 'lostsignal']);

export function sanitizeName(raw: unknown): string {
  if (typeof raw !== 'string') return 'Explorer';
  const stripped = raw
    .replace(/[\u0000-\u001f\u007f<>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 16);
  if (stripped.length < 2) return 'Explorer';
  if (RESERVED.has(stripped.toLowerCase())) return 'Explorer';
  return stripped;
}

export function sanitizeColor(raw: unknown): number {
  const n = typeof raw === 'number' ? raw : Number(raw);
  if (!Number.isFinite(n)) return 0;
  const i = Math.trunc(n);
  if (i < 0 || i >= PLAYER_COLORS.length) return 0;
  return i;
}

/** Room codes are the Colyseus room ids; keep them to a safe charset. */
export function sanitizeRoomCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 32);
}

export function sanitizeCode(raw: unknown): string {
  if (typeof raw !== 'string') return '';
  return raw.replace(/\D/g, '').slice(0, 4);
}

export function isFiniteNumber(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}

/** Validates a position update, returning null when the packet is malformed. */
export function readPosition(payload: unknown): { x: number; y: number; z: number } | null {
  if (typeof payload !== 'object' || payload === null) return null;
  const p = payload as Record<string, unknown>;
  const arr = p.p;
  if (!Array.isArray(arr) || arr.length !== 3) return null;
  const [x, y, z] = arr;
  if (!isFiniteNumber(x) || !isFiniteNumber(y) || !isFiniteNumber(z)) return null;
  if (Math.abs(x) > 200 || Math.abs(z) > 200 || y < -5 || y > 40) return null;
  return { x, y, z };
}

export function distance2D(
  a: { x: number; z: number },
  b: { x: number; z: number },
): number {
  const dx = a.x - b.x;
  const dz = a.z - b.z;
  return Math.sqrt(dx * dx + dz * dz);
}

export function withinReach(
  a: { x: number; z: number },
  b: { x: number; z: number },
  reach = 3.2,
): boolean {
  return distance2D(a, b) <= reach;
}

export function clampSuit(v: number): number {
  return clamp(v, 0, 100);
}

/** Simple token bucket used to rate limit chatty client messages. */
export class RateLimiter {
  private tokens: number;
  private last: number;

  constructor(
    private readonly capacity: number,
    private readonly refillPerSecond: number,
  ) {
    this.tokens = capacity;
    this.last = Date.now();
  }

  take(cost = 1): boolean {
    const now = Date.now();
    const elapsed = (now - this.last) / 1000;
    this.last = now;
    this.tokens = Math.min(this.capacity, this.tokens + elapsed * this.refillPerSecond);
    if (this.tokens < cost) return false;
    this.tokens -= cost;
    return true;
  }
}
