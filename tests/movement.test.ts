import { describe, expect, it } from 'vitest';
import {
  CollisionWorld,
  createBody,
  stepPlayer,
  forwardVector,
  PLAYER_RADIUS,
  WALK_SPEED,
  RUN_SPEED,
} from '@lost-signal/shared';
import type { WallBox } from '@lost-signal/shared';

const wall = (x: number, z: number, sx: number, sz: number, y = 1.6): WallBox => ({
  x,
  z,
  y,
  sx,
  sy: 3.2,
  sz,
});

function step(world: CollisionWorld, x: number, z: number, dx: number, dz: number, yaw = 0, dt = 0.05, sprint = false) {
  const body = createBody(x, 0, z);
  for (let i = 0; i < 20; i++) {
    stepPlayer(body, { moveX: dx, moveZ: dz, yaw, jump: false, sprint }, dt, world);
  }
  return body;
}

describe('character movement', () => {
  it('walks forward along -Z at yaw 0', () => {
    const body = step(new CollisionWorld([]), 0, 0, 0, 1);
    expect(body.z).toBeLessThan(-1);
    expect(Math.abs(body.x)).toBeLessThan(0.01);
  });

  it('walks forward along +X when facing +X', () => {
    const body = step(new CollisionWorld([]), 0, 0, 0, 1, Math.PI / 2);
    expect(body.x).toBeGreaterThan(1);
    expect(Math.abs(body.z)).toBeLessThan(0.01);
  });

  it('strafes right toward +X at yaw 0', () => {
    const body = step(new CollisionWorld([]), 0, 0, 1, 0);
    expect(body.x).toBeGreaterThan(1);
    expect(Math.abs(body.z)).toBeLessThan(0.01);
  });

  it('sprinting is faster than walking', () => {
    const walk = step(new CollisionWorld([]), 0, 0, 0, 1, 0, 0.05, false);
    const run = step(new CollisionWorld([]), 0, 0, 0, 1, 0, 0.05, true);
    expect(Math.abs(run.z)).toBeGreaterThan(Math.abs(walk.z) * 1.2);
    expect(RUN_SPEED).toBeGreaterThan(WALK_SPEED);
  });

  it('stops at a wall instead of passing through it', () => {
    const world = new CollisionWorld([wall(0, -3, 10, 0.4)]);
    const body = step(world, 0, 0, 0, 1);
    expect(body.z).toBeGreaterThan(-3 + PLAYER_RADIUS - 0.05);
  });

  it('pushes a body that starts inside a wall back out', () => {
    const world = new CollisionWorld([wall(0, 0, 2, 2)]);
    const resolved = world.resolve(0.1, 0.1);
    expect(resolved.hit).toBe(true);
    expect(Math.hypot(resolved.x, resolved.z)).toBeGreaterThan(0.9);
  });

  it('keeps the player on the floor after a jump', () => {
    const body = createBody(0, 0, 0);
    const world = new CollisionWorld([]);
    stepPlayer(body, { moveX: 0, moveZ: 0, yaw: 0, jump: true, sprint: false }, 0.05, world);
    expect(body.y).toBeGreaterThan(0);
    for (let i = 0; i < 60; i++) {
      stepPlayer(body, { moveX: 0, moveZ: 0, yaw: 0, jump: false, sprint: false }, 0.05, world);
    }
    expect(body.y).toBeCloseTo(0, 3);
    expect(body.onGround).toBe(true);
  });
});

describe('view vectors', () => {
  it('matches yaw 0 to -Z and yaw PI/2 to +X', () => {
    const a = forwardVector(0);
    expect(a.x).toBeCloseTo(0, 5);
    expect(a.z).toBeCloseTo(-1, 5);
    const b = forwardVector(Math.PI / 2);
    expect(b.x).toBeCloseTo(1, 5);
    expect(b.z).toBeCloseTo(0, 5);
  });

  it('treats positive pitch as looking up', () => {
    expect(forwardVector(0, 0.5).y).toBeGreaterThan(0);
    expect(forwardVector(0, -0.5).y).toBeLessThan(0);
  });
});
