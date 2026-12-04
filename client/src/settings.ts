import { PLAYER_COLORS, sanitizeColor, sanitizeName } from '@lost-signal/shared';

export type Quality = 'low' | 'medium' | 'high' | 'ultra';

export interface Settings {
  master: number;
  music: number;
  sfx: number;
  sensitivity: number;
  mobileSensitivity: number;
  quality: Quality;
  fov: number;
  showFps: boolean;
  language: 'en';
}

export interface Profile {
  name: string;
  color: number;
  missions: number;
  playtime: number;
}

const SETTINGS_KEY = 'lost-signal.settings.v1';
const PROFILE_KEY = 'lost-signal.profile.v1';

const isTouch = typeof window !== 'undefined' && ('ontouchstart' in window || navigator.maxTouchPoints > 0);

export const DEFAULT_SETTINGS: Settings = {
  master: 0.85,
  music: 0.4,
  sfx: 0.8,
  sensitivity: 0.0026,
  mobileSensitivity: 0.0042,
  quality: 'medium',
  fov: 1.12,
  showFps: false,
  language: 'en',
};

export function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<Settings>;
    return { ...DEFAULT_SETTINGS, ...parsed };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: Settings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    /* Storage may be unavailable in private mode. */
  }
}

export function loadProfile(): Profile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return { name: randomExplorerName(), color: 0, missions: 0, playtime: 0 };
    const parsed = JSON.parse(raw) as Partial<Profile>;
    return {
      name: sanitizeName(parsed.name),
      color: sanitizeColor(parsed.color),
      missions: Number(parsed.missions) || 0,
      playtime: Number(parsed.playtime) || 0,
    };
  } catch {
    return { name: randomExplorerName(), color: 0, missions: 0, playtime: 0 };
  }
}

export function saveProfile(profile: Profile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    /* ignore */
  }
}

export function recordMission(): void {
  const profile = loadProfile();
  profile.missions += 1;
  saveProfile(profile);
}

export function addPlaytime(seconds: number): void {
  const profile = loadProfile();
  profile.playtime += seconds;
  saveProfile(profile);
}

const ADJECTIVES = ['QUIET', 'STATIC', 'BRAVE', 'LOST', 'GLITCH', 'FERAL', 'CALM', 'ODD', 'NIGHT', 'TIN'];
const NOUNS = ['COMET', 'RELAY', 'MOTH', 'PILOT', 'ECHO', 'BADGER', 'SIGNAL', 'CABLE', 'HAMSTER', 'PROBE'];

export function randomExplorerName(): string {
  const a = ADJECTIVES[Math.floor(Math.random() * ADJECTIVES.length)];
  const n = NOUNS[Math.floor(Math.random() * NOUNS.length)];
  const num = Math.floor(10 + Math.random() * 89);
  return `${a} ${n} ${num}`;
}

export function colorFor(index: number): string {
  return PLAYER_COLORS[sanitizeColor(index)] as string;
}

export const isTouchDevice = isTouch;
