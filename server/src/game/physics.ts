import RAPIER from '@dimforge/rapier3d-compat';
import {
  PROP_META,
  type Facility,
  type NetProp,
  type PropDef,
  type PropKind,
} from '@lost-signal/shared';

export interface PhysProp {
  id: string;
  kind: PropKind;
  carry: boolean;
  heavy: boolean;
  mass: number;
  label?: string;
  holders: string[];
  removed: boolean;
  socket: number;
  body: RAPIER.RigidBody;
  x: number;
  y: number;
  z: number;
  qx: number;
  qy: number;
  qz: number;
  qw: number;
}

let rapierReady: Promise<void> | null = null;

export function initRapier(): Promise<void> {
  if (!rapierReady) rapierReady = RAPIER.init();
  return rapierReady;
}

/**
 * Authoritative rigid body simulation for every movable prop.
 * Clients never decide where a shared object ends up.
 */
export class PropPhysics {
  readonly world: RAPIER.World;
  readonly props = new Map<string, PhysProp>();

  constructor(facility: Facility) {
    this.world = new RAPIER.World({ x: 0, y: -19.6, z: 0 });
    this.world.timestep = 1 / 60;

    // Ground slab covering the whole facility.
    this.world.createCollider(
      RAPIER.ColliderDesc.cuboid(60, 0.5, 70)
        .setTranslation(0, -0.5, -5)
        .setFriction(0.9),
    );

    for (const wall of facility.walls) {
      this.world.createCollider(
        RAPIER.ColliderDesc.cuboid(wall.sx / 2, wall.sy / 2, wall.sz / 2)
          .setTranslation(wall.x, wall.y, wall.z)
          .setFriction(0.8),
      );
    }

    for (const def of facility.props) {
      if (!def.dynamic) continue;
      this.addProp(def);
    }
  }

  addProp(def: PropDef): PhysProp | null {
    if (this.props.has(def.id)) return null;
    const meta = PROP_META[def.kind];
    const size = { x: meta.size.x * def.scale, y: meta.size.y * def.scale, z: meta.size.z * def.scale };
    const bodyDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(def.x, def.y, def.z)
      .setLinearDamping(0.35)
      .setAngularDamping(0.6)
      .setCcdEnabled(true);
    bodyDesc.setRotation({
      x: 0,
      y: Math.sin(def.rotY / 2),
      z: 0,
      w: Math.cos(def.rotY / 2),
    });
    const body = this.world.createRigidBody(bodyDesc);

    let collider: RAPIER.ColliderDesc;
    if (meta.shape === 'cylinder') {
      collider = RAPIER.ColliderDesc.cylinder(size.y / 2, Math.max(size.x, size.z) / 2);
    } else {
      collider = RAPIER.ColliderDesc.cuboid(size.x / 2, size.y / 2, size.z / 2);
    }
    collider.setMass(Math.max(0.5, def.mass)).setFriction(0.75).setRestitution(0.18);
    this.world.createCollider(collider, body);

    const prop: PhysProp = {
      id: def.id,
      kind: def.kind,
      carry: def.carry,
      heavy: Boolean(def.heavy),
      mass: def.mass,
      label: def.label,
      holders: [],
      removed: false,
      socket: -1,
      body,
      x: def.x,
      y: def.y,
      z: def.z,
      qx: 0,
      qy: bodyDesc.rotation?.y ?? 0,
      qz: 0,
      qw: bodyDesc.rotation?.w ?? 1,
    };
    this.props.set(def.id, prop);
    return prop;
  }

  addCore(id: string, position: { x: number; y: number; z: number }): PhysProp | null {
    return this.addProp({
      id,
      kind: 'core',
      x: position.x,
      y: position.y,
      z: position.z,
      rotY: Math.random() * Math.PI,
      scale: 1,
      dynamic: true,
      carry: true,
      mass: PROP_META.core.mass,
      room: '',
      heavy: true,
      label: 'Generator core',
    });
  }

  get(id: string): PhysProp | undefined {
    return this.props.get(id);
  }

  remove(id: string): void {
    const prop = this.props.get(id);
    if (!prop) return;
    this.world.removeRigidBody(prop.body);
    prop.removed = true;
    prop.holders = [];
    this.props.delete(id);
  }

  hold(id: string): void {
    const prop = this.props.get(id);
    if (!prop) return;
    prop.body.setBodyType(RAPIER.RigidBodyType.KinematicPositionBased, true);
    prop.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    prop.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
  }

  release(id: string, impulse?: { x: number; y: number; z: number }): void {
    const prop = this.props.get(id);
    if (!prop) return;
    prop.body.setBodyType(RAPIER.RigidBodyType.Dynamic, true);
    prop.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    if (impulse) prop.body.applyImpulse({ x: impulse.x * prop.mass, y: impulse.y * prop.mass, z: impulse.z * prop.mass }, true);
  }

  setKinematic(id: string, x: number, y: number, z: number): void {
    const prop = this.props.get(id);
    if (!prop) return;
    prop.body.setNextKinematicTranslation({ x, y, z });
    prop.x = x;
    prop.y = y;
    prop.z = z;
  }

  step(dt: number): void {
    const substeps = Math.max(1, Math.min(4, Math.round(dt / (1 / 60))));
    this.world.timestep = dt / substeps;
    for (let i = 0; i < substeps; i++) this.world.step();
    for (const prop of this.props.values()) {
      const t = prop.body.translation();
      const r = prop.body.rotation();
      prop.x = t.x;
      prop.y = t.y;
      prop.z = t.z;
      prop.qx = r.x;
      prop.qy = r.y;
      prop.qz = r.z;
      prop.qw = r.w;
      // Recover props that glitched out of the facility.
      if (prop.y < -4 || Math.abs(prop.x) > 60 || Math.abs(prop.z) > 70) {
        prop.body.setTranslation({ x: 0, y: 1.2, z: 30 }, true);
        prop.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      }
    }
  }

  snapshot(): NetProp[] {
    const out: NetProp[] = [];
    for (const prop of this.props.values()) {
      out.push({
        id: prop.id,
        kind: prop.kind,
        x: round(prop.x),
        y: round(prop.y),
        z: round(prop.z),
        qx: round(prop.qx, 3),
        qy: round(prop.qy, 3),
        qz: round(prop.qz, 3),
        qw: round(prop.qw, 3),
        held: prop.holders.length > 0,
        holders: prop.holders.length,
        socket: prop.socket,
        removed: prop.removed,
        label: prop.label,
      });
    }
    return out;
  }
}

export function round(v: number, digits = 2): number {
  const m = 10 ** digits;
  return Math.round(v * m) / m;
}
