import type { AndroidActionId, KeyBinding, SeekMethod } from '../types';

export const KEYMAP_STORAGE_KEY = 'deskcast.keymap.v1';

export const DEFAULT_KEY_BINDINGS: KeyBinding[] = [
  {
    action: 'play_pause',
    category: 'video',
    label: 'Play / Pause',
    description: 'Toggle active video playback',
    key: ' ',
    secondaryKey: 'k',
    enabled: true,
  },
  {
    action: 'seek_back',
    category: 'video',
    label: 'Rewind Seek',
    description: '1-tap skip backward during video playback',
    key: 'ArrowLeft',
    secondaryKey: 'j',
    enabled: true,
  },
  {
    action: 'seek_forward',
    category: 'video',
    label: 'Forward Seek',
    description: '1-tap skip forward during video playback',
    key: 'ArrowRight',
    secondaryKey: 'l',
    enabled: true,
  },
  {
    action: 'vol_up',
    category: 'video',
    label: 'Volume Up',
    description: 'Raise Nothing Phone media volume',
    key: 'ArrowUp',
    enabled: true,
  },
  {
    action: 'vol_down',
    category: 'video',
    label: 'Volume Down',
    description: 'Lower Nothing Phone media volume',
    key: 'ArrowDown',
    enabled: true,
  },
  {
    action: 'mute',
    category: 'video',
    label: 'Mute Phone Media',
    description: 'Toggle mute on Android system audio',
    key: 'u',
    enabled: true,
  },
  {
    action: 'back',
    category: 'navigation',
    label: 'Android Back',
    description: 'Exit fullscreen video or go back one screen',
    key: 'Escape',
    secondaryKey: 'Backspace',
    enabled: true,
  },
  {
    action: 'home',
    category: 'navigation',
    label: 'Android Home',
    description: 'Return to Nothing OS home screen',
    key: 'Home',
    enabled: true,
  },
  {
    action: 'recents',
    category: 'navigation',
    label: 'App Switcher (Recents)',
    description: 'Open recent Android apps overview',
    key: 'Tab',
    enabled: true,
  },
  {
    action: 'power',
    category: 'navigation',
    label: 'Wake / Sleep Screen',
    description: 'Toggle phone display power state',
    key: 'p',
    enabled: true,
  },
];

export const KEYMAP_PRESETS: Record<'cinema' | 'navigation', { name: string; bindings: KeyBinding[] }> = {
  cinema: {
    name: 'Video Cinema Default',
    bindings: DEFAULT_KEY_BINDINGS,
  },
  navigation: {
    name: 'WASD + Full Android Nav',
    bindings: DEFAULT_KEY_BINDINGS.map((b) => {
      if (b.action === 'seek_back') return { ...b, key: 'a', secondaryKey: 'ArrowLeft' };
      if (b.action === 'seek_forward') return { ...b, key: 'd', secondaryKey: 'ArrowRight' };
      if (b.action === 'vol_up') return { ...b, key: 'w', secondaryKey: 'ArrowUp' };
      if (b.action === 'vol_down') return { ...b, key: 's', secondaryKey: 'ArrowDown' };
      if (b.action === 'back') return { ...b, key: 'Escape', secondaryKey: 'Backspace' };
      if (b.action === 'home') return { ...b, key: 'h', secondaryKey: 'Home' };
      if (b.action === 'recents') return { ...b, key: 'r', secondaryKey: 'Tab' };
      return b;
    }),
  },
};

export interface KeyOption {
  value: string;
  label: string;
  group: 'Control' | 'Arrows' | 'Letters' | 'Numbers' | 'Function';
}

export const MANUAL_KEY_OPTIONS: KeyOption[] = [
  { value: ' ', label: 'Space', group: 'Control' },
  { value: 'Escape', label: 'Esc', group: 'Control' },
  { value: 'Backspace', label: 'Backspace', group: 'Control' },
  { value: 'Enter', label: 'Enter', group: 'Control' },
  { value: 'Tab', label: 'Tab', group: 'Control' },
  { value: 'Home', label: 'Home', group: 'Control' },
  { value: 'End', label: 'End', group: 'Control' },
  { value: 'PageUp', label: 'Page Up', group: 'Control' },
  { value: 'PageDown', label: 'Page Down', group: 'Control' },
  { value: 'ArrowLeft', label: 'Arrow Left (←)', group: 'Arrows' },
  { value: 'ArrowRight', label: 'Arrow Right (→)', group: 'Arrows' },
  { value: 'ArrowUp', label: 'Arrow Up (↑)', group: 'Arrows' },
  { value: 'ArrowDown', label: 'Arrow Down (↓)', group: 'Arrows' },
  ...'abcdefghijklmnopqrstuvwxyz'.split('').map((ch) => ({
    value: ch,
    label: ch.toUpperCase(),
    group: 'Letters' as const,
  })),
  ...'0123456789'.split('').map((ch) => ({
    value: ch,
    label: ch,
    group: 'Numbers' as const,
  })),
  ...['F1', 'F2', 'F3', 'F4', 'F5', 'F6', 'F7', 'F8', 'F9', 'F10', 'F11', 'F12'].map((fn) => ({
    value: fn,
    label: fn,
    group: 'Function' as const,
  })),
];

export function normalizeCapturedKey(rawKey: string): string {
  if (!rawKey) return '';
  if (rawKey === ' ' || rawKey === 'Spacebar') return ' ';
  if (rawKey.length === 1) return rawKey.toLowerCase();
  return rawKey;
}

export function formatKeycapLabel(key: string): string {
  if (!key) return 'Unbound';
  switch (key) {
    case ' ':
      return 'Space';
    case 'Escape':
      return 'Esc';
    case 'Backspace':
      return 'Bksp';
    case 'ArrowLeft':
      return '←';
    case 'ArrowRight':
      return '→';
    case 'ArrowUp':
      return '↑';
    case 'ArrowDown':
      return '↓';
    case 'PageUp':
      return 'PgUp';
    case 'PageDown':
      return 'PgDn';
    default:
      return key.length === 1 ? key.toUpperCase() : key;
  }
}

export function getAdbCommandPreview(action: AndroidActionId, seekMethod: SeekMethod): string {
  switch (action) {
    case 'play_pause':
      return 'adb shell input keyevent KEYCODE_MEDIA_PLAY_PAUSE';
    case 'seek_back':
      return seekMethod === 'media-keys'
        ? 'adb shell input keyevent KEYCODE_J'
        : 'adb shell "input tap 20% 50% && input tap 20% 50%"';
    case 'seek_forward':
      return seekMethod === 'media-keys'
        ? 'adb shell input keyevent KEYCODE_L'
        : 'adb shell "input tap 80% 50% && input tap 80% 50%"';
    case 'vol_up':
      return 'adb shell input keyevent KEYCODE_VOLUME_UP';
    case 'vol_down':
      return 'adb shell input keyevent KEYCODE_VOLUME_DOWN';
    case 'mute':
      return 'adb shell input keyevent KEYCODE_VOLUME_MUTE';
    case 'back':
      return 'adb shell input keyevent KEYCODE_BACK';
    case 'home':
      return 'adb shell input keyevent KEYCODE_HOME';
    case 'recents':
      return 'adb shell input keyevent KEYCODE_APP_SWITCH';
    case 'power':
      return 'adb shell input keyevent KEYCODE_POWER';
  }
}

export function getActionShortLabel(action: AndroidActionId, seekSeconds: number): string {
  switch (action) {
    case 'play_pause':
      return 'Play / Pause';
    case 'seek_back':
      return `−${seekSeconds}s`;
    case 'seek_forward':
      return `+${seekSeconds}s`;
    case 'vol_up':
      return 'Volume +';
    case 'vol_down':
      return 'Volume −';
    case 'mute':
      return 'Phone Mute';
    case 'back':
      return 'Back';
    case 'home':
      return 'Home';
    case 'recents':
      return 'Recents';
    case 'power':
      return 'Wake / Sleep';
  }
}

export function loadSavedKeyBindings(): KeyBinding[] {
  try {
    const raw = window.localStorage.getItem(KEYMAP_STORAGE_KEY);
    if (!raw) return DEFAULT_KEY_BINDINGS;
    const parsed = JSON.parse(raw) as Partial<KeyBinding>[];
    if (!Array.isArray(parsed)) return DEFAULT_KEY_BINDINGS;

    return DEFAULT_KEY_BINDINGS.map((def) => {
      const saved = parsed.find((item) => item && item.action === def.action);
      if (!saved) return def;
      return {
        ...def,
        key: typeof saved.key === 'string' && saved.key.length > 0 ? saved.key : def.key,
        secondaryKey: typeof saved.secondaryKey === 'string' ? saved.secondaryKey : def.secondaryKey,
        enabled: typeof saved.enabled === 'boolean' ? saved.enabled : true,
      };
    });
  } catch {
    return DEFAULT_KEY_BINDINGS;
  }
}

export function saveKeyBindings(bindings: KeyBinding[]): void {
  try {
    window.localStorage.setItem(KEYMAP_STORAGE_KEY, JSON.stringify(bindings));
  } catch {
    // Ignore storage quota errors
  }
}

export function findMatchingBinding(
  bindings: KeyBinding[],
  eventKey: string
): KeyBinding | undefined {
  const normalized = normalizeCapturedKey(eventKey);
  if (!normalized) return undefined;

  // Prefer primary key match first
  const primary = bindings.find(
    (b) => b.enabled && normalizeCapturedKey(b.key) === normalized
  );
  if (primary) return primary;

  // Fallback to secondary alias if no primary key claims it
  return bindings.find(
    (b) =>
      b.enabled &&
      Boolean(b.secondaryKey) &&
      normalizeCapturedKey(b.secondaryKey!) === normalized
  );
}
