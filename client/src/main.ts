import './style.css';
import { audio } from './audio';
import { InputManager } from './input';
import { Network, type ConnectionStatus, type NetworkState } from './net';
import { registerServiceWorker } from './pwa';
import { GameScene, type HudSnapshot, type ResultStats } from './scene/GameScene';
import { isTouchDevice, loadProfile, loadSettings, recordMission, saveProfile, saveSettings, addPlaytime } from './settings';
import { UI } from './ui';

const canvas = document.getElementById('render-canvas') as HTMLCanvasElement;
const uiRoot = document.getElementById('ui') as HTMLElement;
const bootScreen = document.getElementById('boot-screen') as HTMLElement;
const bootFill = document.getElementById('boot-fill') as HTMLElement;
const bootStatus = document.getElementById('boot-status') as HTMLElement;

let settings = loadSettings();
let profile = loadProfile();
let paused = false;
let sceneReady = false;

const input = new InputManager(canvas);

const ui = new UI(uiRoot, settings, profile, {
  onCreateRoom: (name, color) => {
    void createRoom(name, color);
  },
  onJoinRoom: (code, name, color) => {
    void joinRoom(code, name, color);
  },
  onLeaveRoom: () => {
    void leaveToMenu();
  },
  onReady: (ready) => network.setReady(ready),
  onStartGame: () => {
    network.start();
  },
  onSettingsChange: (next) => {
    settings = next;
    saveSettings(settings);
    audio.applySettings(settings);
    game.updateSettings(settings);
  },
  onProfileChange: (next) => {
    profile = next;
    saveProfile(profile);
    ui.setProfile(profile);
    if (network.isConnected) network.updateProfile(profile.name, profile.color);
  },
  onInteract: () => game.trigger('interact'),
  onDrop: () => game.trigger('drop'),
  onThrow: () => game.trigger('throw'),
  onBoost: () => game.trigger('boost'),
  onJump: () => input.queueJump(),
  onPause: () => setPaused(true),
  onResume: () => setPaused(false),
  onQuitToMenu: () => {
    void leaveToMenu();
  },
  onPlayAgain: () => playAgain(),
  onKeypadSubmit: (code) => game.submitKeypad(code),
  onKeypadClose: () => game.closeKeypad(),
  onFlipBreaker: (index) => game.flipBreaker(index),
  onTouchMove: (x, y) => input.setTouchMove(x, y),
  onTouchSprint: (sprint) => {
    input.touchSprint = sprint;
  },
  onUiSound: (name) => {
    audio.play(name === 'hover' ? 'ui_hover' : name === 'click' ? 'ui_click' : 'ui_error', { volume: 0.6 });
  },
  onFullscreen: () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void document.documentElement.requestFullscreen().catch(() => undefined);
  },
});

const game = new GameScene(canvas, settings, audio, input, {
  onHud: (hud: HudSnapshot) => ui.updateHud(hud),
  onToast: (text, tone) => ui.toast(text, tone),
  onKeypad: (open) => ui.showKeypad(open),
  onResult: (kind, stats) => {
    ui.showResult(kind, stats);
    if (kind === 'victory') {
      recordMission();
      addPlaytime(stats.time);
      profile = loadProfile();
      ui.setProfile(profile);
    }
    paused = false;
  },
  onPause: () => setPaused(true),
  onStartle: () => {
    ui.flashDamage();
    audio.play('scrambler_giggle', { volume: 0.8 });
  },
});

const network = new Network({
  onStatus: (status: ConnectionStatus, detail?: string) => {
    ui.setConnection(status === 'connected' ? 'ok' : 'bad', network.latency);
    if (status === 'reconnecting') ui.toast(detail ?? 'Reconnecting to Sector 09…', 'warn');
    if (status === 'closed' && ui.screen !== 'menu') {
      ui.toast(detail ?? 'Connection closed', 'danger');
      void leaveToMenu(false);
    }
  },
  onEvent: (event) => {
    game.handleEvent(event);
    if (event.type === 'mission' && /MISSION START|NEW EXPEDITION/.test(event.data)) {
      if (ui.screen === 'lobby') enterGame();
      else if (/NEW EXPEDITION/.test(event.data)) {
        ui.clearResult();
        game.startRound();
      }
    }
  },
  onSnapshot: (state: NetworkState) => {
    if (state.started && ui.screen === 'lobby') enterGame();
    if (ui.screen === 'lobby') {
      ui.setLobby([...state.players.values()], network.code, network.myId, network.hostId, state.started);
    }
  },
  onJoined: (code) => {
    ui.closeModals();
    ui.showScreen('lobby');
    audio.init(settings);
    audio.setMusic('menu');
    audio.applySettings(settings);
    history.replaceState({}, '', `/?room=${encodeURIComponent(code)}`);
  },
  onLeft: (_code, reason) => {
    if (ui.screen !== 'menu') {
      ui.showScreen('menu');
      game.setActive(false);
      ui.clearResult();
      audio.setMusic('menu');
    }
    if (reason) ui.toast(reason, 'warn');
    history.replaceState({}, '', '/');
  },
});
game.attach(network);

/* ------------------------------------------------------------------ */
/* Flow                                                                */
/* ------------------------------------------------------------------ */

function enterGame(): void {
  if (!sceneReady || ui.screen === 'game' || !network.isConnected) return;
  ui.showScreen('game');
  ui.clearResult();
  paused = false;
  game.startRound();
  audio.setMusic('explore');
  if (!isTouchDevice) {
    game.requestPointerLock();
    ui.toast('Click the view to capture your mouse · WASD to move', 'good');
  }
}

function setPaused(value: boolean): void {
  if (ui.screen !== 'game' || !game.isActive) return;
  paused = value;
  game.setPaused(value);
  ui.showPause(value);
  audio.setMusic(value ? 'none' : 'explore');
}

async function createRoom(name: string, color: number): Promise<void> {
  try {
    await network.createRoom(name, color);
    ui.clearSetupError();
    ui.closeModals();
    ui.showScreen('lobby');
    audio.setMusic('menu');
  } catch (error) {
    ui.setSetupError(describeError(error));
  }
}

async function joinRoom(code: string, name: string, color: number): Promise<void> {
  try {
    await network.joinRoom(code, name, color);
    ui.clearSetupError();
    ui.closeModals();
    ui.showScreen('lobby');
    audio.setMusic('menu');
  } catch (error) {
    ui.setSetupError(describeError(error));
  }
}

async function leaveToMenu(playSound = true): Promise<void> {
  setPaused(false);
  ui.showPause(false);
  ui.showKeypad(false);
  ui.showScreen('menu');
  ui.clearResult();
  game.setActive(false);
  paused = false;
  audio.setMusic('menu');
  if (playSound) audio.play('ui_click');
  await network.leave();
  history.replaceState({}, '', '/');
}

function playAgain(): void {
  if (!network.isConnected) return;
  if (network.myId !== network.hostId) {
    ui.toast('Only the host can relaunch the expedition', 'warn');
    return;
  }
  ui.clearResult();
  game.startRound();
  network.start();
}

function describeError(error: unknown): string {
  const text = error instanceof Error ? error.message : String(error);
  if (/not found|404/i.test(text)) return 'Room not found. Check the invite code.';
  if (/full/i.test(text)) return 'That room is already full (4 explorers max).';
  if (/ECONNREFUSED|Failed to fetch|NetworkError|websocket/i.test(text)) {
    return 'Cannot reach the game server. Is it running?';
  }
  return text || 'Connection failed.';
}

/* ------------------------------------------------------------------ */
/* Input plumbing                                                      */
/* ------------------------------------------------------------------ */

input.onAction = (action) => {
  if (ui.screen !== 'game') return;
  switch (action) {
    case 'interact':
      game.trigger('interact');
      break;
    case 'drop':
      game.trigger('drop');
      break;
    case 'throw':
      game.trigger('throw');
      break;
    case 'boost':
      game.trigger('boost');
      break;
    case 'pause':
      setPaused(!paused);
      break;
    case 'breaker1':
      game.flipBreaker(0);
      break;
    case 'breaker2':
      game.flipBreaker(1);
      break;
    case 'breaker3':
      game.flipBreaker(2);
      break;
    default:
      break;
  }
};

input.onLockChange = (locked) => {
  if (locked) return;
  if (ui.screen !== 'game' || paused || !game.isActive) return;
  if (ui.modalOpen || ui.keypadVisible) return;
  setPaused(true);
};

canvas.addEventListener('pointerdown', () => {
  if (ui.screen === 'game' && !paused && !ui.modalOpen && !isTouchDevice) game.requestPointerLock();
});

function unlockAudio(): void {
  audio.init(settings);
  audio.applySettings(settings);
  if (!audio.isReady) return;
  if (ui.screen === 'game' && game.isActive) audio.setMusic('explore');
  else audio.setMusic('menu');
}
window.addEventListener('pointerdown', unlockAudio);
window.addEventListener('keydown', unlockAudio);

document.addEventListener('visibilitychange', () => {
  if (document.hidden && ui.screen === 'game' && game.isActive && !paused) setPaused(true);
});

/* ------------------------------------------------------------------ */
/* Boot                                                                */
/* ------------------------------------------------------------------ */

async function boot(): Promise<void> {
  registerServiceWorker();
  try {
    await game.init((progress, label) => {
      bootFill.style.width = `${Math.round(progress * 100)}%`;
      bootStatus.textContent = label;
    });
    sceneReady = true;
    bootStatus.textContent = 'SIGNAL LOCKED';
    window.setTimeout(() => {
      bootScreen.classList.add('gone');
      window.setTimeout(() => bootScreen.remove(), 600);
      const params = new URLSearchParams(window.location.search);
      const room = params.get('room');
      if (room) ui.openSetup('join', room.toUpperCase());
    }, 220);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    bootStatus.textContent = 'RENDERER UNAVAILABLE';
    bootFill.style.width = '100%';
    bootFill.style.background = '#e14b45';
    const detail = document.createElement('p');
    detail.style.cssText = 'margin-top:18px;font-size:12px;color:#8b9aab;line-height:1.6;max-width:420px';
    detail.textContent = `LOST SIGNAL needs WebGL 2 to run in this browser. ${message}`;
    bootStatus.parentElement?.appendChild(detail);
  }
}

void boot();

window.addEventListener('beforeunload', () => {
  void network.leave();
});

/* Keep the lobby refreshed even when snapshots arrive before the screen swap. */
window.setInterval(() => {
  if (ui.screen === 'lobby' && network.isConnected) {
    ui.setLobby([...network.state.players.values()], network.code, network.myId, network.hostId, network.state.started);
  }
}, 1000);

export type { ResultStats };
