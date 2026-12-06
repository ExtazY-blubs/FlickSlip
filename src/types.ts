export type WorkspaceTab = 'stage' | 'wifi' | 'usb' | 'captures' | 'clipboard';

export type ThemeMode = 'dark' | 'light';

export type MirrorSourceType = 'screen' | 'camera' | 'usb-video' | 'local';

export type ViewportFitMode = 'contain' | 'cover' | 'actual';

export type AudioOutputMode = 'phone' | 'pc';

export type SeekMethod = 'double-tap' | 'media-keys';

export type AndroidActionId =
  | 'play_pause'
  | 'seek_back'
  | 'seek_forward'
  | 'vol_up'
  | 'vol_down'
  | 'mute'
  | 'back'
  | 'home'
  | 'recents'
  | 'power';

export type ActionCategory = 'video' | 'navigation';

export interface KeyBinding {
  action: AndroidActionId;
  category: ActionCategory;
  label: string;
  description: string;
  key: string; // Normalized KeyboardEvent.key (e.g. ' ', 'ArrowLeft', 'Escape', 'Backspace', 'h')
  secondaryKey?: string;
  enabled: boolean;
}

export interface MediaControlEvent {
  action: AndroidActionId;
  seconds: number;
  method: SeekMethod;
  orientation: 'portrait' | 'landscape';
  timestamp: number;
}

export interface PeerMeta {
  deviceName: string;
  platform: string;
  connectedAt: number;
}

export interface StreamMeta {
  sourceType: MirrorSourceType;
  width: number;
  height: number;
  fps: number;
  audioEnabled: boolean;
  facingMode?: 'user' | 'environment';
  batteryLevel?: number | null;
}

export interface LiveStreamStats {
  width: number;
  height: number;
  fps: number;
  bitrateKbps: number;
  rttMs: number | null;
  transport: 'Direct LAN (Wi-Fi)' | 'NAT / STUN' | 'Relay' | 'USB Video' | 'Local Capture' | 'Connecting';
  codec: string;
}

export interface ClipboardItem {
  id: string;
  text: string;
  from: 'receiver' | 'sender';
  deviceName: string;
  timestamp: number;
}

export interface CaptureAsset {
  id: string;
  kind: 'screenshot' | 'recording';
  url: string;
  filename: string;
  createdAt: number;
  width: number;
  height: number;
  sizeBytes: number;
  durationSec?: number;
}

export interface NetworkInfo {
  appUrl: string;
  detectedOrigin: string;
  port: number;
  lanAddresses: Array<{ name: string; address: string }>;
}

export interface AdbStatus {
  available: boolean;
  devices: Array<{
    serial: string;
    state: string;
    model: string;
    product: string;
    transport: 'usb' | 'wifi';
  }>;
}

export interface DetectedUsbDevice {
  id: string;
  productName: string;
  manufacturerName: string;
  serialNumber: string;
  vendorId: number;
  productId: number;
  vendorLabel: string;
  hasAdbInterface: boolean;
  usbVersion: string;
  opened: boolean;
  isNothingDevice: boolean;
}

export interface UsbVideoInput {
  deviceId: string;
  label: string;
}

export interface QualityPreset {
  id: 'zero-delay' | 'balanced' | 'sharp' | 'bandwidth';
  label: string;
  maxWidth: number;
  maxHeight: number;
  frameRate: number;
  maxBitrateKbps: number;
  contentHint: 'motion' | 'detail';
  summary: string;
}

export const QUALITY_PRESETS: QualityPreset[] = [
  {
    id: 'zero-delay',
    label: '1080p · 60 fps · Zero Buffer',
    maxWidth: 1920,
    maxHeight: 1920,
    frameRate: 60,
    maxBitrateKbps: 8000,
    contentHint: 'motion',
    summary: 'Tuned for Nothing Phone (3a) Pro video playback with minimal delay',
  },
  {
    id: 'balanced',
    label: '720p · 60 fps · Ultra Fast',
    maxWidth: 1280,
    maxHeight: 1280,
    frameRate: 60,
    maxBitrateKbps: 4500,
    contentHint: 'motion',
    summary: 'Lowest possible latency on 5 GHz Wi-Fi for fast motion video',
  },
  {
    id: 'sharp',
    label: '1440p · 30 fps · Cinema Detail',
    maxWidth: 2560,
    maxHeight: 2560,
    frameRate: 30,
    maxBitrateKbps: 10000,
    contentHint: 'detail',
    summary: 'High-bitrate clarity for movies and crisp subtitles',
  },
  {
    id: 'bandwidth',
    label: '720p · 30 fps · Stable',
    maxWidth: 1280,
    maxHeight: 1280,
    frameRate: 30,
    maxBitrateKbps: 2200,
    contentHint: 'motion',
    summary: 'Smooth playback on busy 2.4 GHz Wi-Fi networks',
  },
];
