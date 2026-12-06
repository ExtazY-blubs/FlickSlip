import type { LiveStreamStats } from '../types';

export const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
  iceCandidatePoolSize: 6,
  bundlePolicy: 'max-bundle',
};

/**
 * Tune incoming WebRTC receivers for minimum video playback delay (0ms playout delay).
 */
export function applyZeroDelayReceiverTuning(pc: RTCPeerConnection): void {
  const receivers = pc.getReceivers();
  for (const receiver of receivers) {
    const r = receiver as RTCRtpReceiver & {
      playoutDelayHint?: number;
      jitterBufferTarget?: number;
    };
    if (receiver.track?.kind === 'video') {
      try {
        if ('playoutDelayHint' in r) {
          r.playoutDelayHint = 0;
        }
        if ('jitterBufferTarget' in r) {
          r.jitterBufferTarget = 0;
        }
      } catch {
        // Ignore if browser restricts setting hint
      }
    }
  }
}

/**
 * Prioritize hardware-accelerated H.264 / VP8 codecs on Android Snapdragon devices for low-delay video.
 */
export function preferLowLatencyVideoCodecs(pc: RTCPeerConnection): void {
  if (typeof RTCRtpSender === 'undefined' || !RTCRtpSender.getCapabilities) return;
  const capabilities = RTCRtpSender.getCapabilities('video');
  if (!capabilities || !capabilities.codecs) return;

  const preferredOrder = ['video/H264', 'video/VP8', 'video/VP9', 'video/AV1'];
  const sortedCodecs = [...capabilities.codecs].sort((a, b) => {
    const idxA = preferredOrder.indexOf(a.mimeType);
    const idxB = preferredOrder.indexOf(b.mimeType);
    const rankA = idxA === -1 ? 99 : idxA;
    const rankB = idxB === -1 ? 99 : idxB;
    return rankA - rankB;
  });

  for (const transceiver of pc.getTransceivers()) {
    if (transceiver.sender.track?.kind === 'video' && typeof transceiver.setCodecPreferences === 'function') {
      try {
        transceiver.setCodecPreferences(sortedCodecs);
      } catch {
        // Browser may not allow reordering certain RTX codecs
      }
    }
  }
}

/**
 * Configure sender video encoding parameters for smooth low-latency video streaming.
 */
export async function applySenderEncodingTuning(
  pc: RTCPeerConnection,
  maxBitrateKbps: number,
  maxFramerate: number,
  contentHint: 'motion' | 'detail'
): Promise<void> {
  for (const sender of pc.getSenders()) {
    if (sender.track?.kind !== 'video') continue;
    try {
      if ('contentHint' in sender.track) {
        sender.track.contentHint = contentHint;
      }
      const params = sender.getParameters();
      if (!params.encodings || params.encodings.length === 0) {
        params.encodings = [{}];
      }
      params.encodings[0].maxBitrate = maxBitrateKbps * 1000;
      params.encodings[0].maxFramerate = maxFramerate;
      params.degradationPreference = contentHint === 'motion' ? 'maintain-framerate' : 'maintain-resolution';
      await sender.setParameters(params);
    } catch {
      // Safe fallback when browser restricts encoding parameters
    }
  }
}

export interface StatsAccumulator {
  lastBytesReceived: number;
  lastTimestamp: number;
}

/**
 * Extract genuine real-time WebRTC metrics from RTCPeerConnection.getStats().
 */
export async function readRealWebRtcStats(
  pc: RTCPeerConnection,
  acc: StatsAccumulator
): Promise<LiveStreamStats | null> {
  try {
    const report = await pc.getStats();
    let width = 0;
    let height = 0;
    let fps = 0;
    let bytesReceived = 0;
    let timestamp = 0;
    let codecId = '';
    let rttMs: number | null = null;
    let localCandidateId = '';
    const codecs = new Map<string, string>();
    const localCandidates = new Map<string, string>();

    report.forEach((stat) => {
      if (stat.type === 'codec' && typeof stat.mimeType === 'string') {
        codecs.set(stat.id, stat.mimeType.replace(/^video\//i, ''));
      }
      if (stat.type === 'local-candidate' && typeof stat.candidateType === 'string') {
        localCandidates.set(stat.id, stat.candidateType);
      }
      if (stat.type === 'inbound-rtp' && stat.kind === 'video') {
        width = Number(stat.frameWidth) || 0;
        height = Number(stat.frameHeight) || 0;
        fps = Math.round(Number(stat.framesPerSecond) || 0);
        bytesReceived = Number(stat.bytesReceived) || 0;
        timestamp = Number(stat.timestamp) || performance.now();
        if (typeof stat.codecId === 'string') {
          codecId = stat.codecId;
        }
      }
      if (stat.type === 'candidate-pair' && stat.state === 'succeeded' && stat.nominated) {
        if (typeof stat.currentRoundTripTime === 'number') {
          rttMs = Math.round(stat.currentRoundTripTime * 1000);
        }
        if (typeof stat.localCandidateId === 'string') {
          localCandidateId = stat.localCandidateId;
        }
      }
    });

    let bitrateKbps = 0;
    if (acc.lastTimestamp > 0 && timestamp > acc.lastTimestamp && bytesReceived >= acc.lastBytesReceived) {
      const deltaBytes = bytesReceived - acc.lastBytesReceived;
      const deltaSec = (timestamp - acc.lastTimestamp) / 1000;
      if (deltaSec > 0) {
        bitrateKbps = Math.round((deltaBytes * 8) / deltaSec / 1000);
      }
    }
    acc.lastBytesReceived = bytesReceived;
    acc.lastTimestamp = timestamp;

    const candidateType = localCandidates.get(localCandidateId);
    let transport: LiveStreamStats['transport'] = 'Connecting';
    if (candidateType === 'host') transport = 'Direct LAN (Wi-Fi)';
    else if (candidateType === 'srflx' || candidateType === 'prflx') transport = 'NAT / STUN';
    else if (candidateType === 'relay') transport = 'Relay';

    return {
      width,
      height,
      fps,
      bitrateKbps,
      rttMs,
      transport,
      codec: codecs.get(codecId) || 'H264',
    };
  } catch {
    return null;
  }
}

export const CUSTOM_SERVER_STORAGE_KEY = 'deskcast.serverUrl.v1';

export function isRunningInsideApk(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as Window & { Capacitor?: { isNativePlatform?: () => boolean } };
  if (win.Capacitor?.isNativePlatform?.()) return true;
  // Capacitor Android serves bundled assets from https://localhost or capacitor://localhost
  return (
    window.location.protocol === 'capacitor:' ||
    (window.location.hostname === 'localhost' && window.location.port === '' && /Android/i.test(navigator.userAgent))
  );
}

export function getWebSocketUrl(customServerUrl?: string): string {
  const trimmed = customServerUrl?.trim();
  if (trimmed) {
    try {
      const parsed = new URL(trimmed.startsWith('http') ? trimmed : `http://${trimmed}`);
      const wsProto = parsed.protocol === 'https:' ? 'wss:' : 'ws:';
      return `${wsProto}//${parsed.host}/ws`;
    } catch {
      // Fallback to current origin
    }
  }
  const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
  return `${protocol}//${window.location.host}/ws`;
}

export function detectDeviceLabel(): { deviceName: string; platform: string; isMobile: boolean } {
  const ua = navigator.userAgent || '';
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);

  if (/Nothing|A059|A059P|A063|A065|A142/i.test(ua)) {
    return { deviceName: 'Nothing Phone (3a) Pro', platform: 'Nothing OS (Android)', isMobile: true };
  }
  if (/Android/i.test(ua)) {
    const match = ua.match(/Android [^;]+;\s*([^)]+)\)/);
    const model = match ? match[1].replace(/Build\/.*$/, '').trim() : 'Android Phone';
    return { deviceName: model || 'Android Phone', platform: 'Android', isMobile: true };
  }
  if (/iPhone/i.test(ua)) {
    return { deviceName: 'iPhone', platform: 'iOS', isMobile: true };
  }
  if (/iPad/i.test(ua)) {
    return { deviceName: 'iPad', platform: 'iPadOS', isMobile: true };
  }
  if (/Mac OS X/i.test(ua)) {
    return { deviceName: 'Mac Desktop', platform: 'macOS', isMobile: false };
  }
  if (/Windows/i.test(ua)) {
    return { deviceName: 'Windows PC', platform: 'Windows', isMobile: false };
  }
  return { deviceName: 'Linux PC', platform: 'Linux', isMobile };
}
