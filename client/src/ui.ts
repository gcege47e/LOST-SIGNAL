import { PLAYER_COLORS, type NetPlayer } from '@lost-signal/shared';
import { isTouchDevice, randomExplorerName, type Profile, type Quality, type Settings } from './settings';
import type { HudSnapshot, ResultStats } from './scene/GameScene';

export interface UiCallbacks {
  onCreateRoom: (name: string, color: number) => void;
  onJoinRoom: (code: string, name: string, color: number) => void;
  onLeaveRoom: () => void;
  onReady: (ready: boolean) => void;
  onStartGame: () => void;
  onSettingsChange: (settings: Settings) => void;
  onProfileChange: (profile: Profile) => void;
  onInteract: () => void;
  onDrop: () => void;
  onThrow: () => void;
  onBoost: () => void;
  onJump: () => void;
  onPause: () => void;
  onResume: () => void;
  onQuitToMenu: () => void;
  onPlayAgain: () => void;
  onKeypadSubmit: (code: string) => void;
  onKeypadClose: () => void;
  onFlipBreaker: (index: number) => void;
  onTouchMove: (x: number, y: number) => void;
  onTouchSprint: (sprint: boolean) => void;
  onUiSound: (name: 'hover' | 'click' | 'error') => void;
  onFullscreen: () => void;
}

export type ScreenName = 'menu' | 'lobby' | 'game';

function h(html: string): HTMLElement {
  const template = document.createElement('template');
  template.innerHTML = html.trim();
  return template.content.firstElementChild as HTMLElement;
}

function formatTime(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

const QUALITIES: Quality[] = ['low', 'medium', 'high', 'ultra'];

export class UI {
  private menu!: HTMLElement;
  private lobby!: HTMLElement;
  private game!: HTMLElement;
  private modalHost!: HTMLElement;
  private toastHost!: HTMLElement;
  private keypadEl: HTMLElement | null = null;
  private keypadBuffer = '';
  private keypadMessage = '';
  private setupError = '';
  private pending = false;
  private currentScreen: ScreenName = 'menu';
  private touchUI: HTMLElement | null = null;
  private lobbySignature = '';
  private crewSignature = '';
  private lastPrompt = '';
  private lastSwitches = '';
  private touchSprint = false;

  // HUD refs
  private hudObjective!: HTMLElement;
  private hudProgress!: HTMLElement;
  private hudCrew!: HTMLElement;
  private hudPrompt!: HTMLElement;
  private hudArea!: HTMLElement;
  private hudSuit!: HTMLElement;
  private hudSuitValue!: HTMLElement;
  private hudBattery!: HTMLElement;
  private hudBatteryValue!: HTMLElement;
  private hudConn!: HTMLElement;
  private hudWarning!: HTMLElement;
  private hudCrosshair!: HTMLElement;
  private hudDowned!: HTMLElement;
  private hudRevive!: HTMLElement;
  private hudBreaker!: HTMLElement;
  private hudBatteryIcon!: HTMLElement;
  private hudKeycard!: HTMLElement;
  private damageFlash!: HTMLElement;
  private pauseScreen: HTMLElement | null = null;
  private resultScreen: HTMLElement | null = null;

  constructor(
    private readonly root: HTMLElement,
    private settings: Settings,
    private profile: Profile,
    private readonly callbacks: UiCallbacks,
  ) {
    this.buildMenu();
    this.buildLobby();
    this.buildGame();
    this.modalHost = h('<div class="modal-host"></div>');
    this.root.appendChild(this.modalHost);
    this.root.appendChild(this.menu);
    this.root.appendChild(this.lobby);
    this.root.appendChild(this.game);
    this.bindGlobalSounds();
    this.showScreen('menu');
    this.lobby.classList.add('hidden');
    this.game.classList.add('hidden');
    if (isTouchDevice) this.buildTouchControls();
  }

  /* ---------------------------------------------------------------- */
  /* Menu                                                              */
  /* ---------------------------------------------------------------- */

  private buildMenu(): void {
    this.menu = h(`
      <div class="screen menu-screen">
        <div class="menu-bg" style="background-image:url('/art/menu.jpg')"></div>
        <div class="menu-shade"></div>
        <div class="menu-grain"></div>
        <div class="menu-top">
          <div class="brand-mini">
            <img src="/icon.svg" alt="" />
            <span>SECTOR 09 · COOPERATIVE RESEARCH UNIT</span>
          </div>
          <div class="menu-build">BUILD 1.0.0 · ONLINE</div>
        </div>
        <div class="menu-main">
          <div class="logo-lockup">
            <img class="logo-img" src="/logo.svg" alt="LOST SIGNAL" />
            <p class="tagline">Four explorers. One signal. <em>Nobody leaves alone.</em></p>
          </div>
          <nav class="menu-actions">
            <button class="menu-btn primary" data-action="play"><span class="btn-index">01</span><span class="btn-label">Play</span><span class="btn-arrow">›</span></button>
            <button class="menu-btn" data-action="create"><span class="btn-index">02</span><span class="btn-label">Create Private Room</span><span class="btn-arrow">›</span></button>
            <button class="menu-btn" data-action="join"><span class="btn-index">03</span><span class="btn-label">Join With Code</span><span class="btn-arrow">›</span></button>
            <button class="menu-btn" data-action="customize"><span class="btn-index">04</span><span class="btn-label">Explorer Customization</span><span class="btn-arrow">›</span></button>
            <button class="menu-btn" data-action="settings"><span class="btn-index">05</span><span class="btn-label">Settings</span><span class="btn-arrow">›</span></button>
            <button class="menu-btn" data-action="credits"><span class="btn-index">06</span><span class="btn-label">Credits</span><span class="btn-arrow">›</span></button>
          </nav>
          <div class="badge-row">
            <span class="badge">2–4 players</span>
            <span class="badge">cross-platform</span>
            <span class="badge">proximity audio</span>
            <span class="badge">mission 01 · sector 09</span>
          </div>
        </div>
        <div class="menu-footer">
          <div class="signal-readout">
            <div class="signal-bars"><i></i><i></i><i></i><i></i></div>
            <span>SIGNAL DETECTED · SECTOR 09</span>
          </div>
          <div>WEB · WINDOWS · ANDROID</div>
        </div>
      </div>
    `);
    this.menu.querySelectorAll<HTMLButtonElement>('.menu-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        const action = btn.dataset.action;
        if (action === 'play') this.openSetup();
        else if (action === 'create') this.openSetup('create');
        else if (action === 'join') this.openSetup('join');
        else if (action === 'customize') this.openCustomize();
        else if (action === 'settings') this.openSettings();
        else if (action === 'credits') this.openCredits();
      });
    });
  }

  openSetup(mode: 'play' | 'create' | 'join' = 'play', prefillCode = ''): void {
    this.setupError = '';
    const modal = h(`
      <div class="modal-backdrop">
        <div class="modal">
          <button class="modal-close" data-close>×</button>
          <h2>Expedition Setup</h2>
          <p class="modal-sub">Sector 09 · 2–4 explorers</p>
          <div class="field">
            <label for="setup-name">Explorer name</label>
            <input id="setup-name" type="text" maxlength="16" value="${escapeAttr(this.profile.name)}" autocomplete="off" />
          </div>
          <div class="field">
            <label>Signal colour</label>
            <div class="color-row" data-colors>
              ${PLAYER_COLORS.map(
                (color, index) =>
                  `<button class="swatch ${index === this.profile.color ? 'selected' : ''}" style="--sw:${color}" data-color="${index}" aria-label="Colour ${index + 1}"></button>`,
              ).join('')}
            </div>
          </div>
          <div class="field">
            <label for="setup-code">Invite code (leave empty to create a room)</label>
            <input id="setup-code" class="code-input" type="text" maxlength="10" placeholder="ABC123" autocomplete="off" value="${escapeAttr(prefillCode)}" />
            <div class="field-error" data-error></div>
          </div>
          <div class="modal-actions">
            <button class="menu-btn primary" data-create><span class="btn-label">Create Private Room</span></button>
            <button class="menu-btn" data-join><span class="btn-label">Join Room</span></button>
          </div>
          <p class="help-text" style="margin-top:14px">No account needed. Your room gets a six-character invite code you can share with friends.</p>
        </div>
      </div>
    `);
    const nameInput = modal.querySelector<HTMLInputElement>('#setup-name') as HTMLInputElement;
    const codeInput = modal.querySelector<HTMLInputElement>('#setup-code') as HTMLInputElement;
    const error = modal.querySelector('[data-error]') as HTMLElement;
    let color = this.profile.color;
    modal.querySelectorAll<HTMLButtonElement>('[data-color]').forEach((swatch) => {
      swatch.addEventListener('click', () => {
        color = Number(swatch.dataset.color ?? 0);
        modal.querySelectorAll('[data-color]').forEach((s) => s.classList.remove('selected'));
        swatch.classList.add('selected');
        this.callbacks.onUiSound('click');
      });
    });
    const submit = (join: boolean): void => {
      if (this.pending) return;
      const name = nameInput.value.trim() || randomExplorerName();
      this.profile = { ...this.profile, name, color };
      this.callbacks.onProfileChange(this.profile);
      if (join) {
        const code = codeInput.value.trim().toUpperCase();
        if (code.length < 4) {
          error.textContent = 'Enter the invite code your host shared with you.';
          this.callbacks.onUiSound('error');
          return;
        }
        this.setPending(modal, true);
        this.callbacks.onJoinRoom(code, name, color);
      } else {
        this.setPending(modal, true);
        this.callbacks.onCreateRoom(name, color);
      }
    };
    (modal.querySelector('[data-create]') as HTMLButtonElement).addEventListener('click', () => submit(false));
    (modal.querySelector('[data-join]') as HTMLButtonElement).addEventListener('click', () => submit(true));
    modal.querySelector('[data-close]')?.addEventListener('click', () => this.closeModal(modal));
    modal.addEventListener('click', (event) => {
      if (event.target === modal) this.closeModal(modal);
    });
    codeInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') submit(true);
    });
    nameInput.addEventListener('keydown', (event) => {
      if (event.key === 'Enter') submit(codeInput.value.trim().length > 0);
    });
    this.openModal(modal);
    if (mode === 'join' || prefillCode) codeInput.focus();
    else nameInput.focus();
  }

  private setPending(modal: HTMLElement, pending: boolean): void {
    this.pending = pending;
    modal.querySelectorAll<HTMLButtonElement>('.menu-btn').forEach((btn) => {
      btn.disabled = pending;
    });
    const error = modal.querySelector('[data-error]');
    if (error && pending) error.textContent = 'Contacting Sector 09…';
  }

  setSetupError(message: string): void {
    this.pending = false;
    const modal = this.modalHost.querySelector('.modal');
    if (!modal) return;
    modal.querySelectorAll<HTMLButtonElement>('.menu-btn').forEach((btn) => {
      btn.disabled = false;
    });
    const error = modal.querySelector('[data-error]');
    if (error) error.textContent = message;
    this.callbacks.onUiSound('error');
  }

  clearSetupError(): void {
    this.pending = false;
  }

  private openCustomize(): void {
    const modal = h(`
      <div class="modal-backdrop">
        <div class="modal">
          <button class="modal-close" data-close>×</button>
          <h2>Explorer Profile</h2>
          <p class="modal-sub">Guest identity · stored on this device</p>
          <div class="field">
            <label for="profile-name">Name</label>
            <input id="profile-name" type="text" maxlength="16" value="${escapeAttr(this.profile.name)}" />
          </div>
          <div class="field">
            <label>Signal colour</label>
            <div class="color-row" data-colors>
              ${PLAYER_COLORS.map(
                (color, index) =>
                  `<button class="swatch ${index === this.profile.color ? 'selected' : ''}" style="--sw:${color}" data-color="${index}"></button>`,
              ).join('')}
            </div>
          </div>
          <h3>Record</h3>
          <div class="credit-line"><span>Successful extractions</span><b>${this.profile.missions}</b></div>
          <div class="credit-line"><span>Time in Sector 09</span><b>${formatTime(this.profile.playtime)}</b></div>
          <div class="modal-actions">
            <button class="menu-btn primary" data-save><span class="btn-label">Save Explorer</span></button>
          </div>
        </div>
      </div>
    `);
    let color = this.profile.color;
    modal.querySelectorAll<HTMLButtonElement>('[data-color]').forEach((swatch) => {
      swatch.addEventListener('click', () => {
        color = Number(swatch.dataset.color ?? 0);
        modal.querySelectorAll('[data-color]').forEach((s) => s.classList.remove('selected'));
        swatch.classList.add('selected');
        this.callbacks.onUiSound('click');
      });
    });
    modal.querySelector('[data-close]')?.addEventListener('click', () => this.closeModal(modal));
    modal.querySelector('[data-save]')?.addEventListener('click', () => {
      const name = (modal.querySelector('#profile-name') as HTMLInputElement).value.trim() || randomExplorerName();
      this.profile = { ...this.profile, name, color };
      this.callbacks.onProfileChange(this.profile);
      this.closeModal(modal);
      this.toast('Explorer profile saved', 'good');
    });
    modal.addEventListener('click', (event) => {
      if (event.target === modal) this.closeModal(modal);
    });
    this.openModal(modal);
  }

  private openSettings(): void {
    const modal = h(`
      <div class="modal-backdrop">
        <div class="modal">
          <button class="modal-close" data-close>×</button>
          <h2>Settings</h2>
          <p class="modal-sub">Applied instantly · saved on this device</p>
          <h3>Graphics</h3>
          <div class="setting-row">
            <label>Quality preset</label>
            <div class="seg" data-quality>
              ${QUALITIES.map((q) => `<button data-q="${q}" class="${this.settings.quality === q ? 'active' : ''}">${q.toUpperCase()}</button>`).join('')}
            </div>
          </div>
          <div class="setting-row">
            <label>Field of view</label>
            <input type="range" min="0.85" max="1.4" step="0.01" data-setting="fov" value="${this.settings.fov}" />
            <output>${Math.round(((this.settings.fov - 0.75) / 0.9) * 100)}%</output>
          </div>
          <div class="setting-row">
            <label>Fullscreen</label>
            <button class="menu-btn small ghost" data-fullscreen><span class="btn-label">Toggle</span></button>
          </div>
          <h3>Controls</h3>
          <div class="setting-row">
            <label>Mouse sensitivity</label>
            <input type="range" min="0.001" max="0.006" step="0.0002" data-setting="sensitivity" value="${this.settings.sensitivity}" />
            <output>${(this.settings.sensitivity * 1000).toFixed(1)}</output>
          </div>
          <div class="setting-row">
            <label>Touch sensitivity</label>
            <input type="range" min="0.002" max="0.009" step="0.0002" data-setting="mobileSensitivity" value="${this.settings.mobileSensitivity}" />
            <output>${(this.settings.mobileSensitivity * 1000).toFixed(1)}</output>
          </div>
          <h3>Audio</h3>
          <div class="setting-row">
            <label>Master volume</label>
            <input type="range" min="0" max="1" step="0.05" data-setting="master" value="${this.settings.master}" />
            <output>${Math.round(this.settings.master * 100)}</output>
          </div>
          <div class="setting-row">
            <label>Music volume</label>
            <input type="range" min="0" max="1" step="0.05" data-setting="music" value="${this.settings.music}" />
            <output>${Math.round(this.settings.music * 100)}</output>
          </div>
          <div class="setting-row">
            <label>Effects volume</label>
            <input type="range" min="0" max="1" step="0.05" data-setting="sfx" value="${this.settings.sfx}" />
            <output>${Math.round(this.settings.sfx * 100)}</output>
          </div>
          <h3>Interface</h3>
          <div class="setting-row">
            <label>Show performance</label>
            <div class="seg" data-fps>
              <button data-fps-value="0" class="${!this.settings.showFps ? 'active' : ''}">OFF</button>
              <button data-fps-value="1" class="${this.settings.showFps ? 'active' : ''}">ON</button>
            </div>
          </div>
          <div class="setting-row">
            <label>Language</label>
            <span class="badge">ENGLISH</span>
          </div>
          <div class="modal-actions">
            <button class="menu-btn ghost" data-reset><span class="btn-label">Reset Defaults</span></button>
          </div>
          <h3>Controls Reference</h3>
          <div class="key-grid">
            <kbd>W A S D</kbd><span>Move</span>
            <kbd>Mouse</kbd><span>Look</span>
            <kbd>Shift</kbd><span>Sprint</span>
            <kbd>Space</kbd><span>Jump</span>
            <kbd>E</kbd><span>Interact / hold to revive</span>
            <kbd>G</kbd><span>Drop carried object</span>
            <kbd>LMB</kbd><span>Throw / interact</span>
            <kbd>F</kbd><span>Flashlight flare (repels the Watcher)</span>
            <kbd>1 2 3</kbd><span>Flip breakers</span>
            <kbd>Esc</kbd><span>Pause</span>
          </div>
        </div>
      </div>
    `);
    modal.querySelector('[data-close]')?.addEventListener('click', () => this.closeModal(modal));
    modal.addEventListener('click', (event) => {
      if (event.target === modal) this.closeModal(modal);
    });
    modal.querySelectorAll<HTMLButtonElement>('[data-q]').forEach((btn) => {
      btn.addEventListener('click', () => {
        modal.querySelectorAll('[data-q]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.updateSetting({ quality: btn.dataset.q as Quality });
      });
    });
    modal.querySelectorAll<HTMLInputElement>('[data-setting]').forEach((input) => {
      input.addEventListener('input', () => {
        const key = input.dataset.setting as keyof Settings;
        const value = Number(input.value);
        const output = input.parentElement?.querySelector('output');
        if (output) {
          output.textContent =
            key === 'fov'
              ? `${Math.round(((value - 0.75) / 0.9) * 100)}%`
              : key === 'sensitivity' || key === 'mobileSensitivity'
                ? (value * 1000).toFixed(1)
                : String(Math.round(value * 100));
        }
        this.updateSetting({ [key]: value } as Partial<Settings>);
      });
    });
    modal.querySelectorAll<HTMLButtonElement>('[data-fps-value]').forEach((btn) => {
      btn.addEventListener('click', () => {
        modal.querySelectorAll('[data-fps-value]').forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        this.updateSetting({ showFps: btn.dataset.fpsValue === '1' });
      });
    });
    modal.querySelector('[data-fullscreen]')?.addEventListener('click', () => this.callbacks.onFullscreen());
    modal.querySelector('[data-reset]')?.addEventListener('click', () => {
      this.updateSetting({
        master: 0.85,
        music: 0.4,
        sfx: 0.8,
        sensitivity: 0.0026,
        mobileSensitivity: 0.0042,
        fov: 1.12,
        showFps: false,
      });
      this.closeModal(modal);
      this.toast('Settings restored to defaults');
    });
    this.openModal(modal);
  }

  private updateSetting(patch: Partial<Settings>): void {
    this.settings = { ...this.settings, ...patch };
    this.callbacks.onSettingsChange(this.settings);
    this.callbacks.onUiSound('click');
  }

  private openCredits(): void {
    const modal = h(`
      <div class="modal-backdrop">
        <div class="modal">
          <button class="modal-close" data-close>×</button>
          <h2>Credits</h2>
          <p class="modal-sub">LOST SIGNAL · Sector 09</p>
          <div class="credit-line"><span>Game direction & production</span><b>LOST SIGNAL Studio</b></div>
          <div class="credit-line"><span>Engine & rendering</span><b>Babylon.js</b></div>
          <div class="credit-line"><span>Multiplayer</span><b>Colyseus + WebSocket</b></div>
          <div class="credit-line"><span>Physics</span><b>Rapier 3D</b></div>
          <div class="credit-line"><span>Creature design</span><b>The Watcher · The Scrambler</b></div>
          <div class="credit-line"><span>Audio</span><b>Original procedural synthesis</b></div>
          <div class="credit-line"><span>Art</span><b>Original low-poly models &amp; generated key art</b></div>
          <h3>Originality</h3>
          <p class="help-text">
            All characters, environments, creatures, sounds, code and branding in LOST SIGNAL are original.
            No assets, music or characters from other games are used.
          </p>
          <div class="modal-actions">
            <button class="menu-btn primary" data-close-btn><span class="btn-label">Back</span></button>
          </div>
        </div>
      </div>
    `);
    modal.querySelector('[data-close]')?.addEventListener('click', () => this.closeModal(modal));
    modal.querySelector('[data-close-btn]')?.addEventListener('click', () => this.closeModal(modal));
    modal.addEventListener('click', (event) => {
      if (event.target === modal) this.closeModal(modal);
    });
    this.openModal(modal);
  }

  private openModal(modal: HTMLElement): void {
    this.closeAllModals();
    this.modalHost.appendChild(modal);
  }

  private closeModal(modal: HTMLElement): void {
    modal.remove();
    this.pending = false;
  }

  private closeAllModals(): void {
    this.modalHost.innerHTML = '';
    this.pending = false;
  }

  closeModals(): void {
    this.closeAllModals();
  }

  /* ---------------------------------------------------------------- */
  /* Lobby                                                             */
  /* ---------------------------------------------------------------- */

  private buildLobby(): void {
    this.lobby = h(`
      <div class="screen lobby-screen hidden">
        <div class="lobby-wrap">
          <div class="lobby-head">
            <img class="lobby-logo" src="/logo.svg" alt="LOST SIGNAL" />
            <div class="room-code-block">
              <span class="label">Invite code</span>
              <div class="room-code" data-code>------</div>
              <button class="copy-btn" data-copy>Copy invite link</button>
            </div>
          </div>
          <div class="lobby-grid" data-grid></div>
          <div class="invite-hint">
            Share the code or invite link with your friends. Up to four explorers can join this room.
            <span data-invite-url></span>
          </div>
          <div class="lobby-foot">
            <div class="lobby-status" data-status>Waiting for explorers…</div>
            <div class="lobby-actions">
              <button class="menu-btn ghost" data-leave><span class="btn-label">Leave</span></button>
              <button class="menu-btn" data-ready><span class="btn-label">Ready Up</span></button>
              <button class="menu-btn primary" data-start><span class="btn-label">Start Expedition</span></button>
            </div>
          </div>
        </div>
      </div>
    `);
    this.lobby.querySelector('[data-copy]')?.addEventListener('click', () => {
      const code = this.lobby.querySelector('[data-code]')?.textContent ?? '';
      const link = `${window.location.origin}/?room=${encodeURIComponent(code)}`;
      void navigator.clipboard
        ?.writeText(`Join my LOST SIGNAL expedition: ${link} (code ${code})`)
        .then(() => this.toast('Invite link copied to clipboard', 'good'))
        .catch(() => this.toast(`Invite code: ${code}`, 'good'));
    });
    this.lobby.querySelector('[data-leave]')?.addEventListener('click', () => this.callbacks.onLeaveRoom());
    this.lobby.querySelector('[data-ready]')?.addEventListener('click', () => {
      const btn = this.lobby.querySelector('[data-ready]') as HTMLButtonElement;
      const next = btn.dataset.ready !== '1';
      btn.dataset.ready = next ? '1' : '0';
      btn.classList.toggle('primary', next);
      this.callbacks.onReady(next);
    });
    this.lobby.querySelector('[data-start]')?.addEventListener('click', () => {
      this.callbacks.onStartGame();
    });
  }

  setLobby(players: NetPlayer[], code: string, myId: string, hostId: string, started: boolean): void {
    const signature = `${code}|${started}|${players.map((p) => `${p.id}:${p.name}:${p.color}:${p.ready}:${p.host}:${p.connected}`).join(',')}`;
    if (signature === this.lobbySignature) return;
    this.lobbySignature = signature;
    const codeEl = this.lobby.querySelector('[data-code]');
    if (codeEl) codeEl.textContent = code || '------';
    const urlEl = this.lobby.querySelector('[data-invite-url]');
    if (urlEl) urlEl.textContent = code ? `Invite link: ${window.location.origin}/?room=${code}` : '';

    const grid = this.lobby.querySelector('[data-grid]');
    if (grid) {
      grid.innerHTML = players
        .map((player, index) => {
          const color = PLAYER_COLORS[player.color] ?? PLAYER_COLORS[0];
          return `
            <div class="pcard ${player.ready ? 'ready' : ''}" style="--pc:${color};animation-delay:${index * 0.05}s">
              <div class="pcard-avatar"><span>0${index + 1}</span></div>
              <div class="pcard-info">
                <strong>${escapeHtml(player.name)}${player.id === myId ? ' (you)' : ''}</strong>
                <small>${player.host ? 'HOST' : 'EXPLORER'} · ${player.connected ? 'CONNECTED' : 'RECONNECTING'}</small>
              </div>
              <div class="pcard-ready ${player.ready ? '' : 'off'}">${player.ready ? 'READY' : 'WAIT'}</div>
              ${player.host ? '<div class="host-crown">LEAD</div>' : ''}
            </div>
          `;
        })
        .join('');
      for (let i = players.length; i < 4; i++) {
        grid.insertAdjacentHTML('beforeend', `<div class="pcard empty">SLOT 0${i + 1} · OPEN</div>`);
      }
    }
    const status = this.lobby.querySelector('[data-status]');
    const me = players.find((p) => p.id === myId);
    const readyCount = players.filter((p) => p.ready).length;
    if (status) {
      status.textContent = started
        ? 'Expedition in progress — your team is inside Sector 09.'
        : `${players.length}/4 explorers · ${readyCount} ready · share the code to invite friends`;
    }
    const startBtn = this.lobby.querySelector('[data-start]') as HTMLButtonElement | null;
    if (startBtn) {
      const isHost = myId === hostId;
      startBtn.disabled = !isHost;
      startBtn.querySelector('.btn-label')!.textContent = isHost
        ? players.length > 1
          ? 'Start Expedition'
          : 'Start Solo Test'
        : 'Waiting For Host';
    }
    const readyBtn = this.lobby.querySelector('[data-ready]') as HTMLButtonElement | null;
    if (readyBtn) {
      readyBtn.dataset.ready = me?.ready ? '1' : '0';
      readyBtn.classList.toggle('primary', Boolean(me?.ready));
      readyBtn.querySelector('.btn-label')!.textContent = me?.ready ? 'Ready ✓' : 'Ready Up';
    }
  }

  /* ---------------------------------------------------------------- */
  /* HUD                                                               */
  /* ---------------------------------------------------------------- */

  private buildGame(): void {
    this.game = h(`
      <div class="screen hud hidden">
        <div class="hud-vignette"></div>
        <div class="hud-grain"></div>
        <div class="hud-top-left">
          <div class="objective-panel">
            <span class="obj-label">Mission objective</span>
            <div class="obj-text" data-objective>Restore the facility</div>
            <div class="obj-bar"><span data-progress style="width:0%"></span></div>
          </div>
        </div>
        <div class="hud-top-right">
          <div class="crew-panel" data-crew></div>
          <div class="conn" data-conn data-state="ok"><i></i><span data-latency>-- MS</span></div>
        </div>
        <div class="crosshair" data-crosshair></div>
        <div class="interact-prompt hidden" data-prompt><kbd>E</kbd><span data-prompt-label>Pick up</span></div>
        <div class="creature-warning" data-warning>Signal anomaly detected</div>
        <div class="hud-bottom-left">
          <div class="area-name" data-area>SECTOR 09</div>
          <div class="vitals">
            <div class="vital"><span>SUIT</span><div class="bar suit"><i data-suit style="width:100%"></i></div><b data-suit-value>100</b></div>
            <div class="vital"><span>LIGHT</span><div class="bar light"><i data-battery style="width:100%"></i></div><b data-battery-value>100</b></div>
          </div>
          <div class="badge-row" data-keycard style="display:none"><span class="badge">QUARANTINE KEYCARD</span></div>
        </div>
        <div class="hud-bottom-right">
          <div><kbd>LMB</kbd> throw · <kbd>G</kbd> drop · <kbd>F</kbd> flare</div>
          <div data-perf></div>
        </div>
        <div class="toasts" data-toasts></div>
        <div class="damage-flash" data-flash></div>
        <div class="breaker-panel hidden" data-breaker>
          <span class="bp-title">Auxiliary power · flip all three</span>
          <div class="breaker-switches">
            <button class="breaker-switch" data-bs="0">01</button>
            <button class="breaker-switch" data-bs="1">02</button>
            <button class="breaker-switch" data-bs="2">03</button>
          </div>
        </div>
        <div class="downed-overlay hidden" data-downed>
          <h2>Signal Lost</h2>
          <p>You are down. A teammate can revive you — hold E.</p>
          <div class="revive-bar"><i data-revive style="width:0%"></i></div>
        </div>
      </div>
    `);
    this.hudObjective = this.game.querySelector('[data-objective]') as HTMLElement;
    this.hudProgress = this.game.querySelector('[data-progress]') as HTMLElement;
    this.hudCrew = this.game.querySelector('[data-crew]') as HTMLElement;
    this.hudPrompt = this.game.querySelector('[data-prompt]') as HTMLElement;
    this.hudArea = this.game.querySelector('[data-area]') as HTMLElement;
    this.hudSuit = this.game.querySelector('[data-suit]') as HTMLElement;
    this.hudSuitValue = this.game.querySelector('[data-suit-value]') as HTMLElement;
    this.hudBattery = this.game.querySelector('[data-battery]') as HTMLElement;
    this.hudBatteryValue = this.game.querySelector('[data-battery-value]') as HTMLElement;
    this.hudConn = this.game.querySelector('[data-conn]') as HTMLElement;
    this.hudWarning = this.game.querySelector('[data-warning]') as HTMLElement;
    this.hudCrosshair = this.game.querySelector('[data-crosshair]') as HTMLElement;
    this.hudDowned = this.game.querySelector('[data-downed]') as HTMLElement;
    this.hudRevive = this.game.querySelector('[data-revive]') as HTMLElement;
    this.hudBreaker = this.game.querySelector('[data-breaker]') as HTMLElement;
    this.hudKeycard = this.game.querySelector('[data-keycard]') as HTMLElement;
    this.damageFlash = this.game.querySelector('[data-flash]') as HTMLElement;
    this.hudBatteryIcon = this.game.querySelector('[data-battery-value]') as HTMLElement;
    this.toastHost = this.game.querySelector('[data-toasts]') as HTMLElement;

    this.game.querySelectorAll<HTMLButtonElement>('[data-bs]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.callbacks.onFlipBreaker(Number(btn.dataset.bs ?? 0));
      });
    });
  }

  updateHud(hud: HudSnapshot): void {
    this.hudObjective.textContent = hud.objective;
    this.hudProgress.style.width = `${Math.round(hud.progress * 100)}%`;
    this.hudArea.textContent = hud.area;
    this.hudSuit.style.width = `${hud.suit}%`;
    this.hudSuitValue.textContent = String(hud.suit);
    this.hudBattery.style.width = `${hud.battery}%`;
    this.hudBatteryValue.textContent = String(hud.battery);
    this.hudKeycard.style.display = hud.hasKeycard ? '' : 'none';
    this.hudConn.dataset.state = hud.connection;
    const latencyEl = this.hudConn.querySelector('[data-latency]');
    if (latencyEl) latencyEl.textContent = `${hud.latency} MS`;
    this.hudWarning.classList.toggle('on', hud.alert > 0.55);
    this.hudDowned.classList.toggle('hidden', !hud.downed);
    this.hudRevive.style.width = `${hud.revive ?? 0}%`;
    this.hudBreaker.classList.toggle('hidden', !hud.nearBreaker);
    const switchSig = hud.switches.map((s) => (s ? 1 : 0)).join('');
    if (switchSig !== this.lastSwitches) {
      this.lastSwitches = switchSig;
      this.game.querySelectorAll<HTMLButtonElement>('[data-bs]').forEach((btn, index) => {
        btn.classList.toggle('on', Boolean(hud.switches[index]));
      });
    }
    const perf = this.game.querySelector('[data-perf]');
    if (perf) perf.textContent = this.settings.showFps ? `${hud.fps} FPS · ${hud.quality}` : '';

    const crewSig = hud.players.map((p) => `${p.id}:${p.name}:${p.suit}:${p.downed}:${p.you}`).join(',');
    if (crewSig !== this.crewSignature) {
      this.crewSignature = crewSig;
      this.hudCrew.innerHTML = hud.players
        .map(
          (p) => `
          <div class="crew-member ${p.downed ? 'downed' : ''} ${p.you ? 'you' : ''}" style="--pc:${p.color}">
            <span class="cm-name">${escapeHtml(p.name)}</span>
            <span class="cm-bar"><i style="width:${Math.max(0, Math.min(100, p.suit))}%"></i></span>
          </div>`,
        )
        .join('');
    }

    const promptSig = hud.prompt ? `${hud.prompt.key}:${hud.prompt.label}` : '';
    if (promptSig !== this.lastPrompt) {
      this.lastPrompt = promptSig;
      this.hudPrompt.classList.toggle('hidden', !hud.prompt);
      this.hudCrosshair.classList.toggle('active', Boolean(hud.prompt));
      if (hud.prompt) {
        this.hudPrompt.querySelector('kbd')!.textContent = hud.prompt.key;
        this.hudPrompt.querySelector('[data-prompt-label]')!.textContent = hud.prompt.label;
        this.hudPrompt.classList.toggle('sub', hud.prompt.sub);
      }
    }
  }

  /* ---------------------------------------------------------------- */
  /* Overlays                                                          */
  /* ---------------------------------------------------------------- */

  showPause(visible: boolean): void {
    if (!visible) {
      this.pauseScreen?.remove();
      this.pauseScreen = null;
      return;
    }
    if (this.pauseScreen) return;
    const pause = h(`
      <div class="overlay-screen">
        <div class="pause-card">
          <h2>Paused</h2>
          <p class="sub">Sector 09 · connection maintained</p>
          <button class="menu-btn primary" data-resume><span class="btn-label">Resume Expedition</span><span class="btn-arrow">›</span></button>
          <button class="menu-btn" data-settings><span class="btn-label">Settings</span><span class="btn-arrow">›</span></button>
          <button class="menu-btn" data-controls><span class="btn-label">Controls</span><span class="btn-arrow">›</span></button>
          <button class="menu-btn danger" data-leave><span class="btn-label">Leave Expedition</span><span class="btn-arrow">›</span></button>
          <p class="help-text" style="margin-top:12px">Tip: the Watcher notices sprinting and flashlight flares. Walk to stay quiet.</p>
        </div>
      </div>
    `);
    pause.querySelector('[data-resume]')?.addEventListener('click', () => this.callbacks.onResume());
    pause.querySelector('[data-leave]')?.addEventListener('click', () => this.callbacks.onQuitToMenu());
    pause.querySelector('[data-settings]')?.addEventListener('click', () => this.openSettings());
    pause.querySelector('[data-controls]')?.addEventListener('click', () => this.openSettings());
    this.root.appendChild(pause);
    this.pauseScreen = pause;
  }

  showResult(kind: 'victory' | 'failed', stats: ResultStats): void {
    this.pauseScreen?.remove();
    this.pauseScreen = null;
    this.resultScreen?.remove();
    const win = kind === 'victory';
    const result = h(`
      <div class="screen overlay-screen result-screen ${win ? 'win' : 'lose'}">
        <div class="result-card">
          <div class="result-eyebrow">${win ? 'SIGNAL RECOVERED' : 'SIGNAL LOST'}</div>
          <h2>${win ? 'Extraction Complete' : 'Expedition Failed'}</h2>
          <p class="sub">${win ? 'All living explorers reached the pad.' : 'All explorers are down. Sector 09 keeps its secret.'}</p>
          <div class="result-stats">
            <div class="result-stat"><span>Mission time</span><b>${formatTime(stats.time)}</b></div>
            <div class="result-stat"><span>Cores installed</span><b>${stats.cores}/3</b></div>
            <div class="result-stat"><span>Team size</span><b>${stats.players}</b></div>
            <div class="result-stat"><span>Code found</span><b>${stats.codeKnown ? 'YES' : 'NO'}</b></div>
          </div>
          <button class="menu-btn primary" data-again><span class="btn-label">Play Again</span><span class="btn-arrow">›</span></button>
          <button class="menu-btn" data-menu><span class="btn-label">Return To Lobby</span><span class="btn-arrow">›</span></button>
          <p class="help-text" style="margin-top:10px">The host can relaunch the expedition for everyone.</p>
        </div>
      </div>
    `);
    result.querySelector('[data-again]')?.addEventListener('click', () => {
      this.resultScreen?.remove();
      this.resultScreen = null;
      this.callbacks.onPlayAgain();
    });
    result.querySelector('[data-menu]')?.addEventListener('click', () => {
      this.resultScreen?.remove();
      this.resultScreen = null;
      this.callbacks.onQuitToMenu();
    });
    this.root.appendChild(result);
    this.resultScreen = result;
  }

  clearResult(): void {
    this.resultScreen?.remove();
    this.resultScreen = null;
  }

  showKeypad(visible: boolean): void {
    this.keypadEl?.remove();
    this.keypadEl = null;
    if (!visible) return;
    this.keypadBuffer = '';
    this.keypadMessage = '';
    const panel = h(`
      <div class="keypad-panel">
        <span class="kp-title">Evacuation keypad</span>
        <div class="keypad-display" data-display>----</div>
        <div class="field-error" data-keypad-error style="min-height:14px;margin:0"></div>
        <div class="keypad-grid">
          ${[1, 2, 3, 4, 5, 6, 7, 8, 9].map((n) => `<button data-key="${n}">${n}</button>`).join('')}
          <button data-key="clear">C</button>
          <button data-key="0">0</button>
          <button data-key="close">×</button>
        </div>
        <div class="keypad-actions">
          <button data-key="submit">OPEN BLAST DOOR</button>
        </div>
      </div>
    `);
    panel.querySelectorAll<HTMLButtonElement>('[data-key]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const key = btn.dataset.key ?? '';
        this.callbacks.onUiSound('click');
        if (key === 'close') {
          this.callbacks.onKeypadClose();
          return;
        }
        if (key === 'clear') {
          this.keypadBuffer = '';
        } else if (key === 'submit') {
          if (this.keypadBuffer.length === 4) this.callbacks.onKeypadSubmit(this.keypadBuffer);
          else this.setKeypadMessage('Enter all four digits.');
          return;
        } else if (this.keypadBuffer.length < 4) {
          this.keypadBuffer += key;
        }
        const display = panel.querySelector('[data-display]');
        if (display) display.textContent = this.keypadBuffer.padEnd(4, '·');
      });
    });
    this.game.appendChild(panel);
    this.keypadEl = panel;
    const display = panel.querySelector('[data-display]');
    if (display) display.textContent = '····';
  }

  setKeypadMessage(message: string): void {
    this.keypadMessage = message;
    const error = this.keypadEl?.querySelector('[data-keypad-error]');
    if (error) error.textContent = message;
    if (message) this.callbacks.onUiSound('error');
  }

  setConnection(status: string, latency: number): void {
    if (!this.hudConn) return;
    this.hudConn.dataset.state = status === 'connected' ? (latency > 220 ? 'warn' : 'ok') : 'bad';
    const el = this.hudConn.querySelector('[data-latency]');
    if (el) el.textContent = status === 'connected' ? `${latency} MS` : status.toUpperCase();
  }

  toast(text: string, tone: 'good' | 'warn' | 'danger' = 'warn'): void {
    if (!this.toastHost) return;
    const el = h(`<div class="toast ${tone === 'good' ? 'good' : tone === 'danger' ? 'danger' : 'warn'}">${escapeHtml(text)}</div>`);
    this.toastHost.appendChild(el);
    while (this.toastHost.children.length > 4) this.toastHost.firstElementChild?.remove();
    window.setTimeout(() => el.remove(), 4200);
  }

  flashDamage(): void {
    this.damageFlash.classList.add('on');
    window.setTimeout(() => this.damageFlash.classList.remove('on'), 110);
  }

  /* ---------------------------------------------------------------- */
  /* Screens                                                           */
  /* ---------------------------------------------------------------- */

  showScreen(name: ScreenName): void {
    this.currentScreen = name;
    this.menu.classList.toggle('hidden', name !== 'menu');
    this.lobby.classList.toggle('hidden', name !== 'lobby');
    this.game.classList.toggle('hidden', name !== 'game');
    this.touchUI?.classList.toggle('hidden', name !== 'game');
    if (name !== 'game') {
      this.pauseScreen?.remove();
      this.pauseScreen = null;
    }
    if (name === 'menu') this.closeAllModals();
    if (name !== 'lobby') this.lobbySignature = '';
  }

  get screen(): ScreenName {
    return this.currentScreen;
  }

  setProfile(profile: Profile): void {
    this.profile = profile;
  }

  get modalOpen(): boolean {
    return this.modalHost.children.length > 0;
  }

  get keypadVisible(): boolean {
    return Boolean(this.keypadEl);
  }

  /* ---------------------------------------------------------------- */
  /* Touch controls                                                    */
  /* ---------------------------------------------------------------- */

  private buildTouchControls(): void {
    const ui = h(`
      <div class="touch-ui hidden">
        <button class="touch-pause" data-touch-pause aria-label="Pause">II</button>
        <div class="stick-zone" data-stick>
          <div class="stick-base"><div class="stick-knob" data-knob></div></div>
        </div>
        <div class="touch-buttons">
          <button class="touch-btn" data-touch="sprint">RUN</button>
          <button class="touch-btn" data-touch="jump">JUMP</button>
          <button class="touch-btn" data-touch="interact">USE</button>
          <button class="touch-btn" data-touch="throw">THROW</button>
          <button class="touch-btn" data-touch="drop">DROP</button>
          <button class="touch-btn" data-touch="boost">FLARE</button>
        </div>
      </div>
    `);
    this.root.appendChild(ui);
    this.touchUI = ui;

    const stick = ui.querySelector('[data-stick]') as HTMLElement;
    const knob = ui.querySelector('[data-knob]') as HTMLElement;
    let pointerId: number | null = null;
    const reset = (): void => {
      pointerId = null;
      knob.style.transform = '';
      this.callbacks.onTouchMove(0, 0);
    };
    const move = (event: PointerEvent): void => {
      const rect = stick.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const radius = rect.width * 0.32;
      let dx = event.clientX - cx;
      let dy = event.clientY - cy;
      const len = Math.hypot(dx, dy);
      if (len > radius) {
        dx = (dx / len) * radius;
        dy = (dy / len) * radius;
      }
      knob.style.transform = `translate(${dx}px, ${dy}px)`;
      this.callbacks.onTouchMove(dx / radius, -dy / radius);
    };
    stick.addEventListener('pointerdown', (event) => {
      pointerId = event.pointerId;
      stick.setPointerCapture(event.pointerId);
      move(event);
    });
    stick.addEventListener('pointermove', (event) => {
      if (pointerId === event.pointerId) move(event);
    });
    stick.addEventListener('pointerup', (event) => {
      if (pointerId === event.pointerId) reset();
    });
    stick.addEventListener('pointercancel', reset);
    // Safety net: if the browser cancels the gesture without firing on the
    // stick (tab switch, incoming call, focus loss), still release movement.
    window.addEventListener('blur', reset);
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) reset();
    });

    ui.querySelector('[data-touch-pause]')?.addEventListener('click', () => this.callbacks.onPause());
    ui.querySelectorAll<HTMLButtonElement>('[data-touch]').forEach((btn) => {
      const action = btn.dataset.touch;
      if (action === 'sprint') {
        btn.addEventListener('click', () => {
          this.touchSprint = !this.touchSprint;
          btn.classList.toggle('active', this.touchSprint);
          this.callbacks.onTouchSprint(this.touchSprint);
        });
        return;
      }
      btn.addEventListener('pointerdown', (event) => {
        event.preventDefault();
        if (action === 'jump') this.callbacks.onJump();
        else if (action === 'interact') this.callbacks.onInteract();
        else if (action === 'throw') this.callbacks.onThrow();
        else if (action === 'drop') this.callbacks.onDrop();
        else if (action === 'boost') this.callbacks.onBoost();
        btn.classList.add('active');
      });
      btn.addEventListener('pointerup', () => btn.classList.remove('active'));
      btn.addEventListener('pointercancel', () => btn.classList.remove('active'));
    });
  }

  /* ---------------------------------------------------------------- */

  private bindGlobalSounds(): void {
    this.root.addEventListener('pointerover', (event) => {
      const target = event.target as HTMLElement;
      if (target.closest('.menu-btn, .copy-btn, .swatch, .breaker-switch, .touch-btn')) {
        this.callbacks.onUiSound('hover');
      }
    });
    this.root.addEventListener('click', (event) => {
      const target = event.target as HTMLElement;
      if (target.closest('.menu-btn, .copy-btn, .swatch, .breaker-switch, .touch-btn, .keypad-grid button')) {
        this.callbacks.onUiSound('click');
      }
    });
  }
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeAttr(value: string): string {
  return escapeHtml(value).replace(/'/g, '&#39;');
}
