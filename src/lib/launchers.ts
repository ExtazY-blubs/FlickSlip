import type { AndroidActionId, AudioOutputMode, KeyBinding, SeekMethod } from '../types';
import { formatKeycapLabel } from './keymap';

export interface UsbLauncherConfig {
  deviceProfile: 'nothing-3a-pro' | 'generic-android';
  connectionMode: 'usb-cable' | 'wifi-adb';
  phoneIp: string;
  maxSize: 1080 | 1440 | 1920 | 0;
  fps: 60 | 90 | 120;
  bitrateMbps: 8 | 12 | 16 | 24;
  codec: 'h265' | 'h264';
  audioMode: AudioOutputMode;
  stayAwake: boolean;
  turnScreenOff: boolean;
  seekSeconds: number;
  seekMethod: SeekMethod;
  deskcastPort: number;
  keyBindings: KeyBinding[];
}

export function buildScrcpyCommand(cfg: UsbLauncherConfig): string {
  const args: string[] = ['scrcpy'];

  if (cfg.connectionMode === 'wifi-adb' && cfg.phoneIp.trim()) {
    args.push(`--tcpip=${cfg.phoneIp.trim()}:5555`);
  } else {
    args.push('-d');
  }

  args.push(`--video-codec=${cfg.codec}`);
  args.push(`--video-bit-rate=${cfg.bitrateMbps}M`);
  args.push(`--max-fps=${cfg.fps}`);
  args.push('--video-buffer=0');

  if (cfg.maxSize > 0) {
    args.push(`--max-size=${cfg.maxSize}`);
  }

  if (cfg.audioMode === 'phone') {
    args.push('--no-audio');
  } else {
    args.push('--audio-codec=opus');
    args.push('--audio-buffer=20');
  }

  if (cfg.stayAwake) args.push('--stay-awake');
  if (cfg.turnScreenOff) args.push('--turn-screen-off');

  args.push('--window-title="DeskCast — Nothing Phone (3a) Pro"');
  return args.join(' ');
}

export function buildAdbReverseCommand(port: number): string {
  return `adb reverse tcp:${port} tcp:${port}`;
}

function getAdbShellArgsForAction(action: AndroidActionId, seekMethod: SeekMethod): string {
  switch (action) {
    case 'play_pause':
      return 'shell input keyevent KEYCODE_MEDIA_PLAY_PAUSE';
    case 'seek_back':
      return seekMethod === 'media-keys'
        ? 'shell input keyevent KEYCODE_J'
        : 'shell "input tap 480 540 && input tap 480 540"';
    case 'seek_forward':
      return seekMethod === 'media-keys'
        ? 'shell input keyevent KEYCODE_L'
        : 'shell "input tap 1900 540 && input tap 1900 540"';
    case 'vol_up':
      return 'shell input keyevent KEYCODE_VOLUME_UP';
    case 'vol_down':
      return 'shell input keyevent KEYCODE_VOLUME_DOWN';
    case 'mute':
      return 'shell input keyevent KEYCODE_VOLUME_MUTE';
    case 'back':
      return 'shell input keyevent KEYCODE_BACK';
    case 'home':
      return 'shell input keyevent KEYCODE_HOME';
    case 'recents':
      return 'shell input keyevent KEYCODE_APP_SWITCH';
    case 'power':
      return 'shell input keyevent KEYCODE_POWER';
  }
}

function toPowerShellConsoleKey(key: string): string {
  switch (key) {
    case ' ':
      return 'Spacebar';
    case 'Escape':
      return 'Escape';
    case 'Backspace':
      return 'Backspace';
    case 'Enter':
      return 'Enter';
    case 'Tab':
      return 'Tab';
    case 'Home':
      return 'Home';
    case 'End':
      return 'End';
    case 'PageUp':
      return 'PageUp';
    case 'PageDown':
      return 'PageDown';
    case 'ArrowLeft':
      return 'LeftArrow';
    case 'ArrowRight':
      return 'RightArrow';
    case 'ArrowUp':
      return 'UpArrow';
    case 'ArrowDown':
      return 'DownArrow';
    default:
      if (/^[0-9]$/.test(key)) return `D${key}`;
      if (/^[a-zA-Z]$/.test(key)) return key.toUpperCase();
      if (/^F([1-9]|1[0-2])$/.test(key)) return key;
      return key;
  }
}

function toBashCasePattern(key: string): string {
  switch (key) {
    case ' ':
      return '" "';
    case 'Escape':
      return "$'\\x1b'";
    case 'Backspace':
      return "$'\\x7f'|$'\\x08'";
    case 'Enter':
      return '""';
    case 'Tab':
      return "$'\\t'";
    case 'Home':
      return "$'\\x1b[H'|$'\\x1bOH'";
    case 'End':
      return "$'\\x1b[F'|$'\\x1bOF'";
    case 'ArrowLeft':
      return "$'\\x1b[D'";
    case 'ArrowRight':
      return "$'\\x1b[C'";
    case 'ArrowUp':
      return "$'\\x1b[A'";
    case 'ArrowDown':
      return "$'\\x1b[B'";
    default:
      if (/^[a-zA-Z]$/.test(key)) {
        return `${key.toLowerCase()}|${key.toUpperCase()}`;
      }
      return `"${key.replace(/"/g, '\\"')}"`;
  }
}

/**
 * Generates Windows (.bat using native PowerShell ReadKey so Space, Arrows, Esc, and all custom keys work)
 * and macOS/Linux (.sh) zero-delay scrcpy + custom ADB Keyboard Mapping launchers.
 */
export function buildLauncherScript(cfg: UsbLauncherConfig, platform: 'windows' | 'unix'): {
  filename: string;
  content: string;
} {
  const scrcpyCmd = buildScrcpyCommand(cfg);
  const reverseCmd = buildAdbReverseCommand(cfg.deskcastPort);
  const activeBindings = cfg.keyBindings.filter((b) => b.enabled && b.key);

  if (platform === 'windows') {
    const psCases = activeBindings
      .map((binding) => {
        const psKey = toPowerShellConsoleKey(binding.key);
        const adbArgs = getAdbShellArgsForAction(binding.action, cfg.seekMethod);
        const label =
          binding.action === 'seek_back'
            ? `Rewind -${cfg.seekSeconds}s`
            : binding.action === 'seek_forward'
              ? `Forward +${cfg.seekSeconds}s`
              : binding.label;
        return `    '${psKey}' { Start-Process -NoNewWindow adb -ArgumentList '${adbArgs.replace(/'/g, "''")}'; Write-Host '[${formatKeycapLabel(binding.key)}] -> ${label}' }`;
      })
      .join('\n');

    const legendLines = activeBindings
      .map((b) => `echo   [${formatKeycapLabel(b.key)}] = ${b.label}`)
      .join('\n');

    const content = `@echo off
title DeskCast - Nothing Phone (3a) Pro Zero-Delay Launcher
echo ============================================================
echo   DeskCast Zero-Delay USB Mirror + Custom ADB Key Mapper
echo   Device: Nothing Phone (3a) Pro
echo   Audio Output: ${cfg.audioMode === 'phone' ? 'Phone Speakers (--no-audio)' : 'PC Speakers (Opus 20ms)'}
echo ============================================================
echo.
adb devices
${reverseCmd}
echo.
echo Starting zero-delay video mirror...
start "" ${scrcpyCmd}
echo.
echo Custom PC Keyboard Bindings Active (Press Ctrl+C to quit):
${legendLines}
echo.
powershell -NoProfile -Command "$host.UI.RawUI.WindowTitle='DeskCast ADB Key Remote'; while ($true) { $k = [Console]::ReadKey($true); switch ($k.Key.ToString()) {
${psCases}
    default { }
  } }"
`;
    return {
      filename: 'deskcast-nothing-3a-pro.bat',
      content,
    };
  }

  const bashCases = activeBindings
    .map((binding) => {
      const pattern = toBashCasePattern(binding.key);
      const adbArgs = getAdbShellArgsForAction(binding.action, cfg.seekMethod);
      const label =
        binding.action === 'seek_back'
          ? `Rewind -${cfg.seekSeconds}s`
          : binding.action === 'seek_forward'
            ? `Forward +${cfg.seekSeconds}s`
            : binding.label;
      return `    ${pattern})
      adb ${adbArgs} >/dev/null 2>&1 &
      printf "\\r[${formatKeycapLabel(binding.key)}] -> %-24s" "${label}"
      ;;`;
    })
    .join('\n');

  const bashLegend = activeBindings
    .map((b) => `echo "  [${formatKeycapLabel(b.key)}]  ->  ${b.label}"`)
    .join('\n');

  const content = `#!/usr/bin/env bash
set -e

echo "============================================================"
echo "  DeskCast Zero-Delay USB Mirror + Custom ADB Key Mapper"
echo "  Device: Nothing Phone (3a) Pro"
echo "  Audio Output: ${cfg.audioMode === 'phone' ? 'Phone Speakers (--no-audio)' : 'PC Speakers (Opus 20ms)'}"
echo "============================================================"

adb devices
${reverseCmd} || true

${scrcpyCmd} &
SCRCPY_PID=$!

cleanup() {
  kill "$SCRCPY_PID" 2>/dev/null || true
}
trap cleanup EXIT

echo ""
echo "Custom PC Keyboard Bindings Active (Press Ctrl+C to quit):"
${bashLegend}
echo ""

while kill -0 "$SCRCPY_PID" 2>/dev/null; do
  IFS= read -rsn1 key || break
  if [[ "$key" == $'\\x1b' ]]; then
    read -rsn2 -t 0.04 rest || true
    key+="$rest"
  fi
  case "$key" in
${bashCases}
  esac
done
`;

  return {
    filename: 'deskcast-nothing-3a-pro.sh',
    content,
  };
}

export function triggerTextDownload(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
