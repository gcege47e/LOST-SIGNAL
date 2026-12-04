import type {
  DoorDef,
  Facility,
  LightDef,
  PropDef,
  PropKind,
  Rect,
  RoomDef,
  Side,
  Theme,
  Vec3,
  WallBox,
} from './types.js';

export const PALETTE = {
  navy: '#101c33',
  deepTeal: '#123a3f',
  teal: '#1d6b74',
  cyan: '#3ed3d8',
  turquoise: '#83e6d6',
  orange: '#ff9a3c',
  red: '#e14b45',
  yellow: '#ffd166',
  grey: '#454c58',
  lightGrey: '#9aa7b4',
} as const;

export const WALL_THICKNESS = 0.28;

const THEMES: Record<string, Theme> = {
  entrance: {
    floor: '#222c3f',
    wall: '#2c3a52',
    wallTrim: '#1a2436',
    accent: '#ff9a3c',
    light: '#ffd7a8',
    fog: '#16202f',
  },
  corridor: {
    floor: '#1d2b34',
    wall: '#294049',
    wallTrim: '#15252c',
    accent: '#3ed3d8',
    light: '#a8f0ef',
    fog: '#122028',
  },
  lab: {
    floor: '#1f3038',
    wall: '#2b4a4f',
    wallTrim: '#173034',
    accent: '#83e6d6',
    light: '#c3f6ec',
    fog: '#102528',
  },
  generator: {
    floor: '#2a2622',
    wall: '#3a352f',
    wallTrim: '#221e1a',
    accent: '#ff9a3c',
    light: '#ffbd7a',
    fog: '#241c16',
  },
  storage: {
    floor: '#242a33',
    wall: '#333c49',
    wallTrim: '#1b2129',
    accent: '#ffd166',
    light: '#ffe3a3',
    fog: '#1a2028',
  },
  control: {
    floor: '#1b2839',
    wall: '#26374d',
    wallTrim: '#141f2c',
    accent: '#3ed3d8',
    light: '#9fe8ff',
    fog: '#101b29',
  },
  quarantine: {
    floor: '#2a2a30',
    wall: '#3a3a44',
    wallTrim: '#1f1f26',
    accent: '#e14b45',
    light: '#ffb0a0',
    fog: '#211f24',
  },
  extraction: {
    floor: '#1a2a2d',
    wall: '#254145',
    wallTrim: '#122426',
    accent: '#83e6d6',
    light: '#b6fff2',
    fog: '#0e1d1f',
  },
};

export const ROOMS: RoomDef[] = [
  {
    id: 'entrance',
    name: 'Main Entrance',
    tag: 'MAIN ENTRANCE',
    rect: { x0: -8, x1: 8, z0: 26, z1: 38 },
    height: 5.5,
    theme: THEMES.entrance as Theme,
  },
  {
    id: 'central',
    name: 'Central Corridor',
    tag: 'CENTRAL CORRIDOR',
    rect: { x0: -4, x1: 4, z0: -12, z1: 26 },
    height: 4.5,
    theme: THEMES.corridor as Theme,
  },
  {
    id: 'chemistry',
    name: 'Chemistry Laboratory',
    tag: 'CHEMISTRY LAB',
    rect: { x0: -34, x1: -20, z0: 12, z1: 26 },
    height: 5,
    theme: THEMES.lab as Theme,
  },
  {
    id: 'generator',
    name: 'Generator Room',
    tag: 'GENERATOR ROOM',
    rect: { x0: 16, x1: 34, z0: 10, z1: 26 },
    height: 7,
    theme: THEMES.generator as Theme,
  },
  {
    id: 'storage',
    name: 'Equipment Storage',
    tag: 'EQUIPMENT STORAGE',
    rect: { x0: -34, x1: -20, z0: -6, z1: 10 },
    height: 4.5,
    theme: THEMES.storage as Theme,
  },
  {
    id: 'control',
    name: 'Control Room',
    tag: 'CONTROL ROOM',
    rect: { x0: -8, x1: 8, z0: -30, z1: -16 },
    height: 5,
    theme: THEMES.control as Theme,
  },
  {
    id: 'quarantine',
    name: 'Quarantine Zone',
    tag: 'QUARANTINE',
    rect: { x0: 16, x1: 34, z0: -18, z1: -2 },
    height: 5,
    theme: THEMES.quarantine as Theme,
  },
  {
    id: 'extraction',
    name: 'Emergency Extraction',
    tag: 'EXTRACTION',
    rect: { x0: -10, x1: 10, z0: -48, z1: -32 },
    height: 6,
    theme: THEMES.extraction as Theme,
  },
  // Connectors -------------------------------------------------------
  {
    id: 'link_chem',
    name: 'West Access',
    tag: 'WEST ACCESS',
    kind: 'connector',
    rect: { x0: -20, x1: -4, z0: 16, z1: 20 },
    height: 4.2,
    wallSides: ['n', 's'],
    theme: THEMES.corridor as Theme,
  },
  {
    id: 'link_storage',
    name: 'Storage Access',
    tag: 'STORAGE ACCESS',
    kind: 'connector',
    rect: { x0: -20, x1: -4, z0: 2, z1: 6 },
    height: 4.2,
    wallSides: ['n', 's'],
    theme: THEMES.corridor as Theme,
  },
  {
    id: 'link_generator',
    name: 'Generator Access',
    tag: 'GENERATOR ACCESS',
    kind: 'connector',
    rect: { x0: 4, x1: 16, z0: 15, z1: 19 },
    height: 4.2,
    wallSides: ['n', 's'],
    theme: THEMES.corridor as Theme,
  },
  {
    id: 'link_quarantine',
    name: 'Quarantine Access',
    tag: 'QUARANTINE ACCESS',
    kind: 'connector',
    rect: { x0: 4, x1: 16, z0: -12, z1: -8 },
    height: 4.2,
    wallSides: ['n', 's'],
    theme: THEMES.corridor as Theme,
  },
  {
    id: 'link_control',
    name: 'Control Access',
    tag: 'CONTROL ACCESS',
    kind: 'connector',
    rect: { x0: -4, x1: 4, z0: -16, z1: -12 },
    height: 4.2,
    wallSides: ['e', 'w'],
    theme: THEMES.corridor as Theme,
  },
  {
    id: 'link_extraction',
    name: 'Extraction Airlock',
    tag: 'EXTRACTION AIRLOCK',
    kind: 'connector',
    rect: { x0: -4, x1: 4, z0: -32, z1: -30 },
    height: 4.2,
    wallSides: ['e', 'w'],
    theme: THEMES.extraction as Theme,
  },
];

export const DOORS: DoorDef[] = [
  {
    id: 'd_entrance',
    label: 'ENTRY',
    x: 0,
    z: 26,
    width: 3.2,
    height: 3.4,
    axis: 'x',
    lock: 'open',
    room: 'entrance',
  },
  {
    id: 'd_chem_corridor',
    label: 'CHEM LAB',
    x: -4,
    z: 18,
    width: 2.8,
    height: 3.2,
    axis: 'z',
    lock: 'open',
    room: 'chemistry',
  },
  {
    id: 'd_chem_room',
    label: 'CHEM LAB',
    x: -20,
    z: 18,
    width: 2.8,
    height: 3.2,
    axis: 'z',
    lock: 'open',
    room: 'chemistry',
  },
  {
    id: 'd_store_corridor',
    label: 'STORAGE',
    x: -4,
    z: 4,
    width: 2.8,
    height: 3.2,
    axis: 'z',
    lock: 'open',
    room: 'storage',
  },
  {
    id: 'd_store_room',
    label: 'STORAGE',
    x: -20,
    z: 4,
    width: 2.8,
    height: 3.2,
    axis: 'z',
    lock: 'open',
    room: 'storage',
  },
  {
    id: 'd_gen_corridor',
    label: 'GENERATOR',
    x: 4,
    z: 17,
    width: 2.8,
    height: 3.2,
    axis: 'z',
    lock: 'open',
    room: 'generator',
  },
  {
    id: 'd_gen_room',
    label: 'GENERATOR',
    x: 16,
    z: 17,
    width: 2.8,
    height: 3.2,
    axis: 'z',
    lock: 'open',
    room: 'generator',
  },
  {
    id: 'd_quar_corridor',
    label: 'QUARANTINE',
    x: 4,
    z: -10,
    width: 2.8,
    height: 3.2,
    axis: 'z',
    lock: 'open',
    room: 'quarantine',
  },
  {
    id: 'd_quar_room',
    label: 'QUARANTINE',
    x: 16,
    z: -10,
    width: 2.8,
    height: 3.2,
    axis: 'z',
    lock: 'keycard',
    room: 'quarantine',
  },
  {
    id: 'd_ctrl_corridor',
    label: 'CONTROL',
    x: 0,
    z: -12,
    width: 3,
    height: 3.2,
    axis: 'x',
    lock: 'open',
    room: 'control',
  },
  {
    id: 'd_ctrl_room',
    label: 'CONTROL ROOM',
    x: 0,
    z: -16,
    width: 3,
    height: 3.2,
    axis: 'x',
    lock: 'power',
    room: 'control',
  },
  {
    id: 'd_ext_airlock',
    label: 'EXTRACTION',
    x: 0,
    z: -30,
    width: 3,
    height: 3.2,
    axis: 'x',
    lock: 'open',
    room: 'extraction',
  },
  {
    id: 'd_ext_blast',
    label: 'EVAC',
    x: 0,
    z: -32,
    width: 3,
    height: 3.4,
    axis: 'x',
    lock: 'code',
    room: 'extraction',
  },
];

interface WallLine {
  axis: 'x' | 'z';
  fixed: number;
  a: number;
  b: number;
  height: number;
}

function cutGaps(a: number, b: number, gaps: [number, number][]): [number, number][] {
  let segments: [number, number][] = [[a, b]];
  for (const [g0raw, g1raw] of gaps) {
    const g0 = Math.max(a, g0raw);
    const g1 = Math.min(b, g1raw);
    if (g1 <= g0) continue;
    const next: [number, number][] = [];
    for (const [s0, s1] of segments) {
      if (g1 <= s0 || g0 >= s1) {
        next.push([s0, s1]);
        continue;
      }
      if (g0 > s0) next.push([s0, g0]);
      if (g1 < s1) next.push([g1, s1]);
    }
    segments = next;
  }
  return segments.filter(([s0, s1]) => s1 - s0 > 0.06);
}

/** Generates axis aligned wall boxes for every room, carving out doorways. */
export function buildWalls(rooms: RoomDef[], doors: DoorDef[]): WallBox[] {
  const walls: WallBox[] = [];
  const t = WALL_THICKNESS;
  for (const room of rooms) {
    const sides: Side[] = room.wallSides ?? ['n', 's', 'e', 'w'];
    const r = room.rect;
    const lines: WallLine[] = [];
    if (sides.includes('n')) {
      lines.push({ axis: 'x', fixed: r.z1, a: r.x0 + t, b: r.x1 - t, height: room.height });
    }
    if (sides.includes('s')) {
      lines.push({ axis: 'x', fixed: r.z0, a: r.x0 + t, b: r.x1 - t, height: room.height });
    }
    if (sides.includes('e')) {
      lines.push({ axis: 'z', fixed: r.x1, a: r.z0, b: r.z1, height: room.height });
    }
    if (sides.includes('w')) {
      lines.push({ axis: 'z', fixed: r.x0, a: r.z0, b: r.z1, height: room.height });
    }
    for (const line of lines) {
      const gaps: [number, number][] = [];
      for (const door of doors) {
        if (door.axis !== line.axis) continue;
        const fixed = door.axis === 'x' ? door.z : door.x;
        const along = door.axis === 'x' ? door.x : door.z;
        if (Math.abs(fixed - line.fixed) > 0.5) continue;
        if (along < line.a - 0.6 || along > line.b + 0.6) continue;
        gaps.push([along - door.width / 2, along + door.width / 2]);
      }
      for (const [s0, s1] of cutGaps(line.a, line.b, gaps)) {
        const mid = (s0 + s1) / 2;
        const half = (s1 - s0) / 2;
        if (line.axis === 'x') {
          walls.push({
            x: mid,
            y: line.height / 2,
            z: line.fixed,
            sx: half * 2,
            sy: line.height,
            sz: t,
          });
        } else {
          walls.push({
            x: line.fixed,
            y: line.height / 2,
            z: mid,
            sx: t,
            sy: line.height,
            sz: half * 2,
          });
        }
      }
    }
  }
  return walls;
}

/* ------------------------------------------------------------------ */
/* Props                                                               */
/* ------------------------------------------------------------------ */

export interface PropMeta {
  size: Vec3;
  shape: 'box' | 'cylinder';
  dynamic: boolean;
  carry: boolean;
  mass: number;
  y: number;
}

export const PROP_META: Record<PropKind, PropMeta> = {
  crate: { size: { x: 0.95, y: 0.95, z: 0.95 }, shape: 'box', dynamic: true, carry: true, mass: 20, y: 0.48 },
  barrel: { size: { x: 0.9, y: 1.15, z: 0.9 }, shape: 'cylinder', dynamic: true, carry: false, mass: 34, y: 0.58 },
  canister: { size: { x: 0.52, y: 0.82, z: 0.52 }, shape: 'cylinder', dynamic: true, carry: true, mass: 9, y: 0.41 },
  core: { size: { x: 0.7, y: 1.0, z: 0.7 }, shape: 'box', dynamic: true, carry: true, mass: 46, y: 0.5 },
  chair: { size: { x: 0.55, y: 0.9, z: 0.55 }, shape: 'box', dynamic: true, carry: true, mass: 6, y: 0.45 },
  mug: { size: { x: 0.22, y: 0.24, z: 0.22 }, shape: 'cylinder', dynamic: true, carry: true, mass: 1, y: 0.12 },
  toolbox: { size: { x: 0.6, y: 0.3, z: 0.34 }, shape: 'box', dynamic: true, carry: true, mass: 7, y: 0.15 },
  cone: { size: { x: 0.38, y: 0.6, z: 0.38 }, shape: 'box', dynamic: true, carry: true, mass: 2, y: 0.3 },
  bucket: { size: { x: 0.36, y: 0.4, z: 0.36 }, shape: 'cylinder', dynamic: true, carry: true, mass: 3, y: 0.2 },
  pallet: { size: { x: 1.4, y: 0.16, z: 1.4 }, shape: 'box', dynamic: false, carry: false, mass: 0, y: 0.08 },
  desk: { size: { x: 1.9, y: 0.9, z: 0.85 }, shape: 'box', dynamic: false, carry: false, mass: 0, y: 0.45 },
  shelf: { size: { x: 2.0, y: 2.2, z: 0.7 }, shape: 'box', dynamic: false, carry: false, mass: 0, y: 1.1 },
  terminal: { size: { x: 0.9, y: 0.7, z: 0.7 }, shape: 'box', dynamic: false, carry: false, mass: 0, y: 0.35 },
  console: { size: { x: 2.2, y: 1.1, z: 0.9 }, shape: 'box', dynamic: false, carry: false, mass: 0, y: 0.55 },
  tank: { size: { x: 1.5, y: 2.6, z: 1.5 }, shape: 'cylinder', dynamic: false, carry: false, mass: 0, y: 1.3 },
  pipe: { size: { x: 0.3, y: 4.2, z: 0.3 }, shape: 'cylinder', dynamic: false, carry: false, mass: 0, y: 2.1 },
  vent: { size: { x: 1.0, y: 0.7, z: 0.2 }, shape: 'box', dynamic: false, carry: false, mass: 0, y: 3.1 },
  sign: { size: { x: 1.6, y: 0.6, z: 0.12 }, shape: 'box', dynamic: false, carry: false, mass: 0, y: 3.4 },
  specimen: { size: { x: 0.8, y: 1.4, z: 0.8 }, shape: 'cylinder', dynamic: false, carry: false, mass: 0, y: 1.4 },
  gurney: { size: { x: 0.9, y: 0.8, z: 2.0 }, shape: 'box', dynamic: false, carry: false, mass: 0, y: 0.4 },
  pillar: { size: { x: 0.8, y: 7, z: 0.8 }, shape: 'box', dynamic: false, carry: false, mass: 0, y: 3.5 },
  screen: { size: { x: 1.8, y: 1.1, z: 0.15 }, shape: 'box', dynamic: false, carry: false, mass: 0, y: 2.4 },
  cable: { size: { x: 1.6, y: 0.12, z: 0.12 }, shape: 'box', dynamic: false, carry: false, mass: 0, y: 0.06 },
  medcab: { size: { x: 1.2, y: 1.8, z: 0.5 }, shape: 'box', dynamic: false, carry: false, mass: 0, y: 0.9 },
};

function buildProps(): PropDef[] {
  const props: PropDef[] = [];
  let n = 0;

  const add = (kind: PropKind, x: number, z: number, extras: Partial<PropDef> = {}): void => {
    const meta = PROP_META[kind];
    props.push({
      id: extras.id ?? `p_${kind}_${n++}`,
      kind,
      x,
      y: extras.y ?? meta.y,
      z,
      rotY: extras.rotY ?? 0,
      scale: extras.scale ?? 1,
      dynamic: extras.dynamic ?? meta.dynamic,
      carry: extras.carry ?? meta.carry,
      mass: extras.mass ?? meta.mass,
      room: '',
      heavy: extras.heavy,
      label: extras.label,
    });
  };

  /* Main Entrance ---------------------------------------------------- */
  add('desk', -4, 32);
  add('terminal', -4, 31.3);
  add('screen', -4, 32.6, { y: 2.6, rotY: Math.PI });
  add('chair', -4, 33.4, { rotY: Math.PI });
  add('mug', -3.2, 32.3);
  add('crate', 5.2, 30.4);
  add('crate', 5.1, 31.5, { rotY: 0.3 });
  add('crate', 5.1, 30.9, { y: 1.4 });
  add('canister', 2.4, 34.2);
  add('canister', 3.1, 34.9);
  add('barrel', -6.6, 28.4);
  add('cone', -1.6, 29.2);
  add('bucket', 7, 27.4);
  add('sign', -6.6, 35.6, { y: 3.6, rotY: -Math.PI / 2 });
  add('vent', 6.4, 37.6, { y: 4.4 });
  add('cable', -6, 30.6);
  add('pallet', 6.2, 35.2);

  /* Central Corridor ------------------------------------------------ */
  add('pipe', -3.5, 22, { y: 2.1 });
  add('pipe', 3.5, 12, { y: 2.1 });
  add('sign', 0, 23.2, { y: 3.7 });
  add('sign', 0, 6.4, { y: 3.7, rotY: Math.PI });
  add('crate', 2.6, 24.2);
  add('cone', -2.4, 8.2);
  add('bucket', 3.1, 2.6);
  add('cable', 0, 15.2);
  add('vent', 3.8, 19.5, { y: 3.6 });
  add('vent', -3.8, 0.5, { y: 3.6 });

  /* Chemistry Lab --------------------------------------------------- */
  add('desk', -31, 15);
  add('desk', -31, 19);
  add('desk', -26, 24);
  add('terminal', -31, 14.2);
  add('terminal', -26, 23.2);
  add('chair', -30, 16.2, { rotY: 0.4 });
  add('chair', -25.4, 22.8, { rotY: Math.PI });
  add('mug', -30.2, 19.3);
  add('mug', -26.4, 24.3);
  add('tank', -32.6, 14, { scale: 0.9 });
  add('tank', -32.6, 17.4, { scale: 0.8 });
  add('tank', -32.6, 21, { scale: 0.75 });
  add('specimen', -23.4, 14.2);
  add('specimen', -23.4, 16.4, { scale: 0.85 });
  add('canister', -28.4, 12.6);
  add('canister', -27.6, 12.7);
  add('canister', -25, 20.2);
  add('gurney', -22, 21.4, { rotY: Math.PI / 2 });
  add('screen', -20.6, 24.2, { y: 2.6, rotY: -Math.PI / 2 });
  add('sign', -27, 12.4, { y: 4.2 });
  add('cable', -29, 21.6);
  add('bucket', -21, 13.4);
  add('toolbox', -29.4, 17.2);

  /* Equipment Storage ---------------------------------------------- */
  add('shelf', -32.6, -3, { rotY: Math.PI / 2 });
  add('shelf', -32.6, 1.4, { rotY: Math.PI / 2 });
  add('shelf', -32.6, 6.4, { rotY: Math.PI / 2 });
  add('shelf', -26, 9.2, { rotY: 0 });
  add('crate', -30, -4.6);
  add('crate', -29, -4.6, { rotY: 0.5 });
  add('crate', -29.5, -4.6, { y: 1.4 });
  add('crate', -23.4, 7.4);
  add('crate', -22.6, 8.2, { rotY: 0.9 });
  add('barrel', -22, -3.6);
  add('barrel', -23, -4.4);
  add('barrel', -21.8, 1.6);
  add('pallet', -25, 2.4);
  add('pallet', -25, 4.2);
  add('canister', -27.4, 5.4);
  add('canister', -28.6, 5.6);
  add('toolbox', -24.4, 3.2);
  add('cone', -21.4, 5.2);
  add('cone', -30.4, 8.4);
  add('bucket', -33, 0.2);
  add('mug', -26.2, 9.6);
  add('sign', -27, -5.2, { y: 3.8 });
  add('cable', -28, 0.4);
  add('vent', -21.2, 9.6, { y: 3.4 });

  /* Generator Room -------------------------------------------------- */
  add('pipe', 17.2, 11.2, { y: 3.2 });
  add('pipe', 32.4, 11.4, { y: 3.2 });
  add('pipe', 26, 25.4, { y: 3.2 });
  add('barrel', 18.4, 12.6);
  add('barrel', 19.4, 13.4);
  add('barrel', 31.2, 21.4);
  add('crate', 31.4, 18.2);
  add('crate', 30.4, 19.2, { rotY: 0.4 });
  add('canister', 22.6, 12.2);
  add('canister', 23.4, 12.8);
  add('toolbox', 27.6, 13.4);
  add('chair', 29, 15.2, { rotY: 0.7 });
  add('cone', 18.2, 22.4);
  add('cone', 30.6, 12.4);
  add('sign', 25, 25.6, { y: 4.6 });
  add('screen', 32.6, 16, { y: 2.8, rotY: -Math.PI / 2 });
  add('cable', 24, 20.4);
  add('cable', 26, 22.4);
  add('tank', 33, 24.4, { scale: 0.7 });

  /* Control Room ---------------------------------------------------- */
  add('console', 0, -28.4, { rotY: 0 });
  add('console', -4.6, -24, { rotY: Math.PI / 2 });
  add('console', 4.6, -24, { rotY: -Math.PI / 2 });
  add('chair', 0, -26.2, { rotY: Math.PI });
  add('chair', -3.4, -24.4, { rotY: Math.PI / 2 });
  add('chair', 3.4, -24.4, { rotY: -Math.PI / 2 });
  add('screen', 0, -29.4, { y: 2.8 });
  add('screen', -6.6, -21, { y: 2.8, rotY: -Math.PI / 2 });
  add('screen', 6.6, -21, { y: 2.8, rotY: Math.PI / 2 });
  add('mug', -1.4, -28.2);
  add('mug', 3.6, -23.4);
  add('terminal', -6.8, -26, { rotY: Math.PI / 2 });
  add('cable', 0, -25.2);
  add('sign', 0, -17.2, { y: 4.2, rotY: Math.PI });
  add('bucket', 6.4, -28.4);
  add('crate', -6.2, -29);

  /* Quarantine ------------------------------------------------------ */
  add('gurney', 19.6, -13.6);
  add('gurney', 24.4, -6.4, { rotY: Math.PI / 2 });
  add('gurney', 30.2, -15.2, { rotY: 0.3 });
  add('specimen', 22, -15.4);
  add('specimen', 26.4, -15.4, { scale: 0.9 });
  add('specimen', 30.4, -3.6, { scale: 0.8 });
  add('tank', 32.8, -9.4, { scale: 0.9 });
  add('tank', 32.8, -13.4, { scale: 0.8 });
  add('medcab', 18.2, -3.4, { rotY: -Math.PI / 2 });
  add('terminal', 26, -3.2, { rotY: Math.PI });
  add('cone', 20.4, -8.6);
  add('cone', 28.6, -9.6);
  add('sign', 24, -17.2, { y: 4.0 });
  add('cable', 26, -11.4);
  add('bucket', 31.4, -6.2);
  add('crate', 18.6, -16.2);

  /* Extraction ------------------------------------------------------ */
  add('crate', -7.6, -34.4);
  add('crate', -6.6, -35.2, { rotY: 0.5 });
  add('barrel', 7.4, -34.6);
  add('barrel', 8.2, -35.4);
  add('canister', 5.6, -40.2);
  add('sign', 0, -33.2, { y: 4.4 });
  add('sign', -8.4, -40.4, { y: 3.4, rotY: Math.PI / 2 });
  add('screen', 0, -47.4, { y: 3.6 });
  add('pipe', -8.6, -45, { y: 2.1 });
  add('pipe', 8.6, -45, { y: 2.1 });
  add('cable', 0, -43.2);
  add('cone', -4, -36);

  /* Connectors ------------------------------------------------------ */
  add('pipe', -19.4, 19.4, { y: 2.1 });
  add('pipe', -5.4, 16.4, { y: 2.1 });
  add('vent', -12, 19.4, { y: 3.2 });
  add('cable', -12, 17.2);
  add('pipe', 5.4, 18.4, { y: 2.1 });
  add('pipe', 14.6, 15.4, { y: 2.1 });
  add('vent', 10, 18.4, { y: 3.2 });
  add('cone', 8, 16.2);
  add('pipe', 15.4, -11.4, { y: 2.1 });
  add('vent', 10, -11.4, { y: 3.2 });
  add('sign', 8, -8.4, { y: 3.0, rotY: Math.PI });
  add('pipe', -3.4, -14, { y: 2.1 });
  add('cable', 0, -14.4);
  add('sign', 0, -31.2, { y: 3.4 });

  return props;
}

function buildLights(): LightDef[] {
  const L = (
    id: string,
    room: string,
    x: number,
    y: number,
    z: number,
    color: string,
    intensity: number,
    range: number,
    flicker = 0,
  ): LightDef => ({ id, room, x, y, z, color, intensity, range, flicker });

  return [
    L('l_ent_1', 'entrance', 0, 4.6, 32, PALETTE.cyan, 1.0, 16),
    L('l_ent_2', 'entrance', -5.5, 3.9, 28, PALETTE.orange, 0.8, 12),
    L('l_ent_3', 'entrance', 6, 3.6, 36, PALETTE.lightGrey, 0.55, 11),
    L('l_cor_1', 'central', 0, 3.9, 22, PALETTE.turquoise, 0.7, 11),
    L('l_cor_2', 'central', 0, 3.9, 13, PALETTE.cyan, 0.7, 11),
    L('l_cor_3', 'central', 0, 3.9, 4, PALETTE.turquoise, 0.6, 10, 0),
    L('l_cor_4', 'central', 0, 3.9, -6, PALETTE.cyan, 0.55, 10, 2.4),
    L('l_chm_1', 'chemistry', -27, 4.4, 18, PALETTE.turquoise, 0.9, 15),
    L('l_chm_2', 'chemistry', -23, 4.2, 24, PALETTE.yellow, 0.6, 11),
    L('l_chm_3', 'chemistry', -31, 4.0, 13.5, PALETTE.cyan, 0.5, 10, 3.1),
    L('l_gen_1', 'generator', 22, 6.2, 18, PALETTE.orange, 1.2, 18),
    L('l_gen_2', 'generator', 29, 6.2, 20, PALETTE.cyan, 0.8, 15),
    L('l_gen_3', 'generator', 25, 3.4, 13, PALETTE.red, 0.5, 10, 1.7),
    L('l_sto_1', 'storage', -27, 3.9, 2, PALETTE.yellow, 0.85, 14),
    L('l_sto_2', 'storage', -32, 3.9, 7, PALETTE.orange, 0.5, 10, 0),
    L('l_sto_3', 'storage', -23, 3.9, -3, PALETTE.lightGrey, 0.6, 11),
    L('l_ctl_1', 'control', 0, 4.4, -24, PALETTE.cyan, 1.0, 15),
    L('l_ctl_2', 'control', -6, 4.0, -28.5, PALETTE.turquoise, 0.6, 10),
    L('l_ctl_3', 'control', 6, 4.0, -28.5, PALETTE.turquoise, 0.6, 10),
    L('l_qua_1', 'quarantine', 22, 4.4, -9, PALETTE.red, 0.75, 14, 1.2),
    L('l_qua_2', 'quarantine', 30, 4.4, -14, PALETTE.turquoise, 0.7, 12),
    L('l_qua_3', 'quarantine', 26, 4.0, -4, PALETTE.lightGrey, 0.5, 10, 3.4),
    L('l_ext_1', 'extraction', 0, 5.2, -38, PALETTE.turquoise, 1.0, 16),
    L('l_ext_2', 'extraction', -6.5, 4.6, -44, PALETTE.cyan, 0.7, 11),
    L('l_ext_3', 'extraction', 6.5, 4.6, -44, PALETTE.cyan, 0.7, 11),
    L('l_lnk_1', 'link_chem', -12, 3.6, 18, PALETTE.turquoise, 0.45, 9),
    L('l_lnk_2', 'link_storage', -12, 3.6, 4, PALETTE.yellow, 0.45, 9),
    L('l_lnk_3', 'link_generator', 10, 3.6, 17, PALETTE.orange, 0.45, 9),
    L('l_lnk_4', 'link_quarantine', 10, 3.6, -10, PALETTE.red, 0.4, 9),
    L('l_lnk_5', 'link_control', 0, 3.6, -14, PALETTE.cyan, 0.4, 8),
    L('l_lnk_6', 'link_extraction', 0, 3.6, -31, PALETTE.turquoise, 0.4, 8),
  ];
}

function pointInRoom(x: number, z: number, room: RoomDef): boolean {
  return x >= room.rect.x0 && x <= room.rect.x1 && z >= room.rect.z0 && z <= room.rect.z1;
}

export function roomAt(facility: Facility, x: number, z: number): RoomDef | null {
  // Prefer the smallest matching room so connector tags win over overlapping rooms.
  let best: RoomDef | null = null;
  let bestArea = Infinity;
  for (const room of facility.rooms) {
    if (!pointInRoom(x, z, room)) continue;
    const area = (room.rect.x1 - room.rect.x0) * (room.rect.z1 - room.rect.z0);
    if (area < bestArea) {
      best = room;
      bestArea = area;
    }
  }
  return best;
}

export function roomById(facility: Facility, id: string): RoomDef | undefined {
  return facility.rooms.find((r) => r.id === id);
}

const ANCHORS = {
  sockets: [
    { x: 20, y: 0.5, z: 24.6 },
    { x: 25, y: 0.5, z: 24.6 },
    { x: 30, y: 0.5, z: 24.6 },
  ],
  breaker: { x: 33.0, y: 1.35, z: 12.2 },
  breakerFacing: -Math.PI / 2,
  controlTerminal: { x: -6.75, y: 1.2, z: -26 },
  controlFacing: Math.PI / 2,
  keypad: { x: 2.85, y: 1.3, z: -31 },
  keypadFacing: -Math.PI / 2,
  evacPad: { x: 0, y: 0.05, z: -42 },
  keycardSpots: [
    { x: -30.4, y: 0.9, z: 1.2 },
    { x: -25.4, y: 0.9, z: 4.2 },
    { x: -22.2, y: 0.9, z: 7.2 },
  ],
  coreSpots: {
    chemistry: [
      { x: -28.2, y: 0.6, z: 21.6 },
      { x: -23.0, y: 0.6, z: 18.4 },
      { x: -29.4, y: 0.6, z: 13.2 },
    ],
    storage: [
      { x: -27.6, y: 0.6, z: 7.2 },
      { x: -21.4, y: 0.6, z: -1.6 },
      { x: -30.2, y: 0.6, z: 3.4 },
    ],
    quarantine: [
      { x: 21.6, y: 0.6, z: -6.4 },
      { x: 27.4, y: 0.6, z: -12.4 },
      { x: 30.6, y: 0.6, z: -5.4 },
    ],
  },
  watcherPatrol: [
    { x: 0, y: 0, z: 18 },
    { x: -12, y: 0, z: 18 },
    { x: -27, y: 0, z: 20 },
    { x: -27, y: 0, z: 14 },
    { x: -12, y: 0, z: 18 },
    { x: 0, y: 0, z: 10 },
    { x: 10, y: 0, z: 17 },
    { x: 25, y: 0, z: 20 },
    { x: 10, y: 0, z: 17 },
    { x: 0, y: 0, z: 2 },
  ],
  scramblerPatrol: [
    { x: 0, y: 0, z: 30 },
    { x: 0, y: 0, z: 22 },
    { x: 0, y: 0, z: 12 },
    { x: -12, y: 0, z: 4 },
    { x: -26, y: 0, z: 3 },
    { x: -12, y: 0, z: 4 },
    { x: 0, y: 0, z: 6 },
    { x: 9, y: 0, z: 17 },
    { x: 22, y: 0, z: 13 },
  ],
} as const;

let cached: Facility | null = null;

export function buildFacility(): Facility {
  if (cached) return cached;
  const walls = buildWalls(ROOMS, DOORS);
  const props = buildProps();
  for (const prop of props) {
    const room = roomAt(
      { rooms: ROOMS } as unknown as Facility,
      prop.x,
      prop.z,
    );
    prop.room = room?.id ?? '';
  }
  const xs = ROOMS.flatMap((r) => [r.rect.x0, r.rect.x1]);
  const zs = ROOMS.flatMap((r) => [r.rect.z0, r.rect.z1]);
  const facility: Facility = {
    rooms: ROOMS,
    doors: DOORS,
    walls,
    lights: buildLights(),
    props,
    bounds: {
      x0: Math.min(...xs),
      x1: Math.max(...xs),
      z0: Math.min(...zs),
      z1: Math.max(...zs),
    },
    spawn: { x: 0, y: 0, z: 33 },
    anchors: JSON.parse(JSON.stringify(ANCHORS)) as Facility['anchors'],
  };
  cached = facility;
  return facility;
}

export function getFacility(): Facility {
  return cached ?? buildFacility();
}

/** Solid slab for a closed door, used by collision and prediction. */
export function doorWall(door: DoorDef, open: boolean): WallBox | null {
  if (open) return null;
  const thickness = 0.3;
  return door.axis === 'x'
    ? {
        x: door.x,
        y: door.height / 2,
        z: door.z,
        sx: door.width,
        sy: door.height,
        sz: thickness,
      }
    : {
        x: door.x,
        y: door.height / 2,
        z: door.z,
        sx: thickness,
        sy: door.height,
        sz: door.width,
      };
}

/** All colliders including currently closed doors. */
export function colliderBoxes(facility: Facility, openDoors: Iterable<string>): WallBox[] {
  const open = new Set(openDoors);
  const boxes = facility.walls.slice();
  for (const door of facility.doors) {
    const wall = doorWall(door, open.has(door.id));
    if (wall) boxes.push(wall);
  }
  return boxes;
}

export function areaTag(x: number, z: number): string {
  const room = roomAt(getFacility(), x, z);
  return room?.tag ?? 'SECTOR 09';
}

export const FACILITY = buildFacility();

export function rectContains(rect: Rect, x: number, z: number, pad = 0): boolean {
  return x >= rect.x0 + pad && x <= rect.x1 - pad && z >= rect.z0 + pad && z <= rect.z1 - pad;
}
