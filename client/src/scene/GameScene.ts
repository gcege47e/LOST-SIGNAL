import { Engine } from '@babylonjs/core/Engines/engine';
import { Scene } from '@babylonjs/core/scene';
import { FreeCamera } from '@babylonjs/core/Cameras/freeCamera';
import { HemisphericLight } from '@babylonjs/core/Lights/hemisphericLight';
import { SpotLight } from '@babylonjs/core/Lights/spotLight';
import { PointLight } from '@babylonjs/core/Lights/pointLight';
import { GlowLayer } from '@babylonjs/core/Layers/glowLayer';
import { Color3, Color4 } from '@babylonjs/core/Maths/math.color';
import { Quaternion, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import type { Mesh } from '@babylonjs/core/Meshes/mesh';
import type { TransformNode } from '@babylonjs/core/Meshes/transformNode';
import { ShadowGenerator } from '@babylonjs/core/Lights/Shadows/shadowGenerator';
import '@babylonjs/core/Lights/Shadows/shadowGeneratorSceneComponent';
import {
  CollisionWorld,
  EYE_HEIGHT,
  FACILITY,
  PLAYER_COLORS,
  PLAYER_RADIUS,
  RUN_SPEED,
  areaTag,
  clampPitch,
  colliderBoxes,
  createBody,
  forwardVector,
  stepPlayer,
  type GameEvent,
  type MissionStage,
  type NetPlayer,
  type PlayerAnim,
  type PlayerBody,
  type PropKind,
  type Snapshot,
} from '@lost-signal/shared';
import type { AudioEngine, SfxName } from '../audio';
import type { Network, NetworkState } from '../net';
import type { InputManager } from '../input';
import type { Settings } from '../settings';
import { MaterialLibrary } from './materials';
import { buildLevel, type LevelHandles } from './level';
import { ExplorerModel, FirstPersonView } from './character';
import { ScramblerVisual, WatcherVisual, createMarker } from './creatures';
import { createPropVisual } from './props';

export interface HudPlayer {
  id: string;
  name: string;
  color: string;
  suit: number;
  downed: boolean;
  you: boolean;
  connected: boolean;
}

export interface HudSnapshot {
  area: string;
  objective: string;
  progress: number;
  stage: MissionStage;
  suit: number;
  battery: number;
  revive: number;
  players: HudPlayer[];
  prompt: { key: string; label: string; sub: boolean } | null;
  carrying: string | null;
  alert: number;
  latency: number;
  connection: 'ok' | 'warn' | 'bad';
  nearBreaker: boolean;
  switches: boolean[];
  nearKeypad: boolean;
  downed: boolean;
  codeKnown: boolean;
  code: string;
  hasKeycard: boolean;
  fps: number;
  quality: string;
  missionTime: number;
}

export interface ResultStats {
  time: number;
  cores: number;
  players: number;
  codeKnown: boolean;
}

export interface GameCallbacks {
  onHud: (hud: HudSnapshot) => void;
  onToast: (text: string, tone?: 'good' | 'warn' | 'danger') => void;
  onKeypad: (open: boolean) => void;
  onResult: (kind: 'victory' | 'failed', stats: ResultStats) => void;
  onPause: () => void;
  onStartle: () => void;
}

interface Target {
  kind: 'prop' | 'socket' | 'breaker' | 'terminal' | 'keypad' | 'door' | 'keycard' | 'revive';
  id?: string;
  label: string;
  sub: boolean;
  score: number;
}

interface PropMesh {
  root: TransformNode;
  kind: PropKind;
  target: Vector3;
  targetQ: Quaternion;
  marker: Mesh | null;
}

const QUALITY_SCALE: Record<Settings['quality'], number> = {
  low: 0.58,
  medium: 0.78,
  high: 1,
  ultra: 1.18,
};

const PROP_LABELS: Partial<Record<PropKind, string>> = {
  crate: 'cargo crate',
  barrel: 'barrel',
  canister: 'coolant canister',
  core: 'generator core',
  chair: 'office chair',
  mug: 'very important mug',
  toolbox: 'toolbox',
  cone: 'safety cone',
  bucket: 'bucket',
};

export class GameScene {
  private engine!: Engine;
  private scene!: Scene;
  private camera!: FreeCamera;
  private lib!: MaterialLibrary;
  private level!: LevelHandles;
  private fpView!: FirstPersonView;
  private torch!: SpotLight;
  private fillLight!: PointLight;
  private glow!: GlowLayer;
  private shadow: ShadowGenerator | null = null;
  private watcher!: WatcherVisual;
  private scrambler!: ScramblerVisual;
  private markers = new Map<string, Mesh>();
  private keycardMesh: Mesh | null = null;
  private avatars = new Map<string, ExplorerModel>();
  private propMeshes = new Map<string, PropMesh>();
  private avatarTargets = new Map<string, { x: number; z: number; speed: number; yaw: number }>();
  private collision!: CollisionWorld;
  private doorSignature = '';
  private net: Network | null = null;

  private body: PlayerBody = createBody(FACILITY.spawn.x, 0, FACILITY.spawn.z);
  private yaw = 0;
  private pitch = 0;
  private spawned = false;
  private active = false;
  private paused = false;
  private downed = false;
  private carrying: string | null = null;
  private suit = 100;
  private battery = 100;
  private readied = false;

  private lastSend = 0;
  private sequence = 0;
  private lastHud = 0;
  private lastStep = 0;
  private stepPhase = 0;
  private shake = 0;
  private startleTimer = 0;
  private time = 0;
  private roundStart = 0;
  private resultSent = false;
  private target: Target | null = null;
  private lastReviveSend = 0;
  private keypadOpen = false;
  private lastGround = true;
  private fpsAccum = 0;
  private fpsFrames = 0;
  private fps = 60;
  private adaptScale = 1;
  private lowFpsTime = 0;
  private highFpsTime = 0;
  private lastQualityApplied = '';
  private lastCode: string | null = null;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private settings: Settings,
    private readonly audio: AudioEngine,
    private readonly input: InputManager,
    private readonly callbacks: GameCallbacks,
  ) {}

  async init(onProgress?: (progress: number, label: string) => void): Promise<void> {
    onProgress?.(0.08, 'IGNITING ENGINE');
    const touch = 'ontouchstart' in window;
    this.engine = new Engine(this.canvas, this.settings.quality !== 'low', {
      preserveDrawingBuffer: false,
      stencil: true,
      antialias: this.settings.quality !== 'low',
      powerPreference: 'high-performance',
    }, true);
    this.engine.setHardwareScalingLevel(1 / QUALITY_SCALE[this.settings.quality]);
    this.adaptScale = QUALITY_SCALE[this.settings.quality];

    this.scene = new Scene(this.engine);
    this.scene.clearColor = new Color4(0.015, 0.03, 0.045, 1);
    this.scene.ambientColor = new Color3(0.09, 0.14, 0.17);
    this.scene.fogMode = Scene.FOGMODE_EXP2;
    this.scene.fogDensity = 0.014;
    this.scene.fogColor = Color3.FromHexString('#0a1822');

    this.camera = new FreeCamera('game-cam', new Vector3(this.body.x, EYE_HEIGHT, this.body.z), this.scene);
    this.camera.minZ = 0.04;
    this.camera.maxZ = 160;
    this.camera.fov = this.settings.fov;
    this.camera.rotation.set(0, Math.PI, 0);
    this.scene.activeCamera = this.camera;

    const hemi = new HemisphericLight('ambient', new Vector3(0.2, 1, 0.1), this.scene);
    hemi.intensity = touch ? 0.55 : 0.46;
    hemi.diffuse = Color3.FromHexString('#7ba6b8');
    hemi.groundColor = Color3.FromHexString('#0e2028');

    this.lib = new MaterialLibrary(this.scene);
    onProgress?.(0.22, 'PRINTING MATERIALS');

    this.level = buildLevel(this.scene, this.lib, this.settings.quality);
    onProgress?.(0.52, 'ASSEMBLING SECTOR 09');

    this.fpView = new FirstPersonView(this.scene, this.lib, this.camera, PLAYER_COLORS[0] as string);
    this.torch = new SpotLight(
      'flashlight',
      new Vector3(this.body.x, EYE_HEIGHT, this.body.z),
      new Vector3(0, 0, -1),
      0.56,
      1.8,
      this.scene,
    );
    this.torch.diffuse = Color3.FromHexString('#fff0d0');
    this.torch.specular = Color3.FromHexString('#ffe6b8');
    this.torch.intensity = 2.0;
    this.torch.exponent = 1.6;
    this.torch.range = 30;
    this.torch.shadowMinZ = 0.2;
    this.torch.shadowMaxZ = 22;

    this.fillLight = new PointLight('suit-light', new Vector3(this.body.x, 1.4, this.body.z), this.scene);
    this.fillLight.diffuse = Color3.FromHexString('#8fd8e2');
    this.fillLight.intensity = 0.5;
    this.fillLight.range = 7;

    if ((import.meta as any).env?.DEV) {
      (window as any).__lsDebug = () => ({
        x: this.body.x, y: this.body.y, z: this.body.z, yaw: this.yaw,
        active: this.active, paused: this.paused, downed: this.downed,
        enabled: this.input.enabled, locked: this.input.pointerLocked,
        carrying: this.carrying,
        keys: [...(this.input as any).keys], target: this.target?.label ?? null,
      });
      (window as any).__lsView = (yaw: number, pitch = 0) => { this.yaw = yaw; this.pitch = pitch; };
      (window as any).__lsTeleport = (x: number, z: number) => { this.body.x = x; this.body.z = z; this.body.vx = 0; this.body.vz = 0; };
    }

    this.glow = new GlowLayer('glow', this.scene, { mainTextureFixedSize: 512, blurKernelSize: 24 });
    this.glow.intensity = 0.6;
    this.glow.isEnabled = this.settings.quality === 'high' || this.settings.quality === 'ultra';

    if (this.settings.quality === 'high' || this.settings.quality === 'ultra') {
      this.shadow = new ShadowGenerator(this.settings.quality === 'ultra' ? 1024 : 512, this.torch);
      this.shadow.useBlurExponentialShadowMap = true;
      this.shadow.blurKernel = 16;
      this.shadow.darkness = 0.35;
      this.scene.meshes.forEach((mesh) => {
        if (mesh.name.startsWith('walls_') || mesh.name.startsWith('floor_')) mesh.receiveShadows = true;
      });
    }

    this.watcher = new WatcherVisual(this.scene, this.lib);
    this.scrambler = new ScramblerVisual(this.scene, this.lib);
    this.watcher.root.setEnabled(false);
    this.scrambler.root.setEnabled(false);

    this.collision = new CollisionWorld(colliderBoxes(FACILITY, this.openDoorIds()));

    this.scene.onBeforeRenderObservable.add(() => this.frame());
    window.addEventListener('resize', this.onResize);
    this.applyQuality();
    onProgress?.(1, 'SIGNAL LOCKED');
    this.engine.runRenderLoop(() => {
      if (this.scene.activeCamera) this.scene.render();
    });
  }

  private onResize = (): void => {
    this.engine?.resize();
  };

  attach(net: Network): void {
    this.net = net;
  }

  get isActive(): boolean {
    return this.active;
  }

  /* ---------------------------------------------------------------- */
  /* Public controls                                                   */
  /* ---------------------------------------------------------------- */

  startRound(): void {
    this.spawned = false;
    this.downed = false;
    this.carrying = null;
    this.readied = false;
    this.active = true;
    this.paused = false;
    this.input.enabled = true;
    this.resultSent = false;
    this.roundStart = performance.now();
    this.keypadOpen = false;
    const me = this.net?.me;
    if (me) {
      this.body = createBody(me.x, me.y, me.z);
      this.body.x = me.x;
      this.body.z = me.z;
      this.yaw = me.yaw;
      this.pitch = me.pitch;
    }
    this.camera.position.set(this.body.x, this.body.y + EYE_HEIGHT, this.body.z);
    this.audio.setMusic('explore');
    this.audio.startAmbienceDetails();
  }

  setActive(active: boolean): void {
    this.active = active;
    this.input.enabled = active && !this.paused;
    if (!active) {
      this.input.enabled = false;
      this.input.clear();
      this.input.releaseLock();
      this.audio.setMusic('none');
    }
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    this.input.enabled = this.active && !paused;
    if (paused) {
      this.input.clear();
      this.input.releaseLock();
    } else if (this.active && !('ontouchstart' in window)) {
      this.input.requestLock();
    }
  }

  requestPointerLock(): void {
    if (!('ontouchstart' in window)) this.input.requestLock();
  }

  touchLook(dx: number, dy: number): void {
    if (!this.active || this.paused) return;
    const sens = this.settings.mobileSensitivity;
    this.yaw += dx * sens;
    this.pitch = clampPitch(this.pitch - dy * sens);
  }

  updateSettings(settings: Settings): void {
    this.settings = settings;
    this.camera.fov = settings.fov;
    this.applyQuality();
    this.audio.applySettings(settings);
  }

  submitKeypad(code: string): void {
    this.net?.action({ a: 'keypad', code });
    this.keypadOpen = false;
    this.callbacks.onKeypad(false);
    this.requestPointerLock();
  }

  closeKeypad(): void {
    this.keypadOpen = false;
    this.callbacks.onKeypad(false);
    this.requestPointerLock();
  }

  flipBreaker(index: number): void {
    this.net?.action({ a: 'breaker', id: String(index), on: true });
  }

  trigger(action: 'interact' | 'drop' | 'throw' | 'boost'): void {
    if (!this.active || this.paused || this.downed) return;
    const net = this.net;
    if (!net) return;
    switch (action) {
      case 'interact':
        this.interact();
        break;
      case 'drop':
        if (this.carrying) net.action({ a: 'drop' });
        break;
      case 'throw':
        if (this.carrying) net.action({ a: 'throw' });
        else this.interact();
        break;
      case 'boost':
        net.action({ a: 'boost' });
        break;
      default:
        break;
    }
  }

  private interact(): void {
    const target = this.target;
    const net = this.net;
    if (!target || !net) return;
    switch (target.kind) {
      case 'prop':
        if (target.id) net.action({ a: 'grab', id: target.id });
        break;
      case 'socket':
        net.action({ a: 'socket' });
        break;
      case 'breaker': {
        const switches = this.net?.state.mission?.switches ?? [];
        const firstOff = switches.findIndex((s) => !s);
        net.action({ a: 'breaker', id: String(firstOff >= 0 ? firstOff : 0), on: true });
        break;
      }
      case 'terminal':
        net.action({ a: 'terminal' });
        break;
      case 'keypad':
        if (!this.keypadOpen) {
          this.keypadOpen = true;
          this.callbacks.onKeypad(true);
          this.input.releaseLock();
        }
        break;
      case 'door':
        if (target.id) net.action({ a: 'door', id: target.id });
        break;
      case 'keycard':
        net.action({ a: 'keycard' });
        break;
      case 'revive':
        if (target.id) net.action({ a: 'revive', id: target.id });
        break;
      default:
        break;
    }
    this.shake = Math.min(0.3, this.shake + 0.04);
  }

  handleEvent(event: GameEvent): void {
    const net = this.net;
    switch (event.type) {
      case 'toast':
        this.callbacks.onToast(event.data, event.data.includes('locked') || event.data.includes('Need') ? 'warn' : undefined);
        break;
      case 'sound':
        this.audio.play(event.data as SfxName, {
          pos: event.x !== undefined && event.z !== undefined ? { x: event.x, y: event.y ?? 1, z: event.z } : undefined,
        });
        break;
      case 'mission':
        this.callbacks.onToast(event.data, event.data.includes('CODE') ? 'good' : undefined);
        this.audio.play('ui_ready');
        break;
      case 'startle':
        this.callbacks.onStartle();
        this.shake = 0.6;
        this.startleTimer = 0.5;
        this.audio.play('scrambler_giggle', { pos: net?.me ? { x: net.me.x, y: 1, z: net.me.z } : undefined });
        break;
      case 'downed':
        this.callbacks.onToast(`${event.data} is down!`, 'danger');
        this.audio.play('player_down');
        this.shake = 0.5;
        break;
      case 'revived':
        this.callbacks.onToast(`${event.data} is back on their feet`, 'good');
        break;
      case 'victory':
        this.finish('victory');
        break;
      case 'failed':
        this.finish('failed');
        break;
      case 'door':
      case 'pickup':
      case 'impact':
        break;
      default:
        break;
    }
  }

  private finish(kind: 'victory' | 'failed'): void {
    if (this.resultSent) return;
    this.resultSent = true;
    this.active = false;
    this.input.releaseLock();
    this.audio.setMusic(kind === 'victory' ? 'victory' : 'none');
    this.callbacks.onResult(kind, {
      time: Math.max(0, (performance.now() - this.roundStart) / 1000),
      cores: this.net?.state.mission?.coresPlaced ?? 0,
      players: this.net?.playerCount ?? 1,
      codeKnown: this.net?.state.mission?.codeKnown ?? false,
    });
  }

  /* ---------------------------------------------------------------- */
  /* Frame loop                                                        */
  /* ---------------------------------------------------------------- */

  private frame(): void {
    const dt = Math.min(0.05, this.engine.getDeltaTime() / 1000);
    this.time += dt;

    if (this.input.enabled) {
      const locked = this.input.pointerLocked;
      const look = this.input.consumeLook();
      if (this.active && !this.paused && !this.keypadOpen && (locked || 'ontouchstart' in window)) {
        const sens = 'ontouchstart' in window ? this.settings.mobileSensitivity : this.settings.sensitivity;
        if (look.x || look.y) {
          this.yaw += look.x * sens;
          this.pitch = clampPitch(this.pitch - look.y * sens);
          this.fpView.addSway(look.x * 0.0012, look.y * 0.0012);
        }
      }
    }

    this.syncFromServer();
    this.updateLocal(dt);
    this.syncWorld(dt);
    this.updateAudioAndCamera(dt);
    this.level.update(dt, this.time);
    this.updateHud(dt);
    this.updateFps(dt);
  }

  private syncFromServer(): void {
    const net = this.net;
    const me = net?.me;
    if (!me) return;
    this.suit = me.suit;
    this.battery = me.battery;
    this.downed = me.downed;
    this.carrying = me.carry;
    if (!this.spawned) {
      this.body.x = me.x;
      this.body.y = me.y;
      this.body.z = me.z;
      this.yaw = me.yaw;
      this.pitch = me.pitch;
      this.spawned = true;
    } else if (me.downed) {
      this.body.x += (me.x - this.body.x) * 0.25;
      this.body.z += (me.z - this.body.z) * 0.25;
      this.body.y += (me.y - this.body.y) * 0.25;
    } else {
      const dx = me.x - this.body.x;
      const dz = me.z - this.body.z;
      const err = Math.hypot(dx, dz);
      if (err > 3) {
        this.body.x = me.x;
        this.body.z = me.z;
        this.body.y = me.y;
      } else if (err > 0.4) {
        this.body.x += dx * 0.12;
        this.body.z += dz * 0.12;
      }
    }
  }

  private updateLocal(dt: number): void {
    const net = this.net;
    if (!net) return;
    const canMove = this.active && !this.paused && !this.downed && !this.keypadOpen;
    const jump = this.input.consumeJump();
    const moveX = canMove ? this.input.moveX : 0;
    const moveZ = canMove ? this.input.moveZ : 0;
    const heavy = this.carrying ? (net.state.props.get(this.carrying)?.kind === 'core' ? 0.72 : 0.86) : 1;

    stepPlayer(
      this.body,
      {
        moveX,
        moveZ,
        yaw: this.yaw,
        jump: jump && canMove,
        sprint: canMove && this.input.sprint,
      },
      dt,
      this.collision,
      heavy,
    );

    const speed = Math.hypot(this.body.vx, this.body.vz);
    if (speed > 0.6 && this.body.onGround) {
      const interval = this.input.sprint ? 0.34 : 0.48;
      this.lastStep += dt * (speed / RUN_SPEED) * 1.5;
      if (this.lastStep >= interval) {
        this.lastStep = 0;
        this.audio.play(this.input.sprint ? 'footstep_run' : 'footstep', { volume: 0.55 });
      }
    } else {
      this.lastStep = 0.3;
    }
    if (this.lastGround && !this.body.onGround && this.body.vy < -1) {
      // leaving ground without jumping
    }
    if (!this.lastGround && this.body.onGround) {
      this.audio.play('land', { volume: 0.6 });
      this.shake = Math.max(this.shake, 0.12);
    }
    this.lastGround = this.body.onGround;

    if (this.active && !this.paused && !this.keypadOpen) {
      const anim = this.animState(speed);
      if (performance.now() - this.lastSend > 50) {
        this.lastSend = performance.now();
        net.sendInput({ x: this.body.x, y: this.body.y, z: this.body.z }, this.yaw, this.pitch, anim, speed, this.sequence++);
      }
    }

    if (this.target?.kind === 'revive' && this.input.interactHeld && performance.now() - this.lastReviveSend > 180) {
      this.lastReviveSend = performance.now();
      if (this.target.id) net.action({ a: 'revive', id: this.target.id });
    }

    this.target = this.findTarget();
  }

  private animState(speed: number): PlayerAnim {
    if (this.downed) return 'downed';
    if (!this.body.onGround) return this.body.vy > 0 ? 'jump' : 'fall';
    if (this.carrying) return 'carry';
    if (speed > 4.6) return 'run';
    if (speed > 0.5) return 'walk';
    return 'idle';
  }

  private syncWorld(dt: number): void {
    const net = this.net;
    if (!net) return;
    const state = net.state;

    // Doors + collision
    let signature = '';
    for (const door of FACILITY.doors) {
      const st = state.doors.get(door.id);
      const open = st ? st.open : false;
      const locked = st ? st.locked : true;
      signature += `${door.id}:${open ? 1 : 0}:${locked ? 1 : 0};`;
      this.level.setDoor(door.id, open, locked);
    }
    if (signature !== this.doorSignature) {
      this.doorSignature = signature;
      this.collision = new CollisionWorld(colliderBoxes(FACILITY, this.openDoorIds([...state.doors.values()])));
    }

    const mission = state.mission;
    if (mission) {
      this.level.setSwitches(mission.switches);
      this.level.setSockets(mission.sockets);
      const visibleCode = mission.codeKnown ? mission.code : null;
      if (visibleCode !== this.lastCode) {
        this.lastCode = visibleCode;
        this.level.setCode(visibleCode);
      }
    }

    // Dynamic props
    for (const [id, prop] of state.props) {
      let visual = this.propMeshes.get(id);
      if (!visual) {
        const built = createPropVisual(this.scene, this.lib, prop.kind, { label: prop.label });
        visual = {
          root: built.root,
          kind: prop.kind,
          target: new Vector3(prop.x, prop.y, prop.z),
          targetQ: new Quaternion(prop.qx, prop.qy, prop.qz, prop.qw),
          marker: null,
        };
        built.root.position.set(prop.x, prop.y, prop.z);
        built.root.rotationQuaternion = new Quaternion(prop.qx, prop.qy, prop.qz, prop.qw);
        this.propMeshes.set(id, visual);
        if (this.shadow) {
          built.meshes.forEach((mesh) => this.shadow?.addShadowCaster(mesh, true));
        }
        if (prop.kind === 'core') {
          const marker = createMarker(this.scene, this.lib, '#ff9a3c');
          marker.position.set(prop.x, prop.y + 1.1, prop.z);
          this.markers.set(id, marker);
          visual.marker = marker;
        }
      }
      visual.target.set(prop.x, prop.y, prop.z);
      visual.targetQ.set(prop.qx, prop.qy, prop.qz, prop.qw);
      const isMine = prop.holders > 0 && this.carrying === id;
      if (isMine) {
        visual.root.position.copyFrom(visual.target);
        visual.root.rotationQuaternion = visual.targetQ.clone();
      } else {
        visual.root.position.x += (visual.target.x - visual.root.position.x) * Math.min(1, dt * 14);
        visual.root.position.y += (visual.target.y - visual.root.position.y) * Math.min(1, dt * 14);
        visual.root.position.z += (visual.target.z - visual.root.position.z) * Math.min(1, dt * 14);
        if (!visual.root.rotationQuaternion) visual.root.rotationQuaternion = visual.targetQ.clone();
        Quaternion.SlerpToRef(visual.root.rotationQuaternion, visual.targetQ, Math.min(1, dt * 12), visual.root.rotationQuaternion);
      }
      if (visual.marker) {
        visual.marker.position.set(prop.x, prop.y + 1.15 + Math.sin(this.time * 2) * 0.12, prop.z);
        visual.marker.rotation.y += dt * 1.4;
        visual.marker.setEnabled(!prop.held && mission?.stage !== 'success');
      }
    }
    for (const [id, visual] of [...this.propMeshes]) {
      if (state.props.has(id)) continue;
      visual.root.dispose(false, true);
      visual.marker?.dispose();
      this.markers.delete(id);
      this.propMeshes.delete(id);
    }

    // Keycard pickup
    const keycard = [...state.items.values()].find((item) => item.kind === 'keycard' && !item.taken);
    if (keycard) {
      if (!this.keycardMesh) {
        this.keycardMesh = MeshBuilder.CreateBox('keycard', { width: 0.34, height: 0.03, depth: 0.22 }, this.scene);
        this.keycardMesh.material = this.lib.emissive('keycardMat', '#ffd166', 1.5);
        this.keycardMesh.isPickable = false;
        if (this.shadow) this.shadow.addShadowCaster(this.keycardMesh, true);
      }
      this.keycardMesh.position.set(keycard.x, keycard.y + Math.sin(this.time * 1.8) * 0.06, keycard.z);
      this.keycardMesh.rotation.y = this.time * 0.8;
      this.keycardMesh.setEnabled(true);
      const marker = this.markers.get('keycard') ?? createMarker(this.scene, this.lib, '#ffd166');
      marker.position.set(keycard.x, keycard.y + 0.55 + Math.sin(this.time * 2.2) * 0.08, keycard.z);
      marker.rotation.y += dt;
      marker.setEnabled(true);
      this.markers.set('keycard', marker);
    } else {
      this.keycardMesh?.setEnabled(false);
      this.markers.get('keycard')?.setEnabled(false);
    }

    // Remote explorers
    for (const player of state.players.values()) {
      if (player.id === net.myId) continue;
      let avatar = this.avatars.get(player.id);
      if (!avatar) {
        avatar = new ExplorerModel(this.scene, this.lib, player.color, (PLAYER_COLORS[player.color] as string) ?? '#39d3d9');
        this.avatars.set(player.id, avatar);
        if (this.shadow) avatar.root.getChildMeshes().forEach((mesh) => this.shadow?.addShadowCaster(mesh, true));
        this.avatarTargets.set(player.id, { x: player.x, z: player.z, speed: 0, yaw: player.yaw });
      }
      const prev = this.avatarTargets.get(player.id) ?? { x: player.x, z: player.z, speed: 0, yaw: player.yaw };
      const moved = Math.hypot(player.x - prev.x, player.z - prev.z) / Math.max(dt, 0.001);
      const speed = Math.min(8, moved * 0.6 + prev.speed * 0.4);
      this.avatarTargets.set(player.id, { x: player.x, z: player.z, speed, yaw: player.yaw });
      avatar.setPosition(player.x, player.y, player.z);
      avatar.setYaw(player.yaw);
      avatar.root.setEnabled(player.connected);
      avatar.update(dt, {
        speed,
        anim: player.anim,
        carry: Boolean(player.carry),
        downed: player.downed,
      });
    }
    for (const [id, avatar] of [...this.avatars]) {
      if (state.players.has(id)) continue;
      avatar.dispose();
      this.avatars.delete(id);
      this.avatarTargets.delete(id);
    }

    // Creatures
    const watcher = state.creatures.find((c) => c.id === 'watcher');
    const scrambler = state.creatures.find((c) => c.id === 'scrambler');
    const running = state.mission && state.mission.stage !== 'success' && state.mission.stage !== 'failed';
    this.watcher.root.setEnabled(Boolean(watcher && running));
    this.scrambler.root.setEnabled(Boolean(scrambler && running));
    if (watcher) {
      this.watcher.apply(watcher, dt);
      this.watcher.update(dt);
    }
    if (scrambler) {
      this.scrambler.apply(scrambler, dt);
      this.scrambler.update(dt);
    }
    if (state.mission?.stage === 'success') {
      this.audio.setMusic('victory');
    } else if (state.mission?.stage === 'failed') {
      this.audio.setMusic('none');
    }

    this.updateTorch();
  }

  private updateTorch(): void {
    const forward = forwardVector(this.yaw, this.pitch);
    const right = { x: Math.cos(this.yaw), z: Math.sin(this.yaw) };
    const eyeX = this.body.x;
    const eyeY = this.body.y + EYE_HEIGHT;
    const eyeZ = this.body.z;
    this.torch.position.set(
      eyeX + right.x * 0.18 + forward.x * 0.12,
      eyeY - 0.1 + forward.y * 0.12,
      eyeZ + right.z * 0.18 + forward.z * 0.12,
    );
    this.torch.direction.set(forward.x, forward.y, forward.z);
    this.torch.intensity = this.downed ? 0.4 : 2.35 + Math.sin(this.time * 30) * 0.04;
    this.fillLight.position.set(eyeX, eyeY, eyeZ);
  }

  private updateAudioAndCamera(dt: number): void {
    const speed = Math.hypot(this.body.vx, this.body.vz);
    this.shake = Math.max(0, this.shake - dt * 1.6);
    const shakeX = (Math.random() - 0.5) * this.shake * 0.055;
    const shakeY = (Math.random() - 0.5) * this.shake * 0.05;
    const bobAmount = this.body.onGround ? Math.min(1, speed / 5) : 0;
    this.stepPhase += dt * (speed > 4.6 ? 11 : 7.4);
    const bob = Math.sin(this.stepPhase) * 0.022 * bobAmount;

    this.camera.position.set(
      this.body.x + shakeX,
      this.body.y + EYE_HEIGHT + bob + shakeY,
      this.body.z,
    );
    this.camera.rotation.set(-this.pitch + shakeY * 0.4, Math.PI - this.yaw + shakeX * 0.2, Math.sin(this.stepPhase * 0.5) * 0.004 * bobAmount);

    this.fpView.update(dt, speed, Boolean(this.carrying), this.downed, false);

    const forward = forwardVector(this.yaw, this.pitch);
    this.audio.updateListener(
      { x: this.body.x, y: this.body.y + EYE_HEIGHT, z: this.body.z },
      forward,
    );

    const watcher = this.net?.state.creatures.find((c) => c.id === 'watcher');
    if (watcher && watcher.state === 'chase') {
      const d = Math.hypot(watcher.x - this.body.x, watcher.z - this.body.z);
      this.audio.setTension(Math.max(0, 1 - d / 22) + 0.3);
    } else {
      this.audio.setTension(watcher ? Math.max(0, (0.45 - watcher.alert) * 0.8) : 0);
    }

    // Only the four nearest room lights stay enabled so the flashlight always
    // gets a per-material light slot (StandardMaterial has a hard limit of 8).
    const sorted = this.level.lights
      .map((light) => ({
        light,
        dist: Math.hypot(light.position.x - this.body.x, light.position.z - this.body.z),
      }))
      .sort((a, b) => a.dist - b.dist);
    sorted.forEach((entry, index) => {
      entry.light.setEnabled(index < 4 && entry.dist < 34);
    });

    if (this.startleTimer > 0) {
      this.startleTimer -= dt;
    }
  }

  private updateHud(dt: number): void {
    if (!this.net) return;
    if (performance.now() - this.lastHud < 100) return;
    this.lastHud = performance.now();
    const state = this.net.state;
    const me = this.net.me;
    const mission = state.mission;
    const watcher = state.creatures.find((c) => c.id === 'watcher');
    const players: HudPlayer[] = [...state.players.values()]
      .filter((p) => p.connected || p.id === this.net?.myId)
      .map((p) => ({
        id: p.id,
        name: p.name,
        color: (PLAYER_COLORS[p.color] as string) ?? '#39d3d9',
        suit: p.suit,
        downed: p.downed,
        you: p.id === this.net?.myId,
        connected: p.connected,
      }));

    const netStatus = this.net.status;
    const latency = this.net.latency;
    const connection = netStatus === 'connected' ? (latency > 220 ? 'warn' : 'ok') : 'bad';
    const nearBreaker = Math.hypot(this.body.x - FACILITY.anchors.breaker.x, this.body.z - FACILITY.anchors.breaker.z) < 4.2;

    this.callbacks.onHud({
      area: areaTag(this.body.x, this.body.z),
      objective: mission ? mission.message : 'Waiting for the expedition to start',
      progress: mission?.progress ?? 0,
      stage: mission?.stage ?? 'collect',
      suit: Math.round(me?.suit ?? this.suit),
      battery: Math.round(me?.battery ?? this.battery),
      revive: Math.round(me?.revive ?? 0),
      players,
      prompt: this.target && !this.downed ? { key: 'E', label: this.target.label, sub: this.target.sub } : null,
      carrying: this.carrying,
      alert: watcher?.alert ?? 0,
      latency,
      connection,
      nearBreaker,
      switches: mission?.switches ?? [false, false, false],
      nearKeypad: this.target?.kind === 'keypad' || this.keypadOpen,
      downed: this.downed,
      codeKnown: mission?.codeKnown ?? false,
      code: mission?.code ?? '----',
      hasKeycard: me?.hasKeycard ?? false,
      fps: Math.round(this.fps),
      quality: this.settings.quality.toUpperCase(),
      missionTime: this.active ? Math.max(0, (performance.now() - this.roundStart) / 1000) : 0,
    });
    void dt;
  }

  private updateFps(dt: number): void {
    this.fpsAccum += dt;
    this.fpsFrames++;
    if (this.fpsAccum >= 1) {
      this.fps = this.fpsFrames / this.fpsAccum;
      this.fpsAccum = 0;
      this.fpsFrames = 0;
      if (this.fps < 42 && this.settings.quality !== 'low') {
        this.lowFpsTime += 1;
        if (this.lowFpsTime >= 4) {
          this.lowFpsTime = 0;
          this.adaptScale = Math.max(0.5, this.adaptScale - 0.12);
          this.engine.setHardwareScalingLevel(1 / this.adaptScale);
        }
      } else {
        this.lowFpsTime = 0;
      }
    }
    void dt;
  }

  private applyQuality(): void {
    if (!this.engine) return;
    const key = `${this.settings.quality}`;
    if (key === this.lastQualityApplied) return;
    this.lastQualityApplied = key;
    this.adaptScale = QUALITY_SCALE[this.settings.quality];
    this.engine.setHardwareScalingLevel(1 / this.adaptScale);
    if (this.glow) this.glow.isEnabled = this.settings.quality === 'high' || this.settings.quality === 'ultra';
    if (this.scene) {
      this.scene.fogDensity = this.settings.quality === 'low' ? 0.028 : 0.021;
    }
  }

  private openDoorIds(doors?: { id: string; open: boolean }[]): string[] {
    if (!doors) return FACILITY.doors.filter((door) => door.lock === 'open').map((door) => door.id);
    return doors.filter((door) => door.open).map((door) => door.id);
  }

  /* ---------------------------------------------------------------- */
  /* Interaction targeting                                             */
  /* ---------------------------------------------------------------- */

  private findTarget(): Target | null {
    const net = this.net;
    if (!net || !this.spawned || this.downed) return null;
    const forward = forwardVector(this.yaw, this.pitch);
    const flatForward = { x: Math.sin(this.yaw), z: -Math.cos(this.yaw) };
    const eye = this.camera.position;
    const candidates: Target[] = [];

    const facing = (x: number, z: number, threshold = 0.15): boolean => {
      const dx = x - eye.x;
      const dz = z - eye.z;
      const len = Math.hypot(dx, dz) || 1;
      return (dx / len) * flatForward.x + (dz / len) * flatForward.z >= threshold;
    };
    const dotScore = (x: number, z: number): number => {
      const dx = x - eye.x;
      const dz = z - eye.z;
      const len = Math.hypot(dx, dz) || 1;
      return (dx / len) * flatForward.x + (dz / len) * flatForward.z;
    };

    const mission = net.state.mission;
    if (!mission) return null;

    // Downed teammates first.
    for (const player of net.state.players.values()) {
      if (player.id === net.myId || !player.downed || !player.connected) continue;
      const d = Math.hypot(player.x - this.body.x, player.z - this.body.z);
      if (d > 3.2) continue;
      candidates.push({
        kind: 'revive',
        id: player.id,
        label: `Revive ${player.name}`,
        sub: true,
        score: 4 + dotScore(player.x, player.z) * 0.5 - d * 0.05,
      });
    }

    const carryingCore = this.carrying ? net.state.props.get(this.carrying)?.kind === 'core' : false;
    if (carryingCore && this.carrying) {
      const free = mission.sockets.findIndex((filled) => !filled);
      const socket = FACILITY.anchors.sockets[free];
      if (free >= 0 && socket) {
        const d = Math.hypot(socket.x - this.body.x, socket.z - this.body.z);
        if (d < 4.3) {
          candidates.push({ kind: 'socket', label: 'Install generator core', sub: true, score: 5 });
        }
      }
    }

    const breaker = FACILITY.anchors.breaker;
    if (Math.hypot(breaker.x - this.body.x, breaker.z - this.body.z) < 4.2 && facing(breaker.x, breaker.z, -0.2)) {
      candidates.push({
        kind: 'breaker',
        label: mission.stage === 'power' ? 'Flip the breakers (1–3)' : 'Breaker panel',
        sub: mission.stage === 'power',
        score: 3 + dotScore(breaker.x, breaker.z) * 0.5,
      });
    }

    const terminal = FACILITY.anchors.controlTerminal;
    if (Math.hypot(terminal.x - this.body.x, terminal.z - this.body.z) < 3.6 && facing(terminal.x, terminal.z, -0.1)) {
      candidates.push({
        kind: 'terminal',
        label: mission.codeKnown ? `Extraction code: ${mission.code}` : 'Read control terminal',
        sub: !mission.codeKnown,
        score: 2.6 + dotScore(terminal.x, terminal.z) * 0.4,
      });
    }

    const keypad = FACILITY.anchors.keypad;
    if (Math.hypot(keypad.x - this.body.x, keypad.z - this.body.z) < 3.8 && facing(keypad.x, keypad.z, -0.2)) {
      candidates.push({
        kind: 'keypad',
        label: mission.extractionOpen ? 'Blast door open' : mission.stage === 'extract' ? 'Enter extraction code' : 'Evac keypad',
        sub: true,
        score: 2.8 + dotScore(keypad.x, keypad.z) * 0.4,
      });
    }

    for (const item of net.state.items.values()) {
      if (item.kind !== 'keycard' || item.taken) continue;
      const d = Math.hypot(item.x - this.body.x, item.z - this.body.z);
      if (d < 3.1 && facing(item.x, item.z, 0.0)) {
        candidates.push({ kind: 'keycard', label: 'Take quarantine keycard', sub: true, score: 3 + dotScore(item.x, item.z) * 0.5 });
      }
    }

    for (const door of FACILITY.doors) {
      const state = net.state.doors.get(door.id);
      const d = Math.hypot(door.x - this.body.x, door.z - this.body.z);
      if (d > 4.3) continue;
      if (!facing(door.x, door.z, 0.05)) continue;
      const locked = state?.locked ?? door.lock !== 'open';
      const open = state?.open ?? false;
      let label = open ? `Close ${door.label}` : `Open ${door.label}`;
      if (locked) {
        label =
          door.lock === 'keycard'
            ? `${door.label} — needs keycard`
            : door.lock === 'power'
              ? `${door.label} — needs power`
              : `${door.label} — needs code`;
      }
      candidates.push({ kind: 'door', id: door.id, label, sub: locked, score: 2 + dotScore(door.x, door.z) * 0.5 - d * 0.05 });
    }

    for (const prop of net.state.props.values()) {
      if (prop.removed || prop.held) continue;
      if (prop.kind === 'core') continue;
      const d = Math.hypot(prop.x - this.body.x, prop.z - this.body.z);
      if (d > 3.4) continue;
      if (!facing(prop.x, prop.z, 0.1)) continue;
      const label = PROP_LABELS[prop.kind] ?? prop.kind;
      candidates.push({ kind: 'prop', id: prop.id, label: `Pick up ${label}`, sub: false, score: 1.4 + dotScore(prop.x, prop.z) * 0.5 - d * 0.06 });
    }

    // Heavy cores are handled separately so their label explains the co-op rule.
    for (const prop of net.state.props.values()) {
      if (prop.kind !== 'core' || prop.held) continue;
      const d = Math.hypot(prop.x - this.body.x, prop.z - this.body.z);
      if (d > 3.6) continue;
      if (!facing(prop.x, prop.z, 0.05)) continue;
      candidates.push({
        kind: 'prop',
        id: prop.id,
        label: 'Lift generator core — heavy, needs two explorers',
        sub: true,
        score: 1.6 + dotScore(prop.x, prop.z) * 0.5 - d * 0.06,
      });
    }

    candidates.sort((a, b) => b.score - a.score);
    const best = candidates[0];
    if (!best) return null;
    if (best.kind === 'door' && best.sub) {
      // Locked doors are informative but still interactable (shows a toast).
      return best;
    }
    return best;
  }

  /* ---------------------------------------------------------------- */
  /* Cleanup                                                           */
  /* ---------------------------------------------------------------- */

  dispose(): void {
    window.removeEventListener('resize', this.onResize);
    this.avatarTargets.clear();
    this.propMeshes.clear();
    this.avatars.clear();
    this.scene?.dispose();
    this.engine?.dispose();
  }
}
