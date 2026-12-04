import { Color3 } from '@babylonjs/core/Maths/math.color';
import { Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { TransformNode as TransformNodeCtor } from '@babylonjs/core/Meshes/transformNode';
import type { Scene } from '@babylonjs/core/scene';
import { PALETTE, PROP_META, type PropKind } from '@lost-signal/shared';
import type { MaterialLibrary } from './materials';

let propCounter = 0;

export interface PropVisual {
  root: TransformNode;
  meshes: Mesh[];
  height: number;
}

function box(
  scene: Scene,
  name: string,
  size: { width: number; height: number; depth: number },
  position: Vector3,
  material: unknown,
  rotationY = 0,
): Mesh {
  const mesh = MeshBuilder.CreateBox(`${name}_${propCounter++}`, size, scene);
  mesh.position.copyFrom(position);
  mesh.rotation.y = rotationY;
  mesh.material = material as Mesh['material'];
  mesh.isPickable = false;
  return mesh;
}

function cyl(
  scene: Scene,
  name: string,
  options: { height: number; diameter: number; diameterTop?: number; tessellation?: number },
  position: Vector3,
  material: unknown,
  rotation?: Vector3,
): Mesh {
  const mesh = MeshBuilder.CreateCylinder(
    `${name}_${propCounter++}`,
    {
      height: options.height,
      diameter: options.diameter,
      diameterTop: options.diameterTop ?? options.diameter,
      tessellation: options.tessellation ?? 12,
    },
    scene,
  );
  mesh.position.copyFrom(position);
  if (rotation) mesh.rotation.copyFrom(rotation);
  mesh.material = material as Mesh['material'];
  mesh.isPickable = false;
  return mesh;
}

function sphere(
  scene: Scene,
  name: string,
  diameter: number,
  position: Vector3,
  material: unknown,
  segments = 8,
): Mesh {
  const mesh = MeshBuilder.CreateSphere(`${name}_${propCounter++}`, { diameter, segments }, scene);
  mesh.position.copyFrom(position);
  mesh.material = material as Mesh['material'];
  mesh.isPickable = false;
  return mesh;
}

/**
 * Builds one prop's geometry centred on its origin. Sizes mirror PROP_META so
 * the authoritative physics body and the rendered mesh line up.
 */
export function createPropVisual(
  scene: Scene,
  lib: MaterialLibrary,
  kind: PropKind,
  options: { scale?: number; label?: string } = {},
): PropVisual {
  const meta = PROP_META[kind];
  const root = new TransformNodeCtor(`prop_${kind}_${propCounter++}`, scene);
  const meshes: Mesh[] = [];
  const scale = options.scale ?? 1;
  const size = {
    x: meta.size.x * scale,
    y: meta.size.y * scale,
    z: meta.size.z * scale,
  };

  const metal = lib.solid('propMetal', '#4c5b66', { specular: 0.16 });
  const dark = lib.solid('propDark', '#26323b', { specular: 0.1 });
  const accent = lib.solid('propAccent', PALETTE.orange, { specular: 0.14 });
  const teal = lib.solid('propTeal', '#3f6b70', { specular: 0.2 });
  const pale = lib.solid('propPale', '#93a8ad', { specular: 0.1 });
  const wood = lib.solid('propWood', '#7b5f42', { specular: 0.04 });
  const glowCyan = lib.emissive('glowCyan', PALETTE.cyan, 1.5);
  const glowOrange = lib.emissive('glowOrange', PALETTE.orange, 1.2);
  const glowRed = lib.emissive('glowRed', PALETTE.red, 1.3);
  const glowYellow = lib.emissive('glowYellow', PALETTE.yellow, 1.1);
  const glassMat = lib.glass('propGlass', PALETTE.turquoise, 0.2);

  const add = (mesh: Mesh): Mesh => {
    mesh.parent = root;
    meshes.push(mesh);
    return mesh;
  };

  switch (kind) {
    case 'crate': {
      add(box(scene, 'crateBody', { width: size.x * 0.94, height: size.y * 0.94, depth: size.z * 0.94 }, Vector3.Zero(), metal));
      const t = 0.055 * scale;
      add(box(scene, 'crateEdge', { width: size.x, height: t * 1.6, depth: size.z }, new Vector3(0, size.y / 2 - t, 0), accent));
      add(box(scene, 'crateEdge', { width: size.x, height: t * 1.6, depth: size.z }, new Vector3(0, -size.y / 2 + t, 0), accent));
      add(box(scene, 'crateBand', { width: size.x * 0.06, height: size.y, depth: size.z }, new Vector3(size.x * 0.28, 0, 0), dark));
      add(box(scene, 'crateBand', { width: size.x * 0.06, height: size.y, depth: size.z }, new Vector3(-size.x * 0.28, 0, 0), dark));
      break;
    }
    case 'barrel': {
      add(cyl(scene, 'barrelBody', { height: size.y, diameter: size.x }, Vector3.Zero(), teal));
      add(cyl(scene, 'barrelRing', { height: 0.06, diameter: size.x * 1.03 }, new Vector3(0, size.y * 0.28, 0), dark));
      add(cyl(scene, 'barrelRing', { height: 0.06, diameter: size.x * 1.03 }, new Vector3(0, -size.y * 0.28, 0), dark));
      add(cyl(scene, 'barrelCap', { height: 0.05, diameter: size.x * 0.6 }, new Vector3(0, size.y / 2 + 0.02, 0), accent));
      break;
    }
    case 'canister': {
      add(cyl(scene, 'canBody', { height: size.y * 0.86, diameter: size.x }, new Vector3(0, -size.y * 0.04, 0), pale));
      add(cyl(scene, 'canCap', { height: size.y * 0.12, diameter: size.x * 0.5 }, new Vector3(0, size.y * 0.44, 0), dark));
      add(cyl(scene, 'canBand', { height: size.y * 0.16, diameter: size.x * 1.02 }, Vector3.Zero(), accent));
      add(box(scene, 'canHandle', { width: size.x * 0.5, height: 0.05, depth: 0.05 }, new Vector3(0, size.y * 0.48, 0), dark));
      break;
    }
    case 'core': {
      add(cyl(scene, 'coreBase', { height: size.y * 0.86, diameter: size.x * 0.86 }, Vector3.Zero(), dark, undefined));
      add(cyl(scene, 'coreGlow', { height: size.y * 0.6, diameter: size.x * 0.6 }, Vector3.Zero(), glowCyan));
      add(cyl(scene, 'coreRing', { height: 0.08, diameter: size.x }, new Vector3(0, size.y * 0.36, 0), accent));
      add(cyl(scene, 'coreRing', { height: 0.08, diameter: size.x }, new Vector3(0, -size.y * 0.36, 0), accent));
      add(box(scene, 'coreHandle', { width: 0.1, height: 0.26, depth: 0.1 }, new Vector3(size.x * 0.5, size.y * 0.2, 0), accent));
      add(box(scene, 'coreHandle', { width: 0.1, height: 0.26, depth: 0.1 }, new Vector3(-size.x * 0.5, size.y * 0.2, 0), accent));
      break;
    }
    case 'chair': {
      add(box(scene, 'chairSeat', { width: size.x, height: 0.09, depth: size.z }, new Vector3(0, 0, 0), metal));
      add(box(scene, 'chairBack', { width: size.x, height: size.y * 0.55, depth: 0.08 }, new Vector3(0, size.y * 0.28, -size.z * 0.42), accent));
      add(cyl(scene, 'chairPost', { height: size.y * 0.45, diameter: 0.07 }, new Vector3(0, -size.y * 0.26, 0), dark));
      add(cyl(scene, 'chairBase', { height: 0.05, diameter: size.x * 0.85 }, new Vector3(0, -size.y * 0.47, 0), dark));
      break;
    }
    case 'mug': {
      add(cyl(scene, 'mugBody', { height: size.y, diameter: size.x }, Vector3.Zero(), glowYellow));
      add(box(scene, 'mugHandle', { width: 0.05, height: size.y * 0.5, depth: 0.03 }, new Vector3(size.x * 0.6, 0, 0), glowYellow));
      break;
    }
    case 'toolbox': {
      add(box(scene, 'toolBody', { width: size.x, height: size.y, depth: size.z }, Vector3.Zero(), accent));
      add(box(scene, 'toolLid', { width: size.x * 0.98, height: 0.04, depth: size.z * 0.98 }, new Vector3(0, size.y / 2, 0), dark));
      add(box(scene, 'toolHandle', { width: size.x * 0.4, height: 0.05, depth: 0.05 }, new Vector3(0, size.y * 0.62, 0), dark));
      break;
    }
    case 'cone': {
      add(cyl(scene, 'coneBody', { height: size.y * 0.9, diameter: size.x * 0.3, diameterTop: 0.02, tessellation: 10 }, new Vector3(0, size.y * 0.05, 0), accent));
      add(box(scene, 'coneBase', { width: size.x, height: 0.05, depth: size.x }, new Vector3(0, -size.y * 0.45, 0), accent));
      add(cyl(scene, 'coneStripe', { height: 0.09, diameter: size.x * 0.5 }, new Vector3(0, size.y * 0.02, 0), pale));
      break;
    }
    case 'desk': {
      add(box(scene, 'deskTop', { width: size.x, height: 0.1, depth: size.z }, new Vector3(0, size.y * 0.42, 0), metal));
      add(box(scene, 'deskLeg', { width: 0.09, height: size.y * 0.85, depth: size.z * 0.8 }, new Vector3(-size.x * 0.44, -size.y * 0.06, 0), dark));
      add(box(scene, 'deskLeg', { width: 0.09, height: size.y * 0.85, depth: size.z * 0.8 }, new Vector3(size.x * 0.44, -size.y * 0.06, 0), dark));
      add(box(scene, 'deskDrawer', { width: size.x * 0.4, height: size.y * 0.3, depth: size.z * 0.7 }, new Vector3(size.x * 0.2, size.y * 0.15, 0), teal));
      add(box(scene, 'deskTrim', { width: size.x, height: 0.03, depth: 0.03 }, new Vector3(0, size.y * 0.32, size.z * 0.48), accent));
      break;
    }
    case 'shelf': {
      const legH = size.y;
      for (const x of [-size.x / 2 + 0.06, size.x / 2 - 0.06]) {
        for (const z of [-size.z / 2 + 0.06, size.z / 2 - 0.06]) {
          add(box(scene, 'shelfLeg', { width: 0.08, height: legH, depth: 0.08 }, new Vector3(x, 0, z), dark));
        }
      }
      for (let i = 0; i < 4; i++) {
        const y = -size.y / 2 + 0.2 + i * (size.y / 4.4);
        add(box(scene, 'shelfBoard', { width: size.x, height: 0.05, depth: size.z }, new Vector3(0, y, 0), metal));
        if (i < 3) {
          add(box(scene, 'shelfCrate', { width: size.x * 0.34, height: 0.3, depth: size.z * 0.7 }, new Vector3(-size.x * 0.22, y + 0.18, 0), teal));
          if (i % 2 === 0) {
            add(box(scene, 'shelfCrate', { width: size.x * 0.28, height: 0.24, depth: size.z * 0.6 }, new Vector3(size.x * 0.24, y + 0.15, 0), wood));
          }
        }
      }
      add(box(scene, 'shelfTrim', { width: size.x, height: 0.04, depth: 0.03 }, new Vector3(0, size.y / 2, size.z / 2), accent));
      break;
    }
    case 'terminal': {
      add(box(scene, 'termBody', { width: size.x, height: size.y * 0.8, depth: size.z }, new Vector3(0, -size.y * 0.05, 0), metal));
      const screen = box(scene, 'termScreen', { width: size.x * 0.72, height: size.y * 0.42, depth: 0.03 }, new Vector3(0, size.y * 0.18, size.z / 2 + 0.02), glowCyan);
      screen.rotation.x = -0.18;
      add(screen);
      add(box(scene, 'termKey', { width: size.x * 0.6, height: 0.03, depth: size.z * 0.3 }, new Vector3(0, -size.y * 0.28, size.z * 0.25), dark));
      break;
    }
    case 'console': {
      add(box(scene, 'consoleBase', { width: size.x, height: size.y * 0.75, depth: size.z }, new Vector3(0, -size.y * 0.1, 0), metal));
      const panel = box(scene, 'consolePanel', { width: size.x * 0.94, height: size.y * 0.5, depth: 0.08 }, new Vector3(0, size.y * 0.28, size.z * 0.28), dark);
      panel.rotation.x = -0.5;
      add(panel);
      for (let i = 0; i < 3; i++) {
        add(box(scene, 'consoleScreen', { width: size.x * 0.24, height: size.y * 0.3, depth: 0.02 }, new Vector3(-size.x * 0.29 + i * size.x * 0.29, size.y * 0.3, size.z * 0.42), i === 1 ? glowOrange : glowCyan));
      }
      add(box(scene, 'consoleKnob', { width: 0.08, height: 0.08, depth: 0.04 }, new Vector3(size.x * 0.36, size.y * 0.08, size.z * 0.5), accent));
      break;
    }
    case 'tank': {
      add(cyl(scene, 'tankGlass', { height: size.y * 0.8, diameter: size.x, tessellation: 16 }, new Vector3(0, size.y * 0.04, 0), glassMat));
      add(cyl(scene, 'tankLiquid', { height: size.y * 0.5, diameter: size.x * 0.86, tessellation: 16 }, new Vector3(0, -size.y * 0.12, 0), lib.glass('liquid', PALETTE.turquoise, 0.5)));
      add(cyl(scene, 'tankBase', { height: size.y * 0.1, diameter: size.x * 1.08 }, new Vector3(0, -size.y / 2 + size.y * 0.05, 0), dark));
      add(cyl(scene, 'tankTop', { height: size.y * 0.08, diameter: size.x * 1.05 }, new Vector3(0, size.y / 2 - size.y * 0.04, 0), metal));
      add(cyl(scene, 'tankRing', { height: 0.06, diameter: size.x * 1.02 }, new Vector3(0, size.y * 0.22, 0), accent));
      add(sphere(scene, 'tankBlob', size.x * 0.5, new Vector3(0, -size.y * 0.1, 0), lib.glass('blob', '#63d6c2', 0.7), 6));
      break;
    }
    case 'pipe': {
      add(cyl(scene, 'pipeBody', { height: size.y, diameter: size.x }, Vector3.Zero(), metal));
      add(cyl(scene, 'pipeFlange', { height: 0.09, diameter: size.x * 1.35 }, new Vector3(0, size.y * 0.3, 0), dark));
      add(cyl(scene, 'pipeFlange', { height: 0.09, diameter: size.x * 1.35 }, new Vector3(0, -size.y * 0.2, 0), dark));
      break;
    }
    case 'vent': {
      add(box(scene, 'ventFrame', { width: size.x, height: size.y, depth: size.z }, Vector3.Zero(), dark));
      for (let i = 0; i < 5; i++) {
        add(box(scene, 'ventSlat', { width: size.x * 0.92, height: 0.05, depth: size.z * 1.2 }, new Vector3(0, -size.y * 0.36 + i * size.y * 0.18, 0), metal));
      }
      add(box(scene, 'ventLight', { width: 0.06, height: 0.06, depth: 0.02 }, new Vector3(size.x * 0.4, -size.y * 0.4, size.z * 0.7), glowRed));
      break;
    }
    case 'sign': {
      const mat = lib.label(`sign_${(options.label ?? 'sector09').replace(/\W+/g, '_')}`, options.label ?? 'SECTOR 09', {
        color: PALETTE.turquoise,
        background: '#0d1b28',
        border: 'rgba(62,211,216,0.45)',
        width: 512,
        height: 160,
        fontSize: 54,
      });
      const mesh = box(scene, 'signPlate', { width: size.x, height: size.y, depth: size.z }, Vector3.Zero(), mat);
      add(mesh);
      add(box(scene, 'signMount', { width: size.x * 0.96, height: size.y * 1.04, depth: size.z * 0.6 }, new Vector3(0, 0, -0.03), dark));
      break;
    }
    case 'specimen': {
      add(cyl(scene, 'specBase', { height: size.y * 0.1, diameter: size.x * 1.1 }, new Vector3(0, -size.y * 0.45, 0), dark));
      add(cyl(scene, 'specJar', { height: size.y * 0.78, diameter: size.x * 0.8, tessellation: 14 }, new Vector3(0, 0, 0), glassMat));
      add(sphere(scene, 'specBlob', size.x * 0.5, new Vector3(0, -size.y * 0.05, 0), lib.glass('specBlob', '#7fe0d4', 0.75), 6));
      add(cyl(scene, 'specCap', { height: size.y * 0.08, diameter: size.x * 0.86 }, new Vector3(0, size.y * 0.42, 0), metal));
      break;
    }
    case 'gurney': {
      add(box(scene, 'gurneyBed', { width: size.x, height: 0.12, depth: size.z }, new Vector3(0, 0.08, 0), pale));
      add(box(scene, 'gurneyFrame', { width: size.x * 0.9, height: 0.08, depth: size.z * 0.92 }, new Vector3(0, -0.06, 0), metal));
      add(box(scene, 'gurneyRail', { width: size.x * 1.02, height: 0.05, depth: 0.05 }, new Vector3(0, 0.3, size.z * 0.4), accent));
      for (const [x, z] of [
        [-size.x * 0.4, -size.z * 0.38],
        [size.x * 0.4, -size.z * 0.38],
        [-size.x * 0.4, size.z * 0.38],
        [size.x * 0.4, size.z * 0.38],
      ] as const) {
        add(cyl(scene, 'gurneyWheel', { height: 0.07, diameter: 0.18 }, new Vector3(x, -size.y * 0.42, z), dark, new Vector3(0, 0, Math.PI / 2)));
      }
      break;
    }
    case 'pillar': {
      add(box(scene, 'pillarBody', { width: size.x, height: size.y, depth: size.z }, Vector3.Zero(), metal));
      add(box(scene, 'pillarBand', { width: size.x * 1.06, height: 0.16, depth: size.z * 1.06 }, new Vector3(0, size.y * 0.28, 0), accent));
      add(box(scene, 'pillarBand', { width: size.x * 1.06, height: 0.1, depth: size.z * 1.06 }, new Vector3(0, -size.y * 0.4, 0), dark));
      break;
    }
    case 'screen': {
      add(box(scene, 'screenFrame', { width: size.x, height: size.y, depth: size.z }, Vector3.Zero(), dark));
      const mat = lib.label(`wall_screen_${propCounter}`, 'SECTOR 09', {
        color: PALETTE.cyan,
        background: '#07131c',
        width: 512,
        height: 288,
        mono: true,
        sub: 'MONITORING ACTIVE',
        fontSize: 58,
      });
      add(box(scene, 'screenPanel', { width: size.x * 0.93, height: size.y * 0.88, depth: 0.02 }, new Vector3(0, 0, size.z / 2 + 0.01), mat));
      break;
    }
    case 'cable': {
      add(box(scene, 'cableRun', { width: size.x, height: size.y, depth: size.z }, Vector3.Zero(), dark));
      add(box(scene, 'cableRun2', { width: size.x * 0.8, height: size.y, depth: size.z }, new Vector3(0.2, 0.01, 0.12), lib.solid('cable2', '#1c262e')));
      break;
    }
    case 'pallet': {
      add(box(scene, 'palletBase', { width: size.x, height: size.y * 0.4, depth: size.z }, Vector3.Zero(), wood));
      for (let i = -1; i <= 1; i++) {
        add(box(scene, 'palletSlat', { width: size.x, height: size.y * 0.7, depth: size.z * 0.14 }, new Vector3(0, size.y * 0.4, i * size.z * 0.34), wood));
      }
      break;
    }
    case 'bucket': {
      add(cyl(scene, 'bucketBody', { height: size.y, diameter: size.x, diameterTop: size.x * 1.1 }, Vector3.Zero(), pale));
      add(cyl(scene, 'bucketRim', { height: 0.04, diameter: size.x * 1.12 }, new Vector3(0, size.y / 2, 0), dark));
      break;
    }
    case 'medcab': {
      add(box(scene, 'medBody', { width: size.x, height: size.y, depth: size.z }, Vector3.Zero(), lib.solid('medWhite', '#b9c8c8', { specular: 0.2 })));
      add(box(scene, 'medDoor', { width: size.x * 0.44, height: size.y * 0.8, depth: 0.02 }, new Vector3(-size.x * 0.23, 0, size.z / 2 + 0.01), lib.solid('medGlass', '#6d8b8f')));
      add(box(scene, 'medDoor', { width: size.x * 0.44, height: size.y * 0.8, depth: 0.02 }, new Vector3(size.x * 0.23, 0, size.z / 2 + 0.01), lib.solid('medGlass2', '#6d8b8f')));
      add(box(scene, 'medCrossA', { width: size.x * 0.3, height: 0.07, depth: 0.02 }, new Vector3(0, size.y * 0.16, size.z / 2 + 0.03), glowRed));
      add(box(scene, 'medCrossB', { width: 0.07, height: size.y * 0.2, depth: 0.02 }, new Vector3(0, size.y * 0.16, size.z / 2 + 0.03), glowRed));
      break;
    }
    default:
      break;
  }

  const height = size.y;
  root.getChildMeshes().forEach((mesh) => {
    mesh.isPickable = false;
    mesh.receiveShadows = true;
  });
  return { root, meshes, height };
}

/** Distinct animated creature/prop visuals keep the palette consistent. */
export function tintMesh(mesh: Mesh, color: Color3): void {
  const material = mesh.material;
  if (material && 'diffuseColor' in material) {
    (material as unknown as { diffuseColor: Color3 }).diffuseColor = color;
  }
}
