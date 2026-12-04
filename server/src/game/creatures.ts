import {
  clamp,
  type CollisionWorld,
  type NavGrid,
  type Vec3,
} from '@lost-signal/shared';

export interface CreaturePlayer {
  id: string;
  x: number;
  z: number;
  yaw: number;
  downed: boolean;
  connected: boolean;
  sprinting: boolean;
  boosting: boolean;
}

export interface CreatureHooks {
  world: CollisionWorld;
  nav: NavGrid;
  players(): CreaturePlayer[];
  drain(playerId: string, amount: number): void;
  startle(playerId: string): void;
  stealCandidate(x: number, z: number, radius: number): { id: string; mass: number } | null;
  beginSteal(propId: string): boolean;
  carryTo(propId: string, x: number, y: number, z: number): void;
  dropSteal(propId: string, x: number, z: number): void;
  sound(name: string, x: number, y: number, z: number): void;
  patrolPoints: Vec3[];
}

type WatcherState = 'patrol' | 'investigate' | 'chase' | 'flee';

/** North of this line is the entrance safe room; the Watcher will not enter it. */
const SAFE_ENTRANCE_Z = 25.5;
type ScramblerState = 'wander' | 'follow' | 'steal' | 'carry' | 'startled';

interface Actor {
  x: number;
  z: number;
  yaw: number;
  path: Vec3[];
  pathIndex: number;
  repathAt: number;
  stuck: number;
}

function normalizeAngle(a: number): number {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
}

function yawTo(fromX: number, fromZ: number, toX: number, toZ: number): number {
  return Math.atan2(toX - fromX, -(toZ - fromZ));
}

export class CreatureSystem {
  watcher: Actor & {
    state: WatcherState;
    alert: number;
    targetId: string | null;
    targetX: number;
    targetZ: number;
    lastSeenAt: number;
    fleeUntil: number;
    pauseUntil: number;
    drainCooldown: number;
    patrolIndex: number;
  };

  scrambler: Actor & {
    state: ScramblerState;
    carrying: string | null;
    carryUntil: number;
    nextDecisionAt: number;
    followId: string | null;
    startleCooldown: Map<string, number>;
    pauseUntil: number;
  };

  private hooks: CreatureHooks;
  private nextSoundAt = 0;

  constructor(hooks: CreatureHooks) {
    this.hooks = hooks;
    const wp = hooks.patrolPoints;
    this.watcher = {
      x: wp[0]?.x ?? -12,
      z: wp[0]?.z ?? 18,
      yaw: 0,
      path: [],
      pathIndex: 0,
      repathAt: 0,
      stuck: 0,
      state: 'patrol',
      alert: 0,
      targetId: null,
      targetX: 0,
      targetZ: 0,
      lastSeenAt: 0,
      fleeUntil: 0,
      pauseUntil: 0,
      drainCooldown: 0,
      patrolIndex: 1,
    };
    this.scrambler = {
      x: 0,
      z: 28,
      yaw: 0,
      path: [],
      pathIndex: 0,
      repathAt: 0,
      stuck: 0,
      state: 'wander',
      carrying: null,
      carryUntil: 0,
      nextDecisionAt: 0,
      followId: null,
      startleCooldown: new Map(),
      pauseUntil: 0,
    };
  }

  reset(): void {
    const wp = this.hooks.patrolPoints;
    this.watcher.x = wp[0]?.x ?? -12;
    this.watcher.z = wp[0]?.z ?? 18;
    this.watcher.state = 'patrol';
    this.watcher.alert = 0;
    this.watcher.targetId = null;
    this.watcher.path = [];
    this.watcher.patrolIndex = 1;
    this.scrambler.x = 0;
    this.scrambler.z = 28;
    this.scrambler.state = 'wander';
    this.scrambler.carrying = null;
    this.scrambler.path = [];
    this.scrambler.startleCooldown.clear();
  }

  update(dt: number, now: number): void {
    this.updateWatcher(dt, now);
    this.updateScrambler(dt, now);
  }

  /* ---------------------------------------------------------------- */
  /* Watcher                                                           */
  /* ---------------------------------------------------------------- */

  private updateWatcher(dt: number, now: number): void {
    const w = this.watcher;
    const players = this.hooks.players().filter((p) => p.connected && !p.downed && p.z <= SAFE_ENTRANCE_Z);
    w.drainCooldown = Math.max(0, w.drainCooldown - dt);

    let bestTarget: CreaturePlayer | null = null;
    let bestScore = 0;
    let heard: { x: number; z: number } | null = null;

    for (const p of players) {
      const dx = p.x - w.x;
      const dz = p.z - w.z;
      const dist = Math.hypot(dx, dz);
      if (dist > 20) continue;
      const los = this.hooks.world.lineOfSight(w.x, w.z, p.x, p.z);
      const diff = Math.abs(normalizeAngle(yawTo(w.x, w.z, p.x, p.z) - w.yaw));
      const inCone = diff < 1.15;
      const noiseRange = p.sprinting ? 15 : 9;
      if (dist < noiseRange && los) heard = { x: p.x, z: p.z };
      if (!los) continue;
      if (dist > 16) continue;
      if (!inCone && dist > 4.5) continue;
      let score = (1 - dist / 18) * (inCone ? 1 : 0.45);
      if (p.boosting) score *= 0.55;
      if (score > bestScore) {
        bestScore = score;
        bestTarget = p;
      }
    }

    if (bestTarget) {
      const dist = Math.hypot(bestTarget.x - w.x, bestTarget.z - w.z);
      const gain = dist < 5 ? 1.55 : dist < 10 ? 0.95 : 0.55;
      w.alert = clamp(w.alert + dt * gain, 0, 1);
      w.targetId = bestTarget.id;
      w.targetX = bestTarget.x;
      w.targetZ = bestTarget.z;
      w.lastSeenAt = now;
      if (w.alert >= 0.999 && w.state !== 'chase' && w.state !== 'flee') {
        w.state = 'chase';
        this.hooks.sound('watcher_alert', w.x, 2, w.z);
      }
    } else {
      w.alert = clamp(w.alert - dt * 0.22, 0, 1);
      if (w.state === 'chase' && now - w.lastSeenAt > 4200) {
        w.state = 'investigate';
        w.path = [];
      }
    }

    // Flashlight boost repels the Watcher.
    if (players.some((p) => p.boosting && Math.hypot(p.x - w.x, p.z - w.z) < 10)) {
      if (w.state !== 'flee') {
        w.state = 'flee';
        w.fleeUntil = now + 4200;
        w.alert = 0;
        this.hooks.sound('watcher_flee', w.x, 2, w.z);
      }
    }

    if (w.state === 'flee' && now > w.fleeUntil) {
      w.state = 'patrol';
      w.path = [];
    }

    // Contact drains the explorer's suit.
    if (w.drainCooldown <= 0) {
      for (const p of players) {
        if (p.z > SAFE_ENTRANCE_Z) continue;
        if (Math.hypot(p.x - w.x, p.z - w.z) < 2.45) {
          this.hooks.drain(p.id, 24);
          w.drainCooldown = 0.7;
          this.hooks.sound('watcher_hit', w.x, 1.6, w.z);
          break;
        }
      }
    }

    const speed = w.state === 'chase' ? 4.35 : w.state === 'flee' ? 5.3 : w.state === 'investigate' ? 3.1 : 2.1;

    if (w.state === 'patrol' && now > w.pauseUntil) {
      const target = this.hooks.patrolPoints[w.patrolIndex % this.hooks.patrolPoints.length];
      if (target) {
        if (Math.hypot(target.x - w.x, target.z - w.z) < 1.4) {
          w.patrolIndex = (w.patrolIndex + 1) % this.hooks.patrolPoints.length;
          w.pauseUntil = now + 1200 + Math.random() * 2600;
        } else {
          this.moveToward(w, target.x, target.z, speed, dt, now);
        }
      }
    } else if (w.state === 'chase') {
      const tx = bestTarget ? bestTarget.x : w.targetX;
      const tz = bestTarget ? bestTarget.z : w.targetZ;
      this.moveToward(w, tx, tz, speed, dt, now);
    } else if (w.state === 'investigate') {
      if (heard) {
        w.targetX = heard.x;
        w.targetZ = heard.z;
      }
      const reached = Math.hypot(w.targetX - w.x, w.targetZ - w.z) < 1.6;
      if (reached || now - w.lastSeenAt > 11000) {
        w.state = 'patrol';
        w.path = [];
        w.pauseUntil = now + 900;
      } else {
        this.moveToward(w, w.targetX, w.targetZ, speed, dt, now);
      }
    } else if (w.state === 'flee') {
      const p = players[0];
      const awayX = p ? w.x - p.x : w.x;
      const awayZ = p ? w.z - p.z : w.z + 1;
      const len = Math.hypot(awayX, awayZ) || 1;
      this.moveToward(w, w.x + (awayX / len) * 8, w.z + (awayZ / len) * 8, speed, dt, now);
    }

    if (now > this.nextSoundAt) {
      this.nextSoundAt = now + 4000 + Math.random() * 5000;
      if (w.state === 'patrol') this.hooks.sound('watcher_idle', w.x, 2.2, w.z);
    }
  }

  /* ---------------------------------------------------------------- */
  /* Scrambler                                                         */
  /* ---------------------------------------------------------------- */

  private updateScrambler(dt: number, now: number): void {
    const s = this.scrambler;
    const players = this.hooks.players().filter((p) => p.connected && !p.downed && p.z <= SAFE_ENTRANCE_Z);
    const nearest = players
      .map((p) => ({ p, d: Math.hypot(p.x - s.x, p.z - s.z) }))
      .sort((a, b) => a.d - b.d)[0];

    // Startle a player it bumps into.
    if (nearest && nearest.d < 1.8) {
      const last = s.startleCooldown.get(nearest.p.id) ?? 0;
      if (now - last > 9000) {
        s.startleCooldown.set(nearest.p.id, now);
        this.hooks.startle(nearest.p.id);
        this.hooks.sound('scrambler_giggle', s.x, 1, s.z);
      }
    }

    if (s.state === 'carry') {
      if (s.carrying) {
        this.hooks.carryTo(s.carrying, s.x, 1.55, s.z);
        if (now > s.carryUntil) {
          this.hooks.dropSteal(s.carrying, s.x + Math.sin(s.yaw) * 0.9, s.z - Math.cos(s.yaw) * 0.9);
          s.carrying = null;
          s.state = 'wander';
          s.path = [];
          s.nextDecisionAt = now + 1800;
        }
      } else {
        s.state = 'wander';
      }
    }

    if (now > s.nextDecisionAt && s.state !== 'carry' && s.state !== 'startled') {
      s.nextDecisionAt = now + 4000 + Math.random() * 5000;
      const roll = Math.random();
      if (roll < 0.34) {
        const candidate = this.hooks.stealCandidate(s.x, s.z, 13);
        if (candidate && this.hooks.beginSteal(candidate.id)) {
          s.carrying = candidate.id;
          s.state = 'carry';
          s.carryUntil = now + 4500 + Math.random() * 3000;
          s.path = [];
          this.hooks.sound('scrambler_steal', s.x, 1, s.z);
        } else {
          s.state = 'wander';
          s.path = [];
        }
      } else if (roll < 0.62 && nearest) {
        s.state = 'follow';
        s.followId = nearest.p.id;
        s.path = [];
      } else {
        s.state = 'wander';
        s.path = [];
      }
    }

    if (s.state === 'follow') {
      const target = players.find((p) => p.id === s.followId) ?? nearest?.p;
      if (!target) {
        s.state = 'wander';
      } else if (Math.hypot(target.x - s.x, target.z - s.z) < 2.8) {
        // Stare awkwardly, then wander off again.
        s.yaw = yawTo(s.x, s.z, target.x, target.z);
        if (now > s.pauseUntil) {
          s.pauseUntil = now + 1600;
          s.state = 'wander';
          s.path = [];
        }
      } else {
        this.moveToward(s, target.x, target.z, 3.4, dt, now);
      }
    } else if (s.state === 'wander') {
      if (s.path.length === 0 && now > s.repathAt) {
        const points = this.hooks.patrolPoints;
        const goal = points[Math.floor(Math.random() * points.length)] as Vec3;
        s.path = this.hooks.nav.findPath({ x: s.x, y: 0, z: s.z }, goal) ;
        s.pathIndex = 0;
        s.repathAt = now + 2600;
      }
      const next = s.path[s.pathIndex];
      if (next) {
        if (Math.hypot(next.x - s.x, next.z - s.z) < 0.9) {
          s.pathIndex++;
          if (s.pathIndex >= s.path.length) {
            s.path = [];
            s.nextDecisionAt = now + 600 + Math.random() * 2200;
          }
        } else {
          this.moveToward(s, next.x, next.z, 2.35, dt, now);
        }
      } else if (now > s.repathAt) {
        s.repathAt = now + 2800;
      }
    } else if (s.state === 'startled') {
      if (now > s.pauseUntil) s.state = 'wander';
    }
  }

  /* ---------------------------------------------------------------- */

  private moveToward(
    actor: Actor,
    targetX: number,
    targetZ: number,
    speed: number,
    dt: number,
    now: number,
  ): void {
    const dist = Math.hypot(targetX - actor.x, targetZ - actor.z);
    if (dist < 0.05) return;

    let dirX = targetX - actor.x;
    let dirZ = targetZ - actor.z;

    // Repath around corners at most a few times per second.
    if (now > actor.repathAt) {
      actor.repathAt = now + 700;
      if (!this.hooks.world.lineOfSight(actor.x, actor.z, targetX, targetZ)) {
        actor.path = this.hooks.nav.findPath({ x: actor.x, y: 0, z: actor.z }, { x: targetX, y: 0, z: targetZ });
        actor.pathIndex = 0;
      } else {
        actor.path = [];
      }
    }

    const wp = actor.path[actor.pathIndex];
    if (wp) {
      if (Math.hypot(wp.x - actor.x, wp.z - actor.z) < 0.7) {
        actor.pathIndex++;
      } else {
        dirX = wp.x - actor.x;
        dirZ = wp.z - actor.z;
      }
    }

    const len = Math.hypot(dirX, dirZ) || 1;
    const step = speed * dt;
    const nx = actor.x + (dirX / len) * step;
    const nz = actor.z + (dirZ / len) * step;
    const resolved = this.hooks.world.resolve(nx, nz, 0.5);
    const moved = Math.hypot(resolved.x - actor.x, resolved.z - actor.z);
    if (moved < step * 0.25) {
      actor.stuck += dt;
      if (actor.stuck > 0.7) {
        actor.path = [];
        actor.stuck = 0;
        actor.repathAt = 0;
      }
    } else {
      actor.stuck = 0;
    }
    actor.x = resolved.x;
    actor.z = resolved.z;
    actor.yaw = yawTo(actor.x, actor.z, targetX, targetZ);
  }
}
