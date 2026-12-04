import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import type { NetCreature } from '@lost-signal/shared';
import type { MaterialLibrary } from './materials';

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * Math.min(1, t);
}

/** Tall, spindly signal-feeder that stalks the facility. */
export class WatcherVisual {
  readonly root: TransformNode;
  private body: Mesh;
  private head: TransformNode;
  private eyeL: Mesh;
  private eyeR: Mesh;
  private eyeMaterial: ReturnType<MaterialLibrary['emissive']>;
  private armL: TransformNode;
  private armR: TransformNode;
  private phase = Math.random() * 10;
  private x = 0;
  private z = 0;
  private yaw = 0;
  private alert = 0;
  private state = 'patrol';

  constructor(scene: Scene, lib: MaterialLibrary) {
    this.root = new TransformNode('watcher', scene);
    const skin = lib.solid('watcherSkin', '#131d22', { specular: 0.22 });
    const limb = lib.solid('watcherLimb', '#0c1418', { specular: 0.16 });
    const bone = lib.solid('watcherBone', '#2b3d42', { specular: 0.3 });
    this.eyeMaterial = lib.emissive('watcherEyes', '#3ed3d8', 1.6);

    const torso = MeshBuilder.CreateBox('watchTorso', { width: 0.5, height: 1.25, depth: 0.34 }, scene);
    torso.position.y = 1.7;
    torso.material = skin;
    torso.parent = this.root;
    torso.isPickable = false;
    this.body = torso;

    const ribs = MeshBuilder.CreateBox('watchRibs', { width: 0.64, height: 0.16, depth: 0.42 }, scene);
    ribs.position.y = 1.94;
    ribs.material = bone;
    ribs.parent = torso;
    ribs.isPickable = false;
    const ribs2 = MeshBuilder.CreateBox('watchRibs2', { width: 0.58, height: 0.12, depth: 0.4 }, scene);
    ribs2.position.y = 1.55;
    ribs2.material = bone;
    ribs2.parent = torso;
    ribs2.isPickable = false;

    this.head = new TransformNode('watchHead', scene);
    this.head.parent = torso;
    this.head.position.y = 0.78;
    const skull = MeshBuilder.CreateBox('watchSkull', { width: 0.34, height: 0.42, depth: 0.38 }, scene);
    skull.material = skin;
    skull.parent = this.head;
    skull.isPickable = false;
    const crest = MeshBuilder.CreateBox('watchCrest', { width: 0.08, height: 0.28, depth: 0.3 }, scene);
    crest.position.y = 0.32;
    crest.material = bone;
    crest.parent = this.head;
    crest.isPickable = false;

    this.eyeL = MeshBuilder.CreateSphere('watchEyeL', { diameter: 0.12, segments: 6 }, scene);
    this.eyeL.position.set(-0.1, 0.04, -0.19);
    this.eyeL.material = this.eyeMaterial;
    this.eyeL.parent = this.head;
    this.eyeL.isPickable = false;
    this.eyeR = MeshBuilder.CreateSphere('watchEyeR', { diameter: 0.12, segments: 6 }, scene);
    this.eyeR.position.set(0.1, 0.04, -0.19);
    this.eyeR.material = this.eyeMaterial;
    this.eyeR.parent = this.head;
    this.eyeR.isPickable = false;

    this.armL = new TransformNode('watchArmL', scene);
    this.armL.parent = torso;
    this.armL.position.set(-0.34, 0.5, 0);
    this.armL.rotation.z = 0.12;
    const armL = MeshBuilder.CreateBox('watchArmLMesh', { width: 0.11, height: 1.4, depth: 0.11 }, scene);
    armL.position.y = -0.7;
    armL.material = limb;
    armL.parent = this.armL;
    armL.isPickable = false;
    const clawL = MeshBuilder.CreateBox('watchClawL', { width: 0.2, height: 0.28, depth: 0.08 }, scene);
    clawL.position.y = -1.44;
    clawL.material = bone;
    clawL.parent = this.armL;
    clawL.isPickable = false;

    this.armR = new TransformNode('watchArmR', scene);
    this.armR.parent = torso;
    this.armR.position.set(0.34, 0.5, 0);
    this.armR.rotation.z = -0.12;
    const armR = MeshBuilder.CreateBox('watchArmRMesh', { width: 0.11, height: 1.4, depth: 0.11 }, scene);
    armR.position.y = -0.7;
    armR.material = limb;
    armR.parent = this.armR;
    armR.isPickable = false;
    const clawR = MeshBuilder.CreateBox('watchClawR', { width: 0.2, height: 0.28, depth: 0.08 }, scene);
    clawR.position.y = -1.44;
    clawR.material = bone;
    clawR.parent = this.armR;
    clawR.isPickable = false;

    for (const side of [-1, 1]) {
      const leg = MeshBuilder.CreateBox(`watchLeg_${side}`, { width: 0.13, height: 1.1, depth: 0.14 }, scene);
      leg.position.set(side * 0.16, 0.55, 0);
      leg.material = limb;
      leg.parent = this.root;
      leg.isPickable = false;
    }
    for (const side of [-1, 1]) {
      const tendril = MeshBuilder.CreateBox(`watchTendril_${side}`, { width: 0.05, height: 0.7, depth: 0.05 }, scene);
      tendril.position.set(side * 0.18, 2.2, 0.22);
      tendril.rotation.z = side * 0.3;
      tendril.material = bone;
      tendril.parent = this.root;
      tendril.isPickable = false;
    }

    this.root.getChildMeshes().forEach((mesh) => {
      mesh.isPickable = false;
    });
  }

  apply(creature: NetCreature, dt: number): void {
    this.x = lerp(this.x, creature.x, dt * 8);
    this.z = lerp(this.z, creature.z, dt * 8);
    this.yaw = creepAngle(this.yaw, creature.yaw, dt * 6);
    this.alert = lerp(this.alert, creature.alert, dt * 4);
    this.state = creature.state;
    this.root.position.set(this.x, creature.state === 'chase' ? 0.05 : 0, this.z);
    this.root.rotation.y = this.yaw;
    const eyes = this.alert > 0.65 ? '#ff5a4f' : '#3ed3d8';
    this.eyeMaterial.emissiveColor = Color3.FromHexString(eyes).scale(1.1 + this.alert * 1.2);
    this.head.rotation.y = Math.sin(performance.now() / 900) * 0.18;
    this.body.scaling.y = 1 + Math.sin(performance.now() / 1400) * 0.015;
  }

  update(dt: number): void {
    this.phase += dt * (this.state === 'chase' ? 7 : 2.2);
    const swing = Math.sin(this.phase) * (this.state === 'chase' ? 0.55 : 0.18);
    this.armL.rotation.x = swing;
    this.armR.rotation.x = -swing;
    this.root.position.y += Math.sin(this.phase * 0.7) * 0.004;
  }
}

/** Small, curious scavenger with a single eye and far too many legs. */
export class ScramblerVisual {
  readonly root: TransformNode;
  private body: TransformNode;
  private eyeMaterial: ReturnType<MaterialLibrary['emissive']>;
  private antennaTip: Mesh;
  private legs: TransformNode[] = [];
  private x = 0;
  private z = 0;
  private yaw = 0;
  private phase = 0;
  private startleAmount = 0;

  constructor(scene: Scene, lib: MaterialLibrary) {
    this.root = new TransformNode('scrambler', scene);
    const shell = lib.solid('scramShell', '#c97a3c', { specular: 0.28 });
    const dark = lib.solid('scramDark', '#2a343a', { specular: 0.14 });
    this.eyeMaterial = lib.emissive('scramEye', '#7fe0d4', 1.4);

    this.body = new TransformNode('scramBody', scene);
    this.body.parent = this.root;
    this.body.position.y = 0.52;
    const shellMesh = MeshBuilder.CreateSphere('scramShellMesh', { diameter: 0.62, segments: 8 }, scene);
    shellMesh.scaling.set(1.05, 0.86, 1.12);
    shellMesh.material = shell;
    shellMesh.parent = this.body;
    shellMesh.isPickable = false;

    const back = MeshBuilder.CreateBox('scramBack', { width: 0.42, height: 0.18, depth: 0.3 }, scene);
    back.position.set(0, 0.22, 0.16);
    back.material = dark;
    back.parent = this.body;
    back.isPickable = false;

    const eye = MeshBuilder.CreateSphere('scramEyeMesh', { diameter: 0.26, segments: 8 }, scene);
    eye.position.set(0, 0.06, -0.26);
    eye.material = this.eyeMaterial;
    eye.parent = this.body;
    eye.isPickable = false;
    const pupil = MeshBuilder.CreateSphere('scramPupil', { diameter: 0.11, segments: 6 }, scene);
    pupil.position.set(0, 0.06, -0.37);
    pupil.material = lib.solid('scramPupilMat', '#0a1216');
    pupil.parent = this.body;
    pupil.isPickable = false;

    const mouth = MeshBuilder.CreateBox('scramMouth', { width: 0.18, height: 0.03, depth: 0.02 }, scene);
    mouth.position.set(0, -0.14, -0.3);
    mouth.material = lib.emissive('scramMouthMat', '#ff9a3c', 1.2);
    mouth.parent = this.body;
    mouth.isPickable = false;

    for (let i = 0; i < 6; i++) {
      const pivot = new TransformNode(`scramLegPivot_${i}`, scene);
      const side = i % 2 === 0 ? -1 : 1;
      const row = Math.floor(i / 2);
      pivot.parent = this.root;
      pivot.position.set(side * 0.26, 0.4, -0.18 + row * 0.18);
      const leg = MeshBuilder.CreateBox(`scramLeg_${i}`, { width: 0.4, height: 0.06, depth: 0.06 }, scene);
      leg.position.set(side * 0.18, -0.06, 0);
      leg.rotation.z = side * 0.5;
      leg.material = dark;
      leg.parent = pivot;
      leg.isPickable = false;
      this.legs.push(pivot);
    }

    for (const side of [-1, 1]) {
      const antenna = MeshBuilder.CreateCylinder(`scramAntenna_${side}`, { height: 0.34, diameter: 0.03, tessellation: 5 }, scene);
      antenna.position.set(side * 0.12, 0.42, 0.08);
      antenna.rotation.z = side * 0.35;
      antenna.material = dark;
      antenna.parent = this.body;
      antenna.isPickable = false;
    }
    this.antennaTip = MeshBuilder.CreateSphere('scramAntennaTip', { diameter: 0.09, segments: 6 }, scene);
    this.antennaTip.position.set(0.2, 0.42, 0.08);
    this.antennaTip.material = this.eyeMaterial;
    this.antennaTip.parent = this.body;
    this.antennaTip.isPickable = false;

    this.root.getChildMeshes().forEach((mesh) => {
      mesh.isPickable = false;
    });
  }

  apply(creature: NetCreature, dt: number): void {
    this.x = lerp(this.x, creature.x, dt * 9);
    this.z = lerp(this.z, creature.z, dt * 9);
    this.yaw = creepAngle(this.yaw, creature.yaw, dt * 8);
    this.startleAmount = lerp(this.startleAmount, creature.state === 'flee' ? 1 : 0, dt * 5);
    this.root.position.set(this.x, 0, this.z);
    this.root.rotation.y = this.yaw;
    this.eyeMaterial.emissiveColor = Color3.FromHexString(creature.state === 'carry' ? '#ff9a3c' : '#7fe0d4');
  }

  update(dt: number): void {
    this.phase += dt * 9;
    const bounce = Math.abs(Math.sin(this.phase)) * 0.06;
    this.body.position.y = 0.52 + bounce + this.startleAmount * 0.12;
    this.body.rotation.z = Math.sin(this.phase * 0.5) * 0.12;
    this.legs.forEach((leg, i) => {
      leg.rotation.x = Math.sin(this.phase + i * 1.1) * 0.7;
    });
    this.antennaTip.position.x = 0.2 + Math.sin(this.phase * 0.7) * 0.04;
  }
}

function creepAngle(current: number, target: number, amount: number): number {
  let diff = target - current;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  return current + diff * Math.min(1, amount);
}

/** Small glowing objective marker that bobs above key items. */
export function createMarker(scene: Scene, lib: MaterialLibrary, color: string): Mesh {
  const mesh = MeshBuilder.CreatePolyhedron(`marker_${Math.random().toString(36).slice(2)}`, { type: 1, size: 0.18 }, scene);
  mesh.material = lib.emissive(`markerMat_${color.replace('#', '')}`, color, 1.6);
  mesh.isPickable = false;
  mesh.renderingGroupId = 1;
  return mesh;
}

export function markerPosition(base: Vector3, time: number): Vector3 {
  return new Vector3(base.x, base.y + Math.sin(time * 2.2) * 0.12, base.z);
}
