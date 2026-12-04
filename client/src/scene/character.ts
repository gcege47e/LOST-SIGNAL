import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import type { Camera } from '@babylonjs/core/Cameras/camera';
import type { Scene } from '@babylonjs/core/scene';
import type { PlayerAnim } from '@lost-signal/shared';
import type { MaterialLibrary } from './materials';

function lerp(current: number, target: number, amount: number): number {
  return current + (target - current) * Math.min(1, amount);
}

export interface ExplorerPose {
  speed: number;
  anim: PlayerAnim;
  carry: boolean;
  downed: boolean;
}

export class ExplorerModel {
  readonly root: TransformNode;
  private hips: TransformNode;
  private legL: TransformNode;
  private legR: TransformNode;
  private armL: TransformNode;
  private armR: TransformNode;
  private head: TransformNode;
  private visorMaterial: ReturnType<MaterialLibrary['emissive']>;
  private phase = 0;
  private downAmount = 0;
  private carryAmount = 0;
  private lastYaw = 0;

  constructor(scene: Scene, lib: MaterialLibrary, colorIndex: number, colorHex: string) {
    this.root = new TransformNode(`explorer_${colorIndex}`, scene);
    const suit = lib.solid(`suit_${colorIndex}`, colorHex, { specular: 0.18 });
    const suitDark = lib.solid(`suitDark_${colorIndex}`, '#1d2a33', { specular: 0.12 });
    const accent = lib.solid(`suitAccent_${colorIndex}`, '#ff9a3c', { specular: 0.1 });
    const metal = lib.solid('explorerMetal', '#5d6e78', { specular: 0.3 });
    this.visorMaterial = lib.emissive(`visor_${colorIndex}`, '#9ff6ff', 0.9);

    this.hips = new TransformNode(`hips_${colorIndex}`, scene);
    this.hips.parent = this.root;
    this.hips.position.y = 0.92;

    const body = MeshBuilder.CreateBox(`body_${colorIndex}`, { width: 0.58, height: 0.62, depth: 0.34 }, scene);
    body.position.y = 0.32;
    body.material = suit;
    body.parent = this.hips;
    body.isPickable = false;

    const belt = MeshBuilder.CreateBox(`belt_${colorIndex}`, { width: 0.62, height: 0.12, depth: 0.38 }, scene);
    belt.position.y = 0.02;
    belt.material = accent;
    belt.parent = this.hips;
    belt.isPickable = false;

    const chest = MeshBuilder.CreateBox(`chest_${colorIndex}`, { width: 0.4, height: 0.22, depth: 0.06 }, scene);
    chest.position.set(0, 0.4, -0.18);
    chest.material = suitDark;
    chest.parent = this.hips;
    chest.isPickable = false;

    const backpack = MeshBuilder.CreateBox(`pack_${colorIndex}`, { width: 0.4, height: 0.46, depth: 0.22 }, scene);
    backpack.position.set(0, 0.32, 0.24);
    backpack.material = suitDark;
    backpack.parent = this.hips;
    backpack.isPickable = false;

    for (const side of [-1, 1]) {
      const tank = MeshBuilder.CreateCylinder(
        `packTank_${colorIndex}_${side}`,
        { height: 0.34, diameter: 0.12, tessellation: 8 },
        scene,
      );
      tank.position.set(side * 0.11, 0.36, 0.36);
      tank.material = metal;
      tank.parent = this.hips;
      tank.isPickable = false;
    }

    this.head = new TransformNode(`head_${colorIndex}`, scene);
    this.head.parent = this.hips;
    this.head.position.y = 0.78;
    const helmet = MeshBuilder.CreateSphere(`helmet_${colorIndex}`, { diameter: 0.56, segments: 8 }, scene);
    helmet.scaling.set(1, 0.95, 1.05);
    helmet.material = lib.solid(`helmet_${colorIndex}`, this.mix(colorHex, '#ffffff', 0.14), { specular: 0.32 });
    helmet.parent = this.head;
    helmet.isPickable = false;
    const face = MeshBuilder.CreateBox(`face_${colorIndex}`, { width: 0.3, height: 0.24, depth: 0.06 }, scene);
    face.position.set(0, 0.02, -0.24);
    face.material = this.visorMaterial;
    face.parent = this.head;
    face.isPickable = false;
    const mouth = MeshBuilder.CreateBox(`mouth_${colorIndex}`, { width: 0.1, height: 0.03, depth: 0.02 }, scene);
    mouth.position.set(0, -0.08, -0.27);
    mouth.material = suitDark;
    mouth.parent = this.head;
    mouth.isPickable = false;
    const antenna = MeshBuilder.CreateCylinder(
      `antenna_${colorIndex}`,
      { height: 0.2, diameter: 0.025, tessellation: 6 },
      scene,
    );
    antenna.position.set(0.2, 0.26, 0.05);
    antenna.material = metal;
    antenna.parent = this.head;
    antenna.isPickable = false;

    this.legL = this.makeLimb(scene, `legL_${colorIndex}`, this.hips, new Vector3(-0.16, 0, 0), 0.76, suit, accent);
    this.legR = this.makeLimb(scene, `legR_${colorIndex}`, this.hips, new Vector3(0.16, 0, 0), 0.76, suit, accent);

    this.armL = this.makeArm(scene, `armL_${colorIndex}`, this.hips, new Vector3(-0.36, 0.56, 0), suit, suitDark, metal, lib, false);
    this.armR = this.makeArm(scene, `armR_${colorIndex}`, this.hips, new Vector3(0.36, 0.56, 0), suit, suitDark, metal, lib, true);

    this.root.getChildMeshes().forEach((mesh) => {
      mesh.isPickable = false;
      mesh.receiveShadows = true;
    });
  }

  private mix(a: string, b: string, t: number): string {
    const ca = Color3.FromHexString(a);
    const cb = Color3.FromHexString(b);
    return ca.add(cb.subtract(ca).scale(t)).toHexString();
  }

  private makeLimb(
    scene: Scene,
    name: string,
    parent: TransformNode,
    position: Vector3,
    length: number,
    material: unknown,
    accent: unknown,
  ): TransformNode {
    const pivot = new TransformNode(name, scene);
    pivot.parent = parent;
    pivot.position.copyFrom(position);
    const mesh = MeshBuilder.CreateBox(`${name}Mesh`, { width: 0.18, height: length, depth: 0.2 }, scene);
    mesh.position.y = -length / 2;
    mesh.material = material as Mesh['material'];
    mesh.parent = pivot;
    mesh.isPickable = false;
    const boot = MeshBuilder.CreateBox(`${name}Boot`, { width: 0.2, height: 0.14, depth: 0.26 }, scene);
    boot.position.y = -length + 0.02;
    boot.material = accent as Mesh['material'];
    boot.parent = pivot;
    boot.isPickable = false;
    return pivot;
  }

  private makeArm(
    scene: Scene,
    name: string,
    parent: TransformNode,
    position: Vector3,
    suit: unknown,
    dark: unknown,
    metal: unknown,
    lib: MaterialLibrary,
    torch: boolean,
  ): TransformNode {
    const pivot = new TransformNode(name, scene);
    pivot.parent = parent;
    pivot.position.copyFrom(position);
    const arm = MeshBuilder.CreateBox(`${name}Mesh`, { width: 0.15, height: 0.56, depth: 0.16 }, scene);
    arm.position.y = -0.28;
    arm.material = suit as Mesh['material'];
    arm.parent = pivot;
    arm.isPickable = false;
    const glove = MeshBuilder.CreateBox(`${name}Glove`, { width: 0.17, height: 0.16, depth: 0.19 }, scene);
    glove.position.y = -0.6;
    glove.material = dark as Mesh['material'];
    glove.parent = pivot;
    glove.isPickable = false;
    if (torch) {
      const body = MeshBuilder.CreateCylinder(`${name}Torch`, { height: 0.24, diameter: 0.09, tessellation: 8 }, scene);
      body.rotation.x = Math.PI / 2;
      body.position.set(0, -0.62, -0.16);
      body.material = metal as Mesh['material'];
      body.parent = pivot;
      body.isPickable = false;
      const lens = MeshBuilder.CreateCylinder(`${name}Lens`, { height: 0.04, diameter: 0.1, tessellation: 8 }, scene);
      lens.rotation.x = Math.PI / 2;
      lens.position.set(0, -0.62, -0.29);
      lens.material = lib.emissive(`${name}LensMat`, '#ffe9b8', 1.4);
      lens.parent = pivot;
      lens.isPickable = false;
    }
    return pivot;
  }

  setPosition(x: number, y: number, z: number): void {
    this.root.position.set(x, y, z);
  }

  setYaw(yaw: number): void {
    const diff = Math.atan2(Math.sin(yaw - this.lastYaw), Math.cos(yaw - this.lastYaw));
    this.root.rotation.y += diff * 0.35;
    this.lastYaw = this.root.rotation.y;
  }

  update(dt: number, pose: ExplorerPose): void {
    const walking = pose.speed > 0.4;
    const run = pose.speed > 4.6;
    if (walking) this.phase += dt * (run ? 11 : 7.2);
    const swing = Math.sin(this.phase) * Math.min(1, pose.speed / 3.4) * (run ? 0.95 : 0.7);
    const idle = Math.sin(this.phase * 0.5) * 0.03;

    let legTargetL = swing;
    let legTargetR = -swing;
    let armTargetL = -swing * 0.8;
    let armTargetR = swing * 0.8;

    if (pose.anim === 'jump' || pose.anim === 'fall') {
      legTargetL = -0.55;
      legTargetR = 0.35;
      armTargetL = -1.1;
      armTargetR = -1.1;
    }
    if (pose.anim === 'startled') {
      armTargetL = -2.4;
      armTargetR = -2.4;
    }
    if (pose.anim === 'interact') {
      armTargetR = -1.25;
      armTargetL = -0.2;
    }
    if (pose.carry) {
      armTargetL = -1.35;
      armTargetR = -1.35;
    }
    this.carryAmount = lerp(this.carryAmount, pose.carry ? 1 : 0, dt * 7);

    this.legL.rotation.x = lerp(this.legL.rotation.x, legTargetL, dt * 14);
    this.legR.rotation.x = lerp(this.legR.rotation.x, legTargetR, dt * 14);
    this.armL.rotation.x = lerp(this.armL.rotation.x, armTargetL + this.carryAmount * 0.2, dt * 12);
    this.armR.rotation.x = lerp(this.armR.rotation.x, armTargetR, dt * 12);
    this.armL.rotation.z = lerp(this.armL.rotation.z, 0.08 + idle, dt * 8);
    this.armR.rotation.z = lerp(this.armR.rotation.z, -0.08 - idle, dt * 8);

    const targetDown = pose.downed ? 1 : 0;
    this.downAmount = lerp(this.downAmount, targetDown, dt * 6);
    this.root.rotation.z = -this.downAmount * Math.PI * 0.48;
    this.root.position.y = pose.downed ? 0.22 : 0;
    this.hips.position.y = 0.92 + idle * 0.2 + (walking ? Math.abs(Math.sin(this.phase * 2)) * 0.02 : 0);
    this.hips.rotation.z = Math.sin(this.phase) * (walking ? 0.035 : 0.012);
    this.head.rotation.y = Math.sin(this.phase * 0.23) * 0.12;
  }

  dispose(): void {
    this.root.dispose(false, true);
  }
}

export class FirstPersonView {
  readonly root: TransformNode;
  private armL: TransformNode;
  private armR: TransformNode;
  private lensMaterial: ReturnType<MaterialLibrary['emissive']>;
  private bobPhase = 0;
  private swayX = 0;
  private swayY = 0;
  private carryAmount = 0;

  constructor(scene: Scene, lib: MaterialLibrary, camera: Camera, colorHex: string) {
    this.root = new TransformNode('fp_root', scene);
    this.root.parent = camera;
    this.root.position.set(0, -0.05, 0.34);
    this.root.scaling.setAll(0.52);

    const suit = lib.solid('fpSuit', colorHex, { specular: 0.14 });
    const dark = lib.solid('fpGlove', '#202c34', { specular: 0.2 });
    const metal = lib.solid('fpMetal', '#65757d', { specular: 0.34 });
    this.lensMaterial = lib.emissive('fpLens', '#ffe9b8', 1.5);

    this.armL = new TransformNode('fpArmL', scene);
    this.armL.parent = this.root;
    this.armL.position.set(-0.27, -0.31, 0.3);
    this.armL.rotation.set(-0.34, 0.2, 0.14);
    const armL = MeshBuilder.CreateBox('fpArmLMesh', { width: 0.1, height: 0.1, depth: 0.38 }, scene);
    armL.position.z = 0.17;
    armL.material = suit;
    armL.parent = this.armL;
    armL.isPickable = false;
    const gloveL = MeshBuilder.CreateBox('fpGloveL', { width: 0.11, height: 0.11, depth: 0.17 }, scene);
    gloveL.position.z = 0.37;
    gloveL.material = dark;
    gloveL.parent = this.armL;
    gloveL.isPickable = false;

    this.armR = new TransformNode('fpArmR', scene);
    this.armR.parent = this.root;
    this.armR.position.set(0.28, -0.33, 0.28);
    this.armR.rotation.set(-0.26, -0.17, -0.1);
    const armR = MeshBuilder.CreateBox('fpArmRMesh', { width: 0.1, height: 0.1, depth: 0.36 }, scene);
    armR.position.z = 0.16;
    armR.material = suit;
    armR.parent = this.armR;
    armR.isPickable = false;
    const gloveR = MeshBuilder.CreateBox('fpGloveR', { width: 0.11, height: 0.11, depth: 0.17 }, scene);
    gloveR.position.z = 0.35;
    gloveR.material = dark;
    gloveR.parent = this.armR;
    gloveR.isPickable = false;

    const torch = new TransformNode('fpTorch', scene);
    torch.parent = this.armR;
    torch.position.set(0, 0.03, 0.46);
    const body = MeshBuilder.CreateCylinder('fpTorchBody', { height: 0.26, diameter: 0.1, tessellation: 10 }, scene);
    body.rotation.x = Math.PI / 2;
    body.material = metal;
    body.parent = torch;
    body.isPickable = false;
    const lens = MeshBuilder.CreateCylinder('fpTorchLens', { height: 0.03, diameter: 0.12, tessellation: 10 }, scene);
    lens.rotation.x = Math.PI / 2;
    lens.position.z = 0.14;
    lens.material = this.lensMaterial;
    lens.parent = torch;
    lens.isPickable = false;

    this.root.getChildMeshes().forEach((mesh) => {
      mesh.isPickable = false;
      mesh.renderingGroupId = 1;
    });
  }

  addSway(dx: number, dy: number): void {
    this.swayX = Math.max(-0.05, Math.min(0.05, this.swayX + dx));
    this.swayY = Math.max(-0.05, Math.min(0.05, this.swayY + dy));
  }

  update(dt: number, speed: number, carry: boolean, downed: boolean, boosting: boolean): void {
    this.bobPhase += dt * (speed > 4.6 ? 12 : 8) * Math.min(1, speed / 3);
    const bob = Math.sin(this.bobPhase) * Math.min(1, speed / 5) * 0.014;
    this.carryAmount += ((carry ? 1 : 0) - this.carryAmount) * Math.min(1, dt * 6);
    this.swayX *= 1 - Math.min(1, dt * 8);
    this.swayY *= 1 - Math.min(1, dt * 8);
    this.root.position.x = this.swayX + Math.cos(this.bobPhase * 0.5) * 0.004;
    this.root.position.y = -0.05 - bob + this.swayY;
    this.root.setEnabled(!downed);
    this.armL.position.z = 0.3 + this.carryAmount * 0.1;
    this.armR.position.z = 0.28 + this.carryAmount * 0.1;
    this.armL.rotation.x = -0.34 - this.carryAmount * 0.5;
    this.armR.rotation.x = -0.26 - this.carryAmount * 0.5;
    this.lensMaterial.emissiveColor = Color3.FromHexString(boosting ? '#ffffff' : '#ffe9b8').scale(boosting ? 2.4 : 1.5);
  }

  dispose(): void {
    this.root.dispose(false, true);
  }
}
