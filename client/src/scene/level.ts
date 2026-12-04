import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { Scene } from '@babylonjs/core/scene';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { DynamicTexture } from '@babylonjs/core/Materials/Textures/dynamicTexture';
import {
  FACILITY,
  PALETTE,
  WALL_THICKNESS,
  roomAt,
  type DoorDef,
  type Facility,
  type LightDef,
  type RoomDef,
} from '@lost-signal/shared';
import type { MaterialLibrary } from './materials';
import { createPropVisual } from './props';

export interface DoorVisual {
  def: DoorDef;
  slab: Mesh;
  lamp: Mesh;
  lampMaterial: StandardMaterial;
  frameMaterial: StandardMaterial;
  open: boolean;
  locked: boolean;
  progress: number;
}

export interface LevelHandles {
  doors: Map<string, DoorVisual>;
  lights: PointLight[];
  lightDefs: LightDef[];
  switchMeshes: Mesh[];
  switchMaterials: StandardMaterial[];
  socketRings: Mesh[];
  socketMaterials: StandardMaterial[];
  evacRing: Mesh;
  evacMaterial: StandardMaterial;
  terminalTexture: DynamicTexture;
  terminalMaterial: StandardMaterial;
  setDoor: (id: string, open: boolean, locked: boolean) => void;
  setSwitches: (states: boolean[]) => void;
  setSockets: (states: boolean[]) => void;
  setCode: (code: string | null) => void;
  update: (dt: number, time: number) => void;
}

function themeFor(roomId: string): RoomDef {
  return FACILITY.rooms.find((room) => room.id === roomId) ?? (FACILITY.rooms[0] as RoomDef);
}

function nearestRoom(x: number, z: number): RoomDef {
  let best = FACILITY.rooms[0] as RoomDef;
  let bestDist = Infinity;
  for (const room of FACILITY.rooms) {
    if (room.kind === 'connector') continue;
    const cx = (room.rect.x0 + room.rect.x1) / 2;
    const cz = (room.rect.z0 + room.rect.z1) / 2;
    const d = Math.hypot(cx - x, cz - z);
    if (d < bestDist) {
      bestDist = d;
      best = room;
    }
  }
  return best;
}

export function buildLevel(scene: Scene, lib: MaterialLibrary, quality: 'low' | 'medium' | 'high' | 'ultra'): LevelHandles {
  const facility: Facility = FACILITY;
  const doors = new Map<string, DoorVisual>();
  const lights: PointLight[] = [];
  const switchMeshes: Mesh[] = [];
  const switchMaterials: StandardMaterial[] = [];
  const socketRings: Mesh[] = [];
  const socketMaterials: StandardMaterial[] = [];
  let propCounter = 0;

  const metalDark = lib.solid('structDark', '#1f2a33', { specular: 0.1 });
  const metalMid = lib.solid('structMid', '#43535e', { specular: 0.2 });
  const accentMat = lib.solid('structAccent', PALETTE.orange, { specular: 0.16 });
  const ceilingMat = lib.solid('ceiling', '#141d26', { specular: 0.03 });

  /* ------------------------------------------------------------ floors */
  for (const room of facility.rooms) {
    const w = room.rect.x1 - room.rect.x0;
    const d = room.rect.z1 - room.rect.z0;
    const floor = MeshBuilder.CreateBox(
      `floor_${room.id}`,
      { width: w, height: 0.3, depth: d },
      scene,
    );
    floor.position.set((room.rect.x0 + room.rect.x1) / 2, -0.15, (room.rect.z0 + room.rect.z1) / 2);
    floor.material = lib.floor(room.theme, room.id);
    floor.isPickable = false;
    floor.receiveShadows = true;
    floor.freezeWorldMatrix();

    const ceiling = MeshBuilder.CreateBox(
      `ceiling_${room.id}`,
      { width: w, height: 0.22, depth: d },
      scene,
    );
    ceiling.position.set((room.rect.x0 + room.rect.x1) / 2, room.height + 0.11, (room.rect.z0 + room.rect.z1) / 2);
    ceiling.material = ceilingMat;
    ceiling.isPickable = false;
    ceiling.freezeWorldMatrix();
  }

  /* ------------------------------------------------------------ walls */
  const wallBuckets = new Map<string, Mesh[]>();
  for (const wall of facility.walls) {
    const room = nearestRoom(wall.x, wall.z);
    const mesh = MeshBuilder.CreateBox(
      `wall_${propCounter++}`,
      { width: wall.sx - 0.015, height: wall.sy, depth: wall.sz - 0.015 },
      scene,
    );
    mesh.position.set(wall.x, wall.y, wall.z);
    mesh.material = lib.wall(room.theme, room.id);
    mesh.isPickable = false;
    mesh.receiveShadows = true;
    const bucket = wallBuckets.get(room.id) ?? [];
    bucket.push(mesh);
    wallBuckets.set(room.id, bucket);
  }
  for (const [roomId, meshes] of wallBuckets) {
    if (meshes.length === 1) {
      const single = meshes[0] as Mesh;
      single.freezeWorldMatrix();
      continue;
    }
    const merged = Mesh.MergeMeshes(meshes, true, true, undefined, false, false);
    if (merged) {
      merged.name = `walls_${roomId}`;
      merged.material = (meshes[0] as Mesh).material;
      merged.isPickable = false;
      merged.receiveShadows = true;
      merged.freezeWorldMatrix();
    }
  }

  /* --------------------------------------------------------- baseboards */
  for (const room of facility.rooms) {
    const { x0, x1, z0, z1 } = room.rect;
    const segments: [number, number, number, number][] = [
      [x0, z0, x1 - x0, 0.1],
      [x0, z1, x1 - x0, 0.1],
      [x0, z0, 0.1, z1 - z0],
      [x1, z0, 0.1, z1 - z0],
    ];
    for (const [x, z, w, d] of segments) {
      const base = MeshBuilder.CreateBox(`base_${propCounter++}`, { width: w, height: 0.22, depth: d }, scene);
      base.position.set(x + w / 2, 0.11, z + d / 2);
      base.material = accentMat;
      base.isPickable = false;
      base.freezeWorldMatrix();
    }
  }

  /* -------------------------------------------------------------- doors */
  for (const door of facility.doors) {
    const isX = door.axis === 'x';
    const width = door.width;
    const frameMaterial = lib.solid('doorFrame', '#2b3b46', { specular: 0.22 });
    const slabMaterial = lib.solid('doorSlab', '#3d515c', { specular: 0.25 });
    const stripeMaterial = lib.hazard(PALETTE.yellow);
    const lampMaterial = lib.emissive(`doorLamp_${door.id}`, PALETTE.red, 1.4);

    const posts: Mesh[] = [];
    const sideOffset = width / 2 + 0.12;
    for (const sign of [-1, 1]) {
      const post = MeshBuilder.CreateBox(`doorPost_${propCounter++}`, { width: 0.24, height: door.height + 0.24, depth: 0.42 }, scene);
      post.position.set(
        door.x + (isX ? sign * sideOffset : 0),
        (door.height + 0.24) / 2,
        door.z + (isX ? 0 : sign * sideOffset),
      );
      if (!isX) post.rotation.y = Math.PI / 2;
      post.material = frameMaterial;
      post.isPickable = false;
      posts.push(post);
    }
    const lintel = MeshBuilder.CreateBox(`doorLintel_${propCounter++}`, { width: width + 0.6, height: 0.28, depth: 0.42 }, scene);
    lintel.position.set(door.x, door.height + 0.34, door.z);
    lintel.material = frameMaterial;
    lintel.isPickable = false;

    const slab = MeshBuilder.CreateBox(`doorSlab_${propCounter++}`, { width: isX ? width : WALL_THICKNESS * 0.9, height: door.height - 0.06, depth: isX ? WALL_THICKNESS * 0.9 : width }, scene);
    slab.position.set(door.x, door.height / 2, door.z);
    slab.material = slabMaterial;
    slab.isPickable = false;

    const stripe = MeshBuilder.CreateBox(`doorStripe_${propCounter++}`, { width: isX ? width * 0.96 : WALL_THICKNESS * 1.02, height: 0.22, depth: isX ? WALL_THICKNESS * 1.02 : width * 0.96 }, scene);
    stripe.position.set(door.x, 0.32, door.z);
    stripe.material = stripeMaterial;
    stripe.isPickable = false;

    const lamp = MeshBuilder.CreateBox(`doorLamp_${propCounter++}`, { width: 0.1, height: 0.1, depth: 0.1 }, scene);
    lamp.position.set(
      door.x + (isX ? width / 2 - 0.25 : 0),
      door.height + 0.52,
      door.z + (isX ? 0 : width / 2 - 0.25),
    );
    lamp.material = lampMaterial;
    lamp.isPickable = false;

    const signMat = lib.label(`doorSign_${door.id}`, door.label, {
      color: '#dff6f8',
      background: '#0b1620',
      border: 'rgba(62,211,216,0.35)',
      width: 512,
      height: 128,
      fontSize: 52,
    });
    for (const dir of [-1, 1]) {
      const signMesh = MeshBuilder.CreateBox(
        `doorSign_${propCounter++}`,
        { width: 1.7, height: 0.42, depth: 0.03 },
        scene,
      );
      signMesh.position.set(
        door.x + (isX ? 0 : dir * (WALL_THICKNESS / 2 + 0.03)),
        door.height + 0.72,
        door.z + (isX ? dir * (WALL_THICKNESS / 2 + 0.03) : 0),
      );
      // A box's readable label face is its -Z face, so rotate it toward the
      // side a reader stands on.
      signMesh.rotation.y = isX
        ? dir > 0 ? Math.PI : 0
        : dir > 0 ? -Math.PI / 2 : Math.PI / 2;
      signMesh.material = signMat;
      signMesh.isPickable = false;
    }

    const hazard = MeshBuilder.CreateBox(`doorHazard_${propCounter++}`, { width: isX ? width : 0.9, height: 0.02, depth: isX ? 0.9 : width }, scene);
    hazard.position.set(door.x, 0.012, door.z);
    hazard.material = lib.hazard(PALETTE.yellow);
    hazard.isPickable = false;
    hazard.freezeWorldMatrix();

    doors.set(door.id, {
      def: door,
      slab,
      lamp,
      lampMaterial,
      frameMaterial,
      open: door.lock === 'open',
      locked: door.lock !== 'open',
      progress: door.lock === 'open' ? 1 : 0,
    });
  }

  /* ------------------------------------------------------------- lights */
  const lightDefs = facility.lights;
  for (const def of lightDefs) {
    const light = new PointLight(`pl_${def.id}`, new Vector3(def.x, def.y, def.z), scene);
    light.diffuse = Color3.FromHexString(def.color);
    light.specular = Color3.FromHexString(def.color).scale(0.24);
    const boot = 2.4;
    light.intensity = def.intensity * boot;
    light.range = def.range * 1.05;
    light.shadowEnabled = false;
    light.metadata = { base: def.intensity * boot, flicker: def.flicker, seed: Math.random() * 10, def };
    lights.push(light);

    const fixtureMat = lib.emissive(`fixture_${def.room}`, def.color, 1.3);
    const fixture = MeshBuilder.CreateBox(
      `fixture_${propCounter++}`,
      { width: 1.5, height: 0.09, depth: 0.42 },
      scene,
    );
    fixture.position.set(def.x, Math.min(def.y + 0.5, 6.8), def.z);
    fixture.material = fixtureMat;
    fixture.isPickable = false;
    fixture.freezeWorldMatrix();

    if (quality === 'high' || quality === 'ultra') {
      const cone = MeshBuilder.CreateCylinder(
        `cone_${propCounter++}`,
        { height: 3.4, diameterTop: 0.45, diameterBottom: 2.7, tessellation: 14 },
        scene,
      );
      const coneMat = new StandardMaterial(`coneMat_${def.id}`, scene);
      coneMat.diffuseColor = Color3.FromHexString(def.color);
      coneMat.emissiveColor = Color3.FromHexString(def.color).scale(0.35);
      coneMat.specularColor = Color3.Black();
      coneMat.disableLighting = true;
      coneMat.alpha = 0.045;
      coneMat.backFaceCulling = false;
      coneMat.needDepthPrePass = false;
      cone.material = coneMat;
      cone.position.set(def.x, def.y - 1.5, def.z);
      cone.isPickable = false;
      cone.freezeWorldMatrix();
    }
  }

  /* -------------------------------------------------------- static props */
  for (const prop of facility.props) {
    if (prop.dynamic) continue;
    const visual = createPropVisual(scene, lib, prop.kind, { scale: prop.scale, label: prop.label });
    visual.root.position.set(prop.x, prop.y, prop.z);
    visual.root.rotation.y = prop.rotY;
    visual.root.getChildMeshes().forEach((mesh) => mesh.freezeWorldMatrix());
    visual.root.freezeWorldMatrix();
    const small = ['mug', 'cable', 'bucket', 'cone', 'pallet', 'vent'].includes(prop.kind);
    if (quality === 'low' && small) {
      visual.root.setEnabled(false);
    }
  }

  /* --------------------------------------------------------- fixtures */
  // Generator sockets
  for (let i = 0; i < facility.anchors.sockets.length; i++) {
    const socket = facility.anchors.sockets[i] as { x: number; y: number; z: number };
    const base = MeshBuilder.CreateCylinder(`socketBase_${i}`, { height: 0.5, diameter: 1.0, tessellation: 12 }, scene);
    base.position.set(socket.x, 0.25, socket.z);
    base.material = metalMid;
    base.isPickable = false;
    const ringMat = lib.emissive(`socketRing_${i}`, PALETTE.cyan, 0.6);
    const ring = MeshBuilder.CreateTorus(`socketRing_${i}`, { diameter: 0.86, thickness: 0.07, tessellation: 20 }, scene);
    ring.position.set(socket.x, 0.54, socket.z);
    ring.material = ringMat;
    ring.isPickable = false;
    socketRings.push(ring);
    socketMaterials.push(ringMat);
    const label = lib.label(`socketLabel_${i}`, `CORE 0${i + 1}`, {
      color: '#83e6d6',
      background: '#0a1620',
      width: 256,
      height: 96,
      fontSize: 40,
    });
    const plate = MeshBuilder.CreatePlane(`socketPlate_${i}`, { width: 0.9, height: 0.32 }, scene);
    plate.position.set(socket.x, 0.9, socket.z + 0.06);
    plate.material = label;
    plate.isPickable = false;
  }

  // Breaker panel
  const breaker = facility.anchors.breaker;
  const panel = MeshBuilder.CreateBox('breakerPanel', { width: 0.18, height: 1.5, depth: 1.0 }, scene);
  panel.position.set(breaker.x - 0.1, 1.4, breaker.z);
  panel.material = metalDark;
  panel.isPickable = false;
  const panelFace = MeshBuilder.CreateBox('breakerFace', { width: 0.03, height: 1.3, depth: 0.86 }, scene);
  panelFace.position.set(breaker.x - 0.2, 1.4, breaker.z);
  panelFace.material = lib.solid('breakerFace', '#233039');
  panelFace.isPickable = false;
  for (let i = 0; i < 3; i++) {
    const mat = lib.emissive(`switchLamp_${i}`, PALETTE.red, 1.2);
    const lever = MeshBuilder.CreateBox(`switch_${i}`, { width: 0.06, height: 0.26, depth: 0.1 }, scene);
    lever.position.set(breaker.x - 0.24, 1.16, breaker.z - 0.28 + i * 0.28);
    lever.material = mat;
    lever.isPickable = false;
    switchMeshes.push(lever);
    switchMaterials.push(mat);
  }
  const breakerLabel = lib.label('breakerLabel', 'AUXILIARY POWER', {
    color: '#ff9a3c',
    background: '#12100c',
    width: 512,
    height: 110,
    fontSize: 44,
    sub: 'FLIP ALL THREE BREAKERS',
  });
  const breakerSign = MeshBuilder.CreatePlane('breakerSign', { width: 1.0, height: 0.3 }, scene);
  breakerSign.position.set(breaker.x - 0.22, 2.3, breaker.z);
  breakerSign.rotation.y = -Math.PI / 2;
  breakerSign.material = breakerLabel;
  breakerSign.isPickable = false;

  // Control terminal
  const ctrl = facility.anchors.controlTerminal;
  const terminalDesk = MeshBuilder.CreateBox('ctrlDesk', { width: 1.6, height: 0.1, depth: 1.1 }, scene);
  terminalDesk.position.set(ctrl.x, 0.92, ctrl.z);
  terminalDesk.material = metalMid;
  terminalDesk.isPickable = false;
  const legs = MeshBuilder.CreateBox('ctrlDeskLegs', { width: 1.4, height: 0.86, depth: 0.8 }, scene);
  legs.position.set(ctrl.x, 0.45, ctrl.z);
  legs.material = metalDark;
  legs.isPickable = false;
  const terminalTexture = new DynamicTexture('controlScreen', { width: 512, height: 320 }, scene, true);
  const terminalMaterial = new StandardMaterial('controlScreenMat', scene);
  terminalMaterial.diffuseTexture = terminalTexture;
  terminalMaterial.emissiveTexture = terminalTexture;
  terminalMaterial.emissiveColor = new Color3(0.9, 1, 1);
  terminalMaterial.diffuseColor = new Color3(0.3, 0.34, 0.36);
  terminalMaterial.specularColor = Color3.Black();
  const monitor = MeshBuilder.CreateBox('ctrlMonitor', { width: 1.15, height: 0.72, depth: 0.1 }, scene);
  monitor.position.set(ctrl.x, 1.42, ctrl.z + 0.1);
  monitor.rotation.y = Math.PI / 2;
  monitor.material = terminalMaterial;
  monitor.isPickable = false;
  const monitorFrame = MeshBuilder.CreateBox('ctrlMonitorFrame', { width: 1.25, height: 0.82, depth: 0.06 }, scene);
  monitorFrame.position.set(ctrl.x - 0.05, 1.42, ctrl.z + 0.1);
  monitorFrame.rotation.y = Math.PI / 2;
  monitorFrame.material = metalDark;
  monitorFrame.isPickable = false;

  const drawTerminal = (code: string | null): void => {
    const ctx = terminalTexture.getContext() as unknown as CanvasRenderingContext2D;
    ctx.fillStyle = '#04141a';
    ctx.fillRect(0, 0, 512, 320);
    ctx.strokeStyle = 'rgba(62,211,216,0.5)';
    ctx.lineWidth = 4;
    ctx.strokeRect(14, 14, 484, 292);
    ctx.fillStyle = '#3ed3d8';
    ctx.font = '700 30px ui-monospace, monospace';
    ctx.fillText('SECTOR 09 // CONTROL', 34, 66);
    ctx.fillStyle = code ? '#ff9a3c' : '#e14b45';
    ctx.font = '700 22px ui-monospace, monospace';
    ctx.fillText(code ? 'EXTRACTION AUTHORISED' : 'POWER OFFLINE', 34, 108);
    ctx.fillStyle = 'rgba(200,240,245,0.7)';
    ctx.font = '500 20px ui-monospace, monospace';
    ctx.fillText(code ? 'EVAC CODE' : 'RESTORE GENERATOR', 34, 150);
    ctx.fillStyle = '#83e6d6';
    ctx.font = '700 92px ui-monospace, monospace';
    ctx.fillText(code ?? '----', 100, 252);
    ctx.fillStyle = 'rgba(62,211,216,0.25)';
    for (let y = 0; y < 320; y += 5) ctx.fillRect(0, y, 512, 1);
    terminalTexture.update();
  };
  drawTerminal(null);

  // Keypad
  const keypad = facility.anchors.keypad;
  const keypadBox = MeshBuilder.CreateBox('keypadBody', { width: 0.12, height: 0.6, depth: 0.44 }, scene);
  keypadBox.position.set(keypad.x + 0.06, keypad.y, keypad.z);
  keypadBox.material = metalDark;
  keypadBox.isPickable = false;
  const keypadScreen = MeshBuilder.CreatePlane('keypadScreen', { width: 0.34, height: 0.16 }, scene);
  keypadScreen.position.set(keypad.x - 0.01, keypad.y + 0.16, keypad.z);
  keypadScreen.rotation.y = -Math.PI / 2;
  keypadScreen.material = lib.label('keypadLabel', 'EVAC', {
    color: '#83e6d6',
    background: '#06131a',
    width: 256,
    height: 110,
    fontSize: 52,
  });
  keypadScreen.isPickable = false;
  for (let i = 0; i < 4; i++) {
    const key = MeshBuilder.CreateBox(`keypadKey_${i}`, { width: 0.02, height: 0.07, depth: 0.07 }, scene);
    key.position.set(keypad.x - 0.01, keypad.y - 0.1 + Math.floor(i / 2) * 0.1, keypad.z - 0.08 + (i % 2) * 0.16);
    key.material = lib.emissive(`keypadKeyMat_${i}`, PALETTE.turquoise, 0.7);
    key.isPickable = false;
  }

  // Evac pad
  const pad = facility.anchors.evacPad;
  const padBase = MeshBuilder.CreateCylinder('evacPad', { height: 0.08, diameter: 6.8, tessellation: 28 }, scene);
  padBase.position.set(pad.x, 0.04, pad.z);
  padBase.material = lib.solid('evacPadBase', '#26353c', { specular: 0.2 });
  padBase.isPickable = false;
  const evacMaterial = lib.emissive('evacRingMat', PALETTE.turquoise, 0.8);
  const evacRing = MeshBuilder.CreateTorus('evacRing', { diameter: 6.2, thickness: 0.13, tessellation: 30 }, scene);
  evacRing.position.set(pad.x, 0.11, pad.z);
  evacRing.material = evacMaterial;
  evacRing.isPickable = false;
  const evacInner = MeshBuilder.CreateTorus('evacRingInner', { diameter: 3.2, thickness: 0.08, tessellation: 24 }, scene);
  evacInner.position.set(pad.x, 0.11, pad.z);
  evacInner.material = evacMaterial;
  evacInner.isPickable = false;
  const padLabel = lib.label('evacLabel', 'EVAC', {
    color: '#83e6d6',
    background: '#08161a',
    width: 256,
    height: 96,
    fontSize: 52,
  });
  const padPlate = MeshBuilder.CreatePlane('evacPlate', { width: 2.2, height: 0.8 }, scene);
  padPlate.position.set(pad.x, 0.14, pad.z + 3.9);
  padPlate.rotation.x = Math.PI / 2;
  padPlate.rotation.z = Math.PI;
  padPlate.material = padLabel;
  padPlate.isPickable = false;

  // Room name plates on walls
  for (const room of facility.rooms) {
    if (room.kind === 'connector') continue;
    const cx = (room.rect.x0 + room.rect.x1) / 2;
    const labelMat = lib.label(`roomPlate_${room.id}`, room.name.toUpperCase(), {
      color: '#c9eef2',
      background: '#0a1721',
      border: 'rgba(62,211,216,0.3)',
      width: 640,
      height: 128,
      fontSize: 46,
      sub: 'SECTOR 09',
    });
    const plate = MeshBuilder.CreateBox(`roomPlate_${room.id}`, { width: 3.1, height: 0.62, depth: 0.04 }, scene);
    plate.position.set(cx, room.height - 0.9, room.rect.z1 - 0.2);
    // Readable face points into the room (towards -Z).
    plate.rotation.y = 0;
    plate.material = labelMat;
    plate.isPickable = false;
  }

  /* --------------------------------------------------------- update API */
  const setDoor = (id: string, open: boolean, locked: boolean): void => {
    const door = doors.get(id);
    if (!door) return;
    door.open = open;
    door.locked = locked;
    door.lampMaterial.emissiveColor = Color3.FromHexString(locked ? PALETTE.red : open ? PALETTE.turquoise : PALETTE.orange);
    door.lampMaterial.diffuseColor = door.lampMaterial.emissiveColor;
  };

  const setSwitches = (states: boolean[]): void => {
    states.forEach((on, i) => {
      const mat = switchMaterials[i];
      const mesh = switchMeshes[i];
      if (!mat || !mesh) return;
      mat.emissiveColor = Color3.FromHexString(on ? PALETTE.turquoise : PALETTE.red);
      mat.diffuseColor = mat.emissiveColor;
      mesh.rotation.z = on ? -0.5 : 0.35;
    });
  };

  const setSockets = (states: boolean[]): void => {
    states.forEach((filled, i) => {
      const mat = socketMaterials[i];
      if (!mat) return;
      mat.emissiveColor = Color3.FromHexString(filled ? PALETTE.orange : PALETTE.cyan);
      mat.diffuseColor = mat.emissiveColor;
      const ring = socketRings[i];
      if (ring) ring.rotation.x = filled ? Math.PI / 2 : 0;
    });
  };

  const setCode = (code: string | null): void => drawTerminal(code);

  const update = (dt: number, time: number): void => {
    for (const door of doors.values()) {
      const target = door.open ? 1 : 0;
      door.progress += (target - door.progress) * Math.min(1, dt * 4.5);
      const hide = door.progress * (door.def.height + 0.5);
      door.slab.position.y = door.def.height / 2 + hide;
      door.slab.setEnabled(door.progress < 0.985);
    }
    for (const light of lights) {
      const meta = light.metadata as { base: number; flicker: number; seed: number } | undefined;
      if (!meta) continue;
      if (meta.flicker > 0) {
        const n = Math.sin(time * meta.flicker + meta.seed) * Math.sin(time * meta.flicker * 0.31 + meta.seed * 2);
        light.intensity = meta.base * (0.72 + Math.abs(n) * 0.45);
      }
    }
    evacMaterial.emissiveColor = Color3.FromHexString(PALETTE.turquoise).scale(0.65 + Math.sin(time * 2.2) * 0.25);
    socketRings.forEach((ring, i) => {
      ring.rotation.y += dt * (0.6 + i * 0.1);
    });
    evacRing.rotation.y += dt * 0.15;
  };

  return {
    doors,
    lights,
    lightDefs,
    switchMeshes,
    switchMaterials,
    socketRings,
    socketMaterials,
    evacRing,
    evacMaterial,
    terminalTexture,
    terminalMaterial,
    setDoor,
    setSwitches,
    setSockets,
    setCode,
    update,
  };
}

/** Converts a hex colour to Babylon's Color3. */
export function color3(hex: string): Color3 {
  return Color3.FromHexString(hex);
}

/** Human readable colour for a player index. */
export function playerColorHex(index: number): string {
  return (['#ff9a3c', '#39d3d9', '#ffd166', '#f26d85'][index] ?? '#39d3d9') as string;
}

export { roomAt, themeFor };
