import { describe, expect, it } from 'vitest';
import { CollisionWorld, NavGrid } from '@lost-signal/shared';

const bounds = { x0: -10, x1: 10, z0: -10, z1: 10 };

describe('navigation grid', () => {
  it('finds a straight path in open space', () => {
    const nav = new NavGrid(new CollisionWorld([]), bounds, 1, 0.4);
    const path = nav.findPath({ x: -6, y: 0, z: 0 }, { x: 6, y: 0, z: 0 });
    expect(path.length).toBeGreaterThan(3);
    const end = path[path.length - 1];
    expect(Math.abs(end.x - 6)).toBeLessThan(1.5);
    expect(Math.abs(end.z)).toBeLessThan(1.5);
  });

  it('routes around a solid wall', () => {
    const wall = { x: 0, z: 0, y: 1.6, sx: 1, sy: 3, sz: 12 };
    const nav = new NavGrid(new CollisionWorld([wall]), bounds, 1, 0.4);
    const path = nav.findPath({ x: -6, y: 0, z: 0 }, { x: 6, y: 0, z: 0 });
    expect(path.length).toBeGreaterThan(8);
    expect(path.some((p) => Math.abs(p.z) > 4)).toBe(true);
  });

  it('clamps an out-of-bounds target to the grid edge', () => {
    const nav = new NavGrid(new CollisionWorld([]), bounds, 1, 0.4);
    const path = nav.findPath({ x: 0, y: 0, z: 0 }, { x: 500, y: 0, z: 500 });
    expect(path.length).toBeGreaterThan(0);
    const end = path[path.length - 1];
    expect(end.x).toBeLessThanOrEqual(bounds.x1);
    expect(end.z).toBeLessThanOrEqual(bounds.z1);
  });

  it('marks the middle of a solid block as blocked', () => {
    const nav = new NavGrid(new CollisionWorld([{ x: 0, z: 0, y: 1.6, sx: 4, sy: 3, sz: 4 }]), bounds, 1, 0.4);
    const cell = nav.toCell(0, 0);
    expect(nav.isOpen(cell.cx, cell.cz)).toBe(false);
    expect(nav.nearestOpen(cell.cx, cell.cz)).not.toBeNull();
  });
});
