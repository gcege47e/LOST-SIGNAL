export type InputAction =
  | 'interact'
  | 'drop'
  | 'throw'
  | 'boost'
  | 'pause'
  | 'breaker1'
  | 'breaker2'
  | 'breaker3';

/**
 * Unified desktop + touch input. Look/movement are polled by the game loop;
 * discrete actions are delivered through the onAction callback.
 */
export class InputManager {
  private keys = new Set<string>();
  private lookX = 0;
  private lookY = 0;
  private jumpQueued = false;
  private interactDown = false;
  private touchPointers = new Map<number, { x: number; y: number }>();
  private bound = false;

  touchMoveX = 0;
  touchMoveY = 0;
  touchSprint = false;
  pointerLocked = false;
  enabled = true;
  onAction: ((action: InputAction) => void) | null = null;
  onLockChange: ((locked: boolean) => void) | null = null;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.bind();
  }

  private bind(): void {
    if (this.bound) return;
    this.bound = true;
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', this.onBlur);
    document.addEventListener('pointerlockchange', this.onPointerLockChange);
    this.canvas.addEventListener('pointermove', this.onPointerMove);
    this.canvas.addEventListener('pointerdown', this.onPointerDown);
    this.canvas.addEventListener('pointerup', this.onPointerUp);
    this.canvas.addEventListener('pointercancel', this.onPointerUp);
    this.canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  }

  private onKeyDown = (event: KeyboardEvent): void => {
    if (!this.enabled) return;
    const el = event.target as HTMLElement | null;
    const tag = el?.tagName;
    // Only swallow keys while a *visible* field is focused; a hidden setup
    // input must not steal WASD after the modal closes.
    if ((tag === 'INPUT' || tag === 'TEXTAREA') && el && el.offsetParent !== null) return;
    const code = event.code;
    if (['Space', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'ShiftLeft', 'ShiftRight'].includes(code)) {
      event.preventDefault();
    }
    if (this.keys.has(code)) return;
    this.keys.add(code);
    switch (code) {
      case 'Space':
        this.jumpQueued = true;
        break;
      case 'KeyE':
        this.interactDown = true;
        this.onAction?.('interact');
        break;
      case 'KeyG':
        this.onAction?.('drop');
        break;
      case 'KeyF':
        this.onAction?.('boost');
        break;
      case 'Escape':
        this.onAction?.('pause');
        break;
      case 'Digit1':
        this.onAction?.('breaker1');
        break;
      case 'Digit2':
        this.onAction?.('breaker2');
        break;
      case 'Digit3':
        this.onAction?.('breaker3');
        break;
      default:
        break;
    }
  };

  private onKeyUp = (event: KeyboardEvent): void => {
    this.keys.delete(event.code);
    if (event.code === 'KeyE') this.interactDown = false;
  };

  private onBlur = (): void => {
    this.keys.clear();
    this.interactDown = false;
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.lookX = 0;
    this.lookY = 0;
    this.touchPointers.clear();
  };

  private onPointerLockChange = (): void => {
    this.pointerLocked = document.pointerLockElement === this.canvas;
    this.onLockChange?.(this.pointerLocked);
  };

  private onPointerMove = (event: PointerEvent): void => {
    if (!this.enabled) return;
    if (event.pointerType === 'mouse') {
      if (!this.pointerLocked) return;
      this.lookX += event.movementX;
      this.lookY += event.movementY;
      return;
    }
    const last = this.touchPointers.get(event.pointerId);
    if (!last) return;
    this.touchPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    this.lookX += (event.clientX - last.x) * 1.15;
    this.lookY += (event.clientY - last.y) * 1.15;
  };

  private onPointerDown = (event: PointerEvent): void => {
    if (!this.enabled) return;
    if (event.pointerType === 'mouse') {
      if (this.pointerLocked && event.button === 0) this.onAction?.('throw');
      return;
    }
    this.touchPointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
  };

  private onPointerUp = (event: PointerEvent): void => {
    this.touchPointers.delete(event.pointerId);
  };

  requestLock(): void {
    if (this.pointerLocked) return;
    const result = this.canvas.requestPointerLock() as unknown as Promise<void> | undefined;
    if (result && typeof result.catch === 'function') result.catch(() => undefined);
  }

  releaseLock(): void {
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  get moveX(): number {
    let x = 0;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) x -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) x += 1;
    x += this.touchMoveX;
    return Math.max(-1, Math.min(1, x));
  }

  get moveZ(): number {
    let z = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) z += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) z -= 1;
    z += this.touchMoveY;
    return Math.max(-1, Math.min(1, z));
  }

  get sprint(): boolean {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.touchSprint;
  }

  get interactHeld(): boolean {
    return this.interactDown;
  }

  consumeLook(): { x: number; y: number } {
    const out = { x: this.lookX, y: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return out;
  }

  queueJump(): void {
    this.jumpQueued = true;
  }

  consumeJump(): boolean {
    const value = this.jumpQueued;
    this.jumpQueued = false;
    return value;
  }

  setTouchMove(x: number, y: number): void {
    this.touchMoveX = Math.max(-1, Math.min(1, x));
    this.touchMoveY = Math.max(-1, Math.min(1, y));
  }

  clear(): void {
    this.keys.clear();
    this.touchMoveX = 0;
    this.touchMoveY = 0;
    this.touchSprint = false;
    this.interactDown = false;
    this.jumpQueued = false;
    this.lookX = 0;
    this.lookY = 0;
    this.touchPointers.clear();
  }

  dispose(): void {
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    window.removeEventListener('blur', this.onBlur);
    document.removeEventListener('pointerlockchange', this.onPointerLockChange);
    this.canvas.removeEventListener('pointermove', this.onPointerMove);
    this.canvas.removeEventListener('pointerdown', this.onPointerDown);
    this.canvas.removeEventListener('pointerup', this.onPointerUp);
    this.canvas.removeEventListener('pointercancel', this.onPointerUp);
    this.bound = false;
  }
}
