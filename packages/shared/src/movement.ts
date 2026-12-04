import type { Vec3, WallBox } from './types.js';

export const PLAYER_RADIUS = 0.38;
export const PLAYER_HEIGHT = 1.75;
export const EYE_HEIGHT = 1.62;
export const WALK_SPEED = 3.6;
export const RUN_SPEED = 6.3;
export const CARRY_SPEED_MULT = 0.82;
export const ACCEL_GROUND = 42;
export const ACCEL_AIR = 9;
export const FRICTION = 12;
export const GRAVITY = 19;
export const JUMP_SPEED = 6.2;
export const MAX_STEP = 0.35;

export interface Collider {
  x: number;
  z: number;
  hx: number;
  hz: number;
  y0: number;
  y1: number;
}

export interface InputState {
  moveX: number;
  moveZ: number;
  yaw: number;
  jump: boolean;
  sprint: boolean;
  crouch?: boolean;
}

/** Axis aligned collision world shared by the client predictor and server validator. */
export class CollisionWorld {
  readonly colliders: Collider[] = [];

  constructor(walls: WallBox[]) {
    for (const w of walls) {
      this.colliders.push({
        x: w.x,
        z: w.z,
        hx: w.sx / 2,
        hz: w.sz / 2,
        y0: w.y - w.sy / 2,
        y1: w.y + w.sy / 2,
      });
    }
  }

  /** Pushes a circle (in XZ) out of every wall it overlaps. */
  resolve(x: number, z: number, radius = PLAYER_RADIUS): { x: number; z: number; hit: boolean } {
    let px = x;
    let pz = z;
    let hit = false;
    for (let iter = 0; iter < 3; iter++) {
      let moved = false;
      for (const c of this.colliders) {
        const minX = c.x - c.hx;
        const maxX = c.x + c.hx;
        const minZ = c.z - c.hz;
        const maxZ = c.z + c.hz;
        if (px < minX - radius || px > maxX + radius || pz < minZ - radius || pz > maxZ + radius) {
          continue;
        }
        const closestX = px < minX ? minX : px > maxX ? maxX : px;
        const closestZ = pz < minZ ? minZ : pz > maxZ ? maxZ : pz;
        const dx = px - closestX;
        const dz = pz - closestZ;
        const distSq = dx * dx + dz * dz;
        if (distSq >= radius * radius) continue;
        hit = true;
        if (distSq > 1e-8) {
          const dist = Math.sqrt(distSq);
          const push = radius - dist;
          px += (dx / dist) * push;
          pz += (dz / dist) * push;
        } else {
          // Centre is inside the box: push out along the shallowest axis.
          const toLeft = px - (minX - radius);
          const toRight = maxX + radius - px;
          const toTop = pz - (minZ - radius);
          const toBottom = maxZ + radius - pz;
          const m = Math.min(toLeft, toRight, toTop, toBottom);
          if (m === toLeft) px = minX - radius;
          else if (m === toRight) px = maxX + radius;
          else if (m === toTop) pz = minZ - radius;
          else pz = maxZ + radius;
        }
        moved = true;
      }
      if (!moved) break;
    }
    return { x: px, z: pz, hit };
  }

  blocked(x: number, z: number, radius = PLAYER_RADIUS): boolean {
    const res = this.resolve(x, z, radius);
    return Math.abs(res.x - x) > 1e-4 || Math.abs(res.z - z) > 1e-4;
  }

  /** 2D line of sight test against wall boxes. */
  lineOfSight(ax: number, az: number, bx: number, bz: number): boolean {
    const dx = bx - ax;
    const dz = bz - az;
    for (const c of this.colliders) {
      const minX = c.x - c.hx;
      const maxX = c.x + c.hx;
      const minZ = c.z - c.hz;
      const maxZ = c.z + c.hz;
      let t0 = 0;
      let t1 = 1;
      if (Math.abs(dx) < 1e-8) {
        if (ax < minX || ax > maxX) continue;
      } else {
        let ta = (minX - ax) / dx;
        let tb = (maxX - ax) / dx;
        if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta);
        t1 = Math.min(t1, tb);
        if (t0 > t1) continue;
      }
      if (Math.abs(dz) < 1e-8) {
        if (az < minZ || az > maxZ) continue;
      } else {
        let ta = (minZ - az) / dz;
        let tb = (maxZ - az) / dz;
        if (ta > tb) [ta, tb] = [tb, ta];
        t0 = Math.max(t0, ta);
        t1 = Math.min(t1, tb);
        if (t0 > t1) continue;
      }
      if (t1 > 0.0001 && t0 < 0.9999) return false;
    }
    return true;
  }
}

export interface PlayerBody {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  onGround: boolean;
}

export function createBody(x: number, y: number, z: number): PlayerBody {
  return { x, y, z, vx: 0, vy: 0, vz: 0, onGround: true };
}

function approach(value: number, target: number, delta: number): number {
  if (value < target) return Math.min(value + delta, target);
  return Math.max(value - delta, target);
}

/**
 * Deterministic kinematic character step. Used by the client for prediction and
 * by the server for sanity checks of submitted positions.
 */
export function stepPlayer(
  body: PlayerBody,
  input: InputState,
  dt: number,
  world: CollisionWorld,
  speedMult = 1,
): PlayerBody {
  const clampedDt = Math.min(Math.max(dt, 0), 0.05);
  const yaw = input.yaw;
  const sin = Math.sin(yaw);
  const cos = Math.cos(yaw);
  // Forward is -Z rotated by yaw; moveZ = +1 means "walk forward".
  let wishX = input.moveX * cos + input.moveZ * sin;
  let wishZ = -input.moveX * sin - input.moveZ * cos;
  const mag = Math.hypot(wishX, wishZ);
  if (mag > 1) {
    wishX /= mag;
    wishZ /= mag;
  }
  const wishMag = Math.min(mag, 1);
  const baseSpeed = (input.sprint ? RUN_SPEED : WALK_SPEED) * speedMult;
  const targetX = wishX * baseSpeed;
  const targetZ = wishZ * baseSpeed;
  const accel = (body.onGround ? ACCEL_GROUND : ACCEL_AIR) * clampedDt;
  const nx = approach(body.vx, targetX, accel);
  const nz = approach(body.vz, targetZ, accel);
  if (wishMag < 0.01 && body.onGround) {
    body.vx = approach(nx, 0, FRICTION * clampedDt);
    body.vz = approach(nz, 0, FRICTION * clampedDt);
  } else {
    body.vx = nx;
    body.vz = nz;
  }

  if (input.jump && body.onGround) {
    body.vy = JUMP_SPEED;
    body.onGround = false;
  }
  body.vy -= GRAVITY * clampedDt;

  // Horizontal move with a couple of sub-steps so fast runners cannot tunnel.
  const steps = Math.max(1, Math.ceil((Math.hypot(body.vx, body.vz) * clampedDt) / 0.2));
  for (let i = 0; i < steps; i++) {
    const sx = (body.vx * clampedDt) / steps;
    const sz = (body.vz * clampedDt) / steps;
    const moved = world.resolve(body.x + sx, body.z + sz, PLAYER_RADIUS);
    if (moved.hit) {
      // Kill the velocity component that pushed us into the wall.
      if (Math.abs(moved.x - (body.x + sx)) > 1e-4) body.vx *= 0.1;
      if (Math.abs(moved.z - (body.z + sz)) > 1e-4) body.vz *= 0.1;
    }
    body.x = moved.x;
    body.z = moved.z;
  }

  body.y += body.vy * clampedDt;
  if (body.y <= 0) {
    body.y = 0;
    body.vy = 0;
    body.onGround = true;
  }
  return body;
}

export function forwardVector(yaw: number, pitch = 0): Vec3 {
  const cosPitch = Math.cos(pitch);
  return {
    x: Math.sin(yaw) * cosPitch,
    y: Math.sin(pitch),
    z: -Math.cos(yaw) * cosPitch,
  };
}

export function clampPitch(pitch: number): number {
  return Math.max(-1.45, Math.min(1.45, pitch));
}
