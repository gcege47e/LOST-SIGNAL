import { describe, expect, it } from 'vitest';
import {
  FACILITY,
  DOORS,
  ROOMS,
  CollisionWorld,
  NavGrid,
  colliderBoxes,
  buildWalls,
  roomById,
} from '@lost-signal/shared';

const allDoors = DOORS.map((d) => d.id);

describe('Sector 09 map', () => {
  it('contains eight named rooms plus connectors', () => {
    const playable = FACILITY.rooms.filter((r) => r.kind !== 'connector');
    expect(playable).toHaveLength(8);
    expect(new Set(playable.map((r) => r.id)).size).toBe(8);
    expect(FACILITY.rooms.some((r) => r.kind === 'connector')).toBe(true);
  });

  it('has unique doors and props with sane sizes', () => {
    expect(new Set(DOORS.map((d) => d.id)).size).toBe(DOORS.length);
    expect(FACILITY.props.length).toBeGreaterThan(60);
    for (const prop of FACILITY.props) {
      expect(Number.isFinite(prop.x)).toBe(true);
      expect(Number.isFinite(prop.z)).toBe(true);
    }
  });

  it('generates walls around every room', () => {
    const walls = buildWalls(FACILITY.rooms, DOORS);
    expect(walls.length).toBeGreaterThan(FACILITY.rooms.length * 2);
    for (const w of walls) {
      expect(w.sx).toBeGreaterThan(0);
      expect(w.sz).toBeGreaterThan(0);
    }
  });

  it('includes closed doors as colliders and drops them when open', () => {
    const closed = colliderBoxes(FACILITY, []);
    const open = colliderBoxes(FACILITY, allDoors);
    expect(closed.length).toBeGreaterThan(open.length);
  });

  it('keeps the spawn point clear of geometry', () => {
    const world = new CollisionWorld(colliderBoxes(FACILITY, allDoors));
    expect(world.blocked(FACILITY.spawn.x, FACILITY.spawn.z, 0.38)).toBe(false);
  });

  it('can path from the spawn to every important anchor with doors open', () => {
    const world = new CollisionWorld(colliderBoxes(FACILITY, allDoors));
    const nav = new NavGrid(world, FACILITY.bounds, 1, 0.55);
    const spawn = { x: FACILITY.spawn.x, y: 0, z: FACILITY.spawn.z };
    const targets = [
      ...FACILITY.rooms.filter((r) => r.kind !== 'connector').map((r) => ({
        name: r.id,
        x: (r.rect.x0 + r.rect.x1) / 2,
        z: (r.rect.z0 + r.rect.z1) / 2,
      })),
      { name: 'breaker', ...FACILITY.anchors.breaker },
      { name: 'terminal', ...FACILITY.anchors.controlTerminal },
      { name: 'keypad', ...FACILITY.anchors.keypad },
      { name: 'evac', ...FACILITY.anchors.evacPad },
      ...FACILITY.anchors.sockets.map((s, i) => ({ name: `socket${i}`, x: s.x, z: s.z })),
    ];
    for (const target of targets) {
      const path = nav.findPath(spawn, { x: target.x, y: 0, z: target.z });
      expect(path.length, `no route to ${target.name}`).toBeGreaterThan(0);
    }
  });

  it('exposes the fixture anchors used by gameplay', () => {
    expect(FACILITY.anchors.sockets).toHaveLength(3);
    expect(roomById(FACILITY, 'generator')?.rect.x0).toBeLessThan(FACILITY.anchors.sockets[0].x);
    const keycardDoor = DOORS.find((d) => d.lock === 'keycard');
    expect(keycardDoor?.id).toBe('d_quar_room');
    expect(DOORS.find((d) => d.id === 'd_ext_blast')?.lock).toBe('code');
    expect(ROOMS.some((r) => r.id === 'extraction')).toBe(true);
  });
});
