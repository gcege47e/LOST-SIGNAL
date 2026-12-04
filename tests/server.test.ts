import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { spawn, type ChildProcess } from 'node:child_process';
import { Client, type Room } from 'colyseus.js';
import type { Snapshot } from '@lost-signal/shared';

const PORT = 2599;
const URL = `http://127.0.0.1:${PORT}`;

let server: ChildProcess | undefined;
const rooms: Room[] = [];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitFor<T>(what: string, probe: () => T | undefined | null | false, timeout = 12_000): Promise<T> {
  const start = Date.now();
  while (Date.now() - start < timeout) {
    const value = probe();
    if (value) return value as T;
    await sleep(60);
  }
  throw new Error(`timed out waiting for ${what}`);
}

function snapshotOf(room: Room): Snapshot | undefined {
  return (room as unknown as { __snap?: Snapshot }).__snap;
}

function attach(room: Room): void {
  (room as unknown as { __snap?: Snapshot }).__snap = undefined;
  room.onMessage('snap', (snap: Snapshot) => {
    (room as unknown as { __snap?: Snapshot }).__snap = snap;
  });
}

async function moveTo(room: Room, x: number, z: number, stepSize = 0.9): Promise<void> {
  const snap = await waitFor('own player', () => snapshotOf(room)?.players.find((p) => p.id === room.sessionId));
  let cx = snap.x;
  let cz = snap.z;
  for (let i = 0; i < 160 && Math.hypot(x - cx, z - cz) > 0.5; i++) {
    const d = Math.hypot(x - cx, z - cz);
    const step = Math.min(stepSize, d);
    cx += ((x - cx) / d) * step;
    cz += ((z - cz) / d) * step;
    room.send('in', { p: [cx, 0, cz], y: 0, pt: 0, a: 'walk', m: 3.6, q: i });
    await sleep(55);
  }
  await sleep(180);
}

beforeAll(async () => {
  server = spawn(process.execPath, ['--import', 'tsx', 'server/src/index.ts'], {
    env: { ...process.env, PORT: String(PORT) },
    stdio: 'ignore',
  });
  const start = Date.now();
  while (Date.now() - start < 40_000) {
    try {
      const res = await fetch(`${URL}/health`);
      if (res.ok) return;
    } catch {
      /* not up yet */
    }
    await sleep(300);
  }
  throw new Error('game server did not become healthy');
});

afterAll(async () => {
  for (const room of rooms) {
    try {
      await room.leave();
    } catch {
      /* already gone */
    }
  }
  if (server && !server.killed) {
    server.kill('SIGTERM');
    await sleep(400);
    if (!server.killed) server.kill('SIGKILL');
  }
});

describe('SectorRoom multiplayer', () => {
  it('syncs two explorers, starts a run and validates movement', async () => {
    const clientA = new Client(URL);
    const roomA = await clientA.create('sector09', { name: 'Ada', color: 0 });
    rooms.push(roomA);
    attach(roomA);

    const clientB = new Client(URL);
    const roomB = await clientB.joinById(roomA.roomId, { name: 'Bo', color: 1 });
    rooms.push(roomB);
    attach(roomB);

    expect(roomA.roomId).toMatch(/^[A-Za-z0-9_-]{6,}$/);

    const welcomeA = await waitFor('welcome', () => {
      const snap = snapshotOf(roomA);
      return snap ? snap : undefined;
    });

    expect(welcomeA.started).toBe(false);
    const both = await waitFor('two explorers', () => {
      const snap = snapshotOf(roomA);
      return snap?.players?.length === 2 ? snap : undefined;
    });
    expect(both.players.map((p) => p.name).sort()).toEqual(['Ada', 'Bo']);
    expect(both.players.find((p) => p.name === 'Ada')?.host).toBe(true);
    expect(both.mission.stage).toBe('collect');
    expect(both.doors.length).toBeGreaterThan(8);

    roomA.send('ready', true);
    roomB.send('ready', true);
    await waitFor('readiness', () => {
      const snap = snapshotOf(roomA);
      return Boolean(snap?.players?.length === 2 && snap.players.every((p) => p.ready));
    });

    roomA.send('start');
    await waitFor('started', () => snapshotOf(roomA)?.started);

    // Walking is validated by the server: the resulting position must advance.
    await moveTo(roomA, -1.65, 25.5);
    const moved = await waitFor('moved player', () => {
      const snap = snapshotOf(roomA);
      const me = snap?.players.find((p) => p.id === roomA.sessionId);
      return me && me.z < 27 ? me : undefined;
    });
    expect(moved.z).toBeLessThan(27);

    // A single teleport packet is clamped, never accepted verbatim.
    const before = moved.z;
    roomA.send('in', { p: [-1.65, 0, -45], y: 0, pt: 0, a: 'walk', m: 6.3, q: 99 });
    await sleep(300);
    const after = await waitFor('post-cheat snapshot', () => {
      const snap = snapshotOf(roomA);
      const me = snap?.players.find((p) => p.id === roomA.sessionId);
      return me && me.z !== before ? me : undefined;
    });
    expect(after.z).toBeGreaterThan(before - 4);

    // Malformed packets are ignored without dropping the connection.
    roomA.send('in', { p: [1, 2], y: 0 } as never);
    await sleep(200);
    expect(snapshotOf(roomA)?.players?.length).toBe(2);
  });
});
