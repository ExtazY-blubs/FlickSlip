import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Cable,
  Camera,
  Check,
  ClipboardList,
  Copy,
  Menu,
  MonitorPlay,
  Moon,
  Smartphone,
  Sun,
  Wifi,
  X,
} from 'lucide-react';
import {
  QUALITY_PRESETS,
  type AdbStatus,
  type AndroidActionId,
  type AudioOutputMode,
  type CaptureAsset,
  type ClipboardItem,
  type KeyBinding,
  type LiveStreamStats,
  type MediaControlEvent,
  type NetworkInfo,
  type PeerMeta,
  type QualityPreset,
  type SeekMethod,
  type StreamMeta,
  type ThemeMode,
  type WorkspaceTab,
} from './types';
import {
  DEFAULT_KEY_BINDINGS,
  loadSavedKeyBindings,
  saveKeyBindings,
} from './lib/keymap';
import {
  applyZeroDelayReceiverTuning,
  detectDeviceLabel,
  getWebSocketUrl,
  isRunningInsideApk,
  readRealWebRtcStats,
  RTC_CONFIG,
  type StatsAccumulator,
} from './lib/webrtc';
import { BrandMark } from './components/BrandMark';
import { MirrorStage } from './components/MirrorStage';
import { WifiPairingPanel } from './components/WifiPairingPanel';
import { UsbCablePanel } from './components/UsbCablePanel';
import { CapturesPanel } from './components/CapturesPanel';
import { ClipboardPanel } from './components/ClipboardPanel';
import { PhoneSenderView } from './components/PhoneSenderView';

const THEME_STORAGE_KEY = 'deskcast.theme.v1';

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string; icon: typeof MonitorPlay }> = [
  { id: 'stage', label: 'Mirror Stage', icon: MonitorPlay },
  { id: 'wifi', label: 'Wi-Fi & APK', icon: Wifi },
  { id: 'usb', label: 'USB & Keys', icon: Cable },
  { id: 'captures', label: 'Captures', icon: Camera },
  { id: 'clipboard', label: 'Clipboard', icon: ClipboardList },
];

export default function App() {
  const initialParams = new URLSearchParams(window.location.search);
  const initialModeParam = initialParams.get('mode');
  const initialCodeParam = initialParams.get('code') || '';

  const [theme, setTheme] = useState<ThemeMode>(() => {
    try {
      const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // Ignore
    }
    return 'dark';
  });

  const [isSenderMode, setIsSenderMode] = useState(
    initialModeParam === 'sender' || isRunningInsideApk()
  );
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('stage');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [copiedSidebarCode, setCopiedSidebarCode] = useState(false);

  const [roomCode, setRoomCode] = useState('');
  const [networkInfo, setNetworkInfo] = useState<NetworkInfo | null>(null);
  const [adbStatus, setAdbStatus] = useState<AdbStatus>({ available: false, devices: [] });

  const [peerConnected, setPeerConnected] = useState(false);
  const [peerMeta, setPeerMeta] = useState<PeerMeta | null>(null);
  const [activeStream, setActiveStream] = useState<MediaStream | null>(null);
  const [streamMeta, setStreamMeta] = useState<StreamMeta | null>(null);
  const [streamStats, setStreamStats] = useState<LiveStreamStats | null>(null);

  const [audioMode, setAudioMode] = useState<AudioOutputMode>('phone');
  const [seekSeconds, setSeekSeconds] = useState<number>(10);
  const [seekMethod, setSeekMethod] = useState<SeekMethod>('double-tap');
  const [selectedPreset, setSelectedPreset] = useState<QualityPreset>(QUALITY_PRESETS[0]);
  const [keyBindings, setKeyBindings] = useState<KeyBinding[]>(() => loadSavedKeyBindings());

  const [captures, setCaptures] = useState<CaptureAsset[]>([]);
  const [clipboardItems, setClipboardItems] = useState<ClipboardItem[]>([]);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingDurationSec, setRecordingDurationSec] = useState(0);
  const [toast, setToast] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const roomCodeRef = useRef<string>('');
  const reconnectTimerRef = useRef<number | null>(null);
  const statsAccRef = useRef<StatsAccumulator>({ lastBytesReceived: 0, lastTimestamp: 0 });
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);
  const recordStartRef = useRef<number>(0);
  const recordTimerRef = useRef<number | null>(null);
  const localStreamSourceRef = useRef<'webrtc' | 'usb-video' | 'local' | null>(null);

  // Sync <html class="dark"> cleanly for Tailwind v4 @custom-variant dark
  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore
    }
  }, [theme]);

  const handleChangeKeyBindings = useCallback((next: KeyBinding[]) => {
    setKeyBindings(next);
    saveKeyBindings(next);
  }, []);

  const handleResetKeyBindings = useCallback(() => {
    setKeyBindings(DEFAULT_KEY_BINDINGS);
    saveKeyBindings(DEFAULT_KEY_BINDINGS);
  }, []);

  const showToast = useCallback((message: string) => {
    setToast(message);
    window.setTimeout(() => {
      setToast((current) => (current === message ? null : current));
    }, 2600);
  }, []);

  const refreshAdbStatus = useCallback(async () => {
    try {
      const res = await fetch('/api/adb/status');
      if (res.ok) {
        const data = (await res.json()) as AdbStatus;
        setAdbStatus(data);
      }
    } catch {
      // Non-fatal in remote preview
    }
  }, []);

  useEffect(() => {
    if (isSenderMode) return;
    fetch('/api/network-info')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: NetworkInfo | null) => {
        if (data) setNetworkInfo(data);
      })
      .catch(() => {});

    void refreshAdbStatus();
  }, [isSenderMode, refreshAdbStatus]);

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const stopRecording = useCallback(() => {
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    if (recordTimerRef.current) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    setIsRecording(false);
    setRecordingDurationSec(0);
  }, []);

  const closeActiveStream = useCallback(() => {
    stopRecording();
    if (pcRef.current) {
      pcRef.current.close();
      pcRef.current = null;
    }
    setActiveStream((prev) => {
      if (prev && localStreamSourceRef.current !== 'webrtc') {
        prev.getTracks().forEach((t) => t.stop());
      }
      return null;
    });
    localStreamSourceRef.current = null;
    setStreamMeta(null);
    setStreamStats(null);
    pendingIceRef.current = [];
  }, [stopRecording]);

  const handleIncomingOffer = useCallback(
    async (offer: RTCSessionDescriptionInit) => {
      closeActiveStream();

      const pc = new RTCPeerConnection(RTC_CONFIG);
      pcRef.current = pc;
      statsAccRef.current = { lastBytesReceived: 0, lastTimestamp: 0 };

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          sendWs({ type: 'webrtc:ice', payload: e.candidate.toJSON() });
        }
      };

      pc.ontrack = (event) => {
        applyZeroDelayReceiverTuning(pc);
        const [remoteStream] = event.streams;
        const streamToUse = remoteStream || new MediaStream([event.track]);
        localStreamSourceRef.current = 'webrtc';
        setActiveStream(streamToUse);
        setActiveTab('stage');
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          if (localStreamSourceRef.current === 'webrtc') {
            setActiveStream(null);
            setStreamStats(null);
          }
        }
      };

      await pc.setRemoteDescription(new RTCSessionDescription(offer));
      for (const candidate of pendingIceRef.current) {
        await pc.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
      }
      pendingIceRef.current = [];

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      sendWs({ type: 'webrtc:answer', payload: pc.localDescription });
    },
    [closeActiveStream, sendWs]
  );

  useEffect(() => {
    if (isSenderMode) return;
    let unmounted = false;

    const connectReceiverWs = () => {
      const ws = new WebSocket(getWebSocketUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        const device = detectDeviceLabel();
        ws.send(
          JSON.stringify({
            type: 'room:create',
            code: roomCodeRef.current || undefined,
            deviceName: device.deviceName,
            platform: device.platform,
            audioMode,
          })
        );
      };

      ws.onmessage = async (event) => {
        let msg: Record<string, unknown>;
        try {
          msg = JSON.parse(event.data);
        } catch {
          return;
        }

        const type = msg.type;
        if (type === 'room:ready') {
          const code = typeof msg.code === 'string' ? msg.code : '';
          roomCodeRef.current = code;
          setRoomCode(code);
          setPeerConnected(Boolean(msg.senderConnected));
          setPeerMeta((msg.senderMeta as PeerMeta | null) || null);
          if (Array.isArray(msg.clipboard)) {
            setClipboardItems(msg.clipboard as ClipboardItem[]);
          }
          return;
        }

        if (type === 'peer:joined' && msg.role === 'sender') {
          setPeerConnected(true);
          setPeerMeta((msg.meta as PeerMeta | null) || null);
          showToast(`${(msg.meta as PeerMeta | null)?.deviceName || 'Phone'} paired over Wi-Fi`);
          return;
        }

        if (type === 'peer:left' && msg.role === 'sender') {
          setPeerConnected(false);
          setPeerMeta(null);
          if (localStreamSourceRef.current === 'webrtc') {
            closeActiveStream();
          }
          return;
        }

        if (type === 'audio:mode') {
          setAudioMode(msg.mode === 'pc' ? 'pc' : 'phone');
          return;
        }

        if (type === 'stream:meta' && msg.meta) {
          setStreamMeta(msg.meta as StreamMeta);
          return;
        }

        if (type === 'stream:stopped') {
          if (localStreamSourceRef.current === 'webrtc') {
            closeActiveStream();
          }
          return;
        }

        if (type === 'clipboard:item' && msg.item) {
          const incoming = msg.item as ClipboardItem;
          setClipboardItems((prev) =>
            prev.some((i) => i.id === incoming.id) ? prev : [incoming, ...prev].slice(0, 30)
          );
          return;
        }

        if (type === 'clipboard:cleared') {
          setClipboardItems([]);
          return;
        }

        if (type === 'webrtc:offer' && msg.payload) {
          await handleIncomingOffer(msg.payload as RTCSessionDescriptionInit);
          return;
        }

        if (type === 'webrtc:ice' && msg.payload) {
          const candidate = msg.payload as RTCIceCandidateInit;
          if (pcRef.current && pcRef.current.remoteDescription) {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
          } else {
            pendingIceRef.current.push(candidate);
          }
        }
      };

      ws.onclose = () => {
        if (!unmounted) {
          reconnectTimerRef.current = window.setTimeout(connectReceiverWs, 2000);
        }
      };
    };

    connectReceiverWs();

    return () => {
      unmounted = true;
      if (reconnectTimerRef.current) {
        window.clearTimeout(reconnectTimerRef.current);
      }
      wsRef.current?.close();
      closeActiveStream();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isSenderMode]);

  useEffect(() => {
    if (!activeStream) {
      setStreamStats(null);
      return;
    }

    const interval = window.setInterval(async () => {
      if (localStreamSourceRef.current === 'webrtc' && pcRef.current) {
        const stats = await readRealWebRtcStats(pcRef.current, statsAccRef.current);
        if (stats) setStreamStats(stats);
      } else {
        const track = activeStream.getVideoTracks()[0];
        const s = track?.getSettings();
        if (s) {
          setStreamStats({
            width: s.width || 0,
            height: s.height || 0,
            fps: Math.round(s.frameRate || 0),
            bitrateKbps: 0,
            rttMs: null,
            transport: localStreamSourceRef.current === 'usb-video' ? 'USB Video' : 'Local Capture',
            codec: 'Direct',
          });
        }
      }
    }, 1000);

    return () => window.clearInterval(interval);
  }, [activeStream]);

  const handleChangeAudioMode = useCallback(
    (mode: AudioOutputMode) => {
      setAudioMode(mode);
      sendWs({ type: 'audio:mode', mode });
    },
    [sendWs]
  );

  // Unified dispatcher for all 10 Android playback & system navigation ADB actions
  const handleAndroidAction = useCallback(
    async (action: AndroidActionId, orientation: 'portrait' | 'landscape' = 'landscape'): Promise<string> => {
      const event: MediaControlEvent = {
        action,
        seconds: seekSeconds,
        method: seekMethod,
        orientation,
        timestamp: Date.now(),
      };

      if (peerConnected) {
        sendWs({ type: 'media:control', event });
      }

      if (adbStatus.available && adbStatus.devices.length > 0) {
        try {
          const res = await fetch('/api/adb/control', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              action,
              method: seekMethod,
              orientation,
              serial: adbStatus.devices[0]?.serial || '',
            }),
          });
          if (res.ok) {
            return 'Sent via USB ADB';
          }
        } catch {
          // Fall through
        }
      }

      return peerConnected ? 'Relayed over Wi-Fi' : 'Ready (connect USB ADB)';
    },
    [adbStatus, peerConnected, seekMethod, seekSeconds, sendWs]
  );

  const handleSnapshot = useCallback(
    (videoEl: HTMLVideoElement | null) => {
      if (!videoEl || !videoEl.videoWidth || !videoEl.videoHeight) return;
      const canvas = document.createElement('canvas');
      canvas.width = videoEl.videoWidth;
      canvas.height = videoEl.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(videoEl, 0, 0, canvas.width, canvas.height);

      canvas.toBlob((blob) => {
        if (!blob) return;
        const url = URL.createObjectURL(blob);
        const filename = `deskcast-snapshot-${Date.now()}.png`;
        const asset: CaptureAsset = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'screenshot',
          url,
          filename,
          createdAt: Date.now(),
          width: canvas.width,
          height: canvas.height,
          sizeBytes: blob.size,
        };
        setCaptures((prev) => [asset, ...prev]);

        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        a.click();
        showToast('Snapshot saved to Captures');
      }, 'image/png');
    },
    [showToast]
  );

  const handleToggleRecording = useCallback(() => {
    if (isRecording) {
      stopRecording();
      return;
    }
    if (!activeStream) return;

    const mimeTypes = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'];
    const supportedMime = mimeTypes.find((m) => typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(m));
    if (!supportedMime) {
      showToast('Screen recording is not supported in this browser.');
      return;
    }

    recordedChunksRef.current = [];
    recordStartRef.current = Date.now();
    const recorder = new MediaRecorder(activeStream, { mimeType: supportedMime });
    mediaRecorderRef.current = recorder;

    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        recordedChunksRef.current.push(e.data);
      }
    };

    recorder.onstop = () => {
      const blob = new Blob(recordedChunksRef.current, { type: supportedMime });
      if (blob.size === 0) return;
      const url = URL.createObjectURL(blob);
      const durationSec = Math.max(1, Math.round((Date.now() - recordStartRef.current) / 1000));
      const trackSettings = activeStream.getVideoTracks()[0]?.getSettings();
      const filename = `deskcast-recording-${Date.now()}.webm`;
      const asset: CaptureAsset = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        kind: 'recording',
        url,
        filename,
        createdAt: Date.now(),
        width: trackSettings?.width || 1920,
        height: trackSettings?.height || 1080,
        sizeBytes: blob.size,
        durationSec,
      };
      setCaptures((prev) => [asset, ...prev]);
      showToast('Recording saved to Captures');
    };

    recorder.start(250);
    setIsRecording(true);
    setRecordingDurationSec(0);
    recordTimerRef.current = window.setInterval(() => {
      setRecordingDurationSec((sec) => sec + 1);
    }, 1000);
  }, [activeStream, isRecording, showToast, stopRecording]);

  const handleStartLocalPreview = useCallback(async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      showToast('Local window capture requires Chrome, Edge, or Firefox on desktop.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({
        video: { frameRate: { ideal: 60 } },
        audio: audioMode === 'pc',
      });
      closeActiveStream();
      localStreamSourceRef.current = 'local';
      setActiveStream(stream);
      setStreamMeta({
        sourceType: 'local',
        width: stream.getVideoTracks()[0]?.getSettings().width || 1920,
        height: stream.getVideoTracks()[0]?.getSettings().height || 1080,
        fps: Math.round(stream.getVideoTracks()[0]?.getSettings().frameRate || 60),
        audioEnabled: stream.getAudioTracks().length > 0,
      });
      stream.getVideoTracks()[0].onended = () => {
        closeActiveStream();
      };
      setActiveTab('stage');
    } catch {
      // User cancelled picker
    }
  }, [audioMode, closeActiveStream, showToast]);

  const handleStartUsbVideoStream = useCallback(
    async (deviceId: string, label: string) => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            deviceId: { exact: deviceId },
            width: { ideal: 1920 },
            height: { ideal: 1080 },
            frameRate: { ideal: 60 },
          },
          audio: audioMode === 'pc',
        });
        closeActiveStream();
        localStreamSourceRef.current = 'usb-video';
        setActiveStream(stream);
        setStreamMeta({
          sourceType: 'usb-video',
          width: stream.getVideoTracks()[0]?.getSettings().width || 1920,
          height: stream.getVideoTracks()[0]?.getSettings().height || 1080,
          fps: Math.round(stream.getVideoTracks()[0]?.getSettings().frameRate || 60),
          audioEnabled: stream.getAudioTracks().length > 0,
        });
        showToast(`Streaming USB input: ${label}`);
        setActiveTab('stage');
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'Unable to open USB video input.');
      }
    },
    [audioMode, closeActiveStream, showToast]
  );

  const handleRegenerateCode = useCallback(() => {
    roomCodeRef.current = '';
    const device = detectDeviceLabel();
    sendWs({
      type: 'room:create',
      deviceName: device.deviceName,
      platform: device.platform,
      audioMode,
    });
  }, [audioMode, sendWs]);

  const handlePushClipboard = useCallback(
    (text: string) => {
      sendWs({
        type: 'clipboard:push',
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        text,
      });
    },
    [sendWs]
  );

  const handleClearClipboard = useCallback(() => {
    sendWs({ type: 'clipboard:clear' });
  }, [sendWs]);

  const handleDeleteCapture = useCallback((id: string) => {
    setCaptures((prev) => {
      const target = prev.find((c) => c.id === id);
      if (target) URL.revokeObjectURL(target.url);
      return prev.filter((c) => c.id !== id);
    });
  }, []);

  if (isSenderMode) {
    return (
      <PhoneSenderView
        initialCode={initialCodeParam || roomCode}
        onExitSenderMode={() => {
          setIsSenderMode(false);
          const url = new URL(window.location.href);
          url.searchParams.delete('mode');
          url.searchParams.delete('code');
          window.history.replaceState({}, '', url.toString());
        }}
      />
    );
  }

  const senderUrl = `${window.location.origin}/?mode=sender&code=${roomCode}`;
  const activeNavLabel = NAV_ITEMS.find((item) => item.id === activeTab)?.label || 'Mirror Stage';

  return (
    <div className="h-screen w-full flex overflow-hidden bg-[#F5F5F2] dark:bg-[#090A0D] text-[#111318] dark:text-[#F5F5F2]">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-black/60 z-40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      {/* Left Sidebar Navigation (256px) */}
      <aside
        className={`fixed lg:static inset-y-0 left-0 z-50 w-64 bg-white dark:bg-[#101218] border-r border-[#DCDCD4] dark:border-[#202430] flex flex-col justify-between transition-transform duration-200 ${
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'
        }`}
      >
        <div className="flex flex-col">
          <div className="h-14 px-5 flex items-center justify-between border-b border-[#DCDCD4] dark:border-[#202430]">
            <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
              <BrandMark className="w-5 h-5 text-[#111318] dark:text-[#F5F5F2]" />
              <span className="font-semibold text-base tracking-tight text-[#111318] dark:text-[#F5F5F2]">
                DeskCast
              </span>
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1.5 text-[#5A606E] dark:text-[#9499A6] hover:text-[#111318] dark:hover:text-white"
              aria-label="Close navigation"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <nav className="p-3 flex flex-col gap-1" aria-label="Workspace navigation">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              const count =
                item.id === 'captures' && captures.length > 0
                  ? captures.length
                  : item.id === 'clipboard' && clipboardItems.length > 0
                    ? clipboardItems.length
                    : null;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(item.id);
                    setMobileMenuOpen(false);
                  }}
                  className={`h-10 px-3 rounded-lg text-sm font-medium flex items-center justify-between transition-colors whitespace-nowrap ${
                    isActive
                      ? 'bg-[#FFF1F2] dark:bg-[#231017] text-[#111318] dark:text-[#F5F5F2]'
                      : 'text-[#5A606E] dark:text-[#9499A6] hover:text-[#111318] dark:hover:text-white hover:bg-[#F4F4F0] dark:hover:bg-[#171A22]'
                  }`}
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className={`w-4 h-4 ${isActive ? 'text-[#E11D48]' : 'text-[#8A8F9B]'}`} />
                    {item.label}
                  </span>
                  {count !== null && (
                    <span className="text-xs font-mono text-[#6B7180] dark:text-[#7F8594] tabular-nums">{count}</span>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Theme Switch & Phone Sender Mode */}
        <div className="p-3 border-t border-[#DCDCD4] dark:border-[#202430] flex flex-col gap-2.5">
          <button
            type="button"
            onClick={() => {
              if (!roomCode) return;
              navigator.clipboard?.writeText(roomCode).catch(() => {});
              setCopiedSidebarCode(true);
              setTimeout(() => setCopiedSidebarCode(false), 1400);
            }}
            className="px-2.5 py-1.5 rounded-lg hover:bg-[#F4F4F0] dark:hover:bg-[#171A22] text-xs text-[#5A606E] dark:text-[#7F8594] flex items-center justify-between transition-colors"
            title="Click to copy 6-digit pairing code"
          >
            <span>Pairing Code</span>
            <span className="inline-flex items-center gap-1.5 font-mono text-[#111318] dark:text-[#E2E4EA] tabular-nums font-medium">
              {roomCode ? `${roomCode.slice(0, 3)}-${roomCode.slice(3)}` : '------'}
              {copiedSidebarCode ? (
                <Check className="w-3 h-3 text-[#10B981]" />
              ) : (
                <Copy className="w-3 h-3 opacity-50" />
              )}
            </span>
          </button>

          <div className="grid grid-cols-2 gap-1 p-0.5 rounded-lg bg-[#EBEBE6] dark:bg-[#090A0D] border border-[#DCDCD4] dark:border-[#242834]">
            <button
              type="button"
              onClick={() => setTheme('dark')}
              className={`h-8 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                theme === 'dark'
                  ? 'bg-[#1D202A] text-white'
                  : 'text-[#5A606E] hover:text-[#111318]'
              }`}
            >
              <Moon className="w-3.5 h-3.5" />
              Obsidian
            </button>
            <button
              type="button"
              onClick={() => setTheme('light')}
              className={`h-8 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                theme === 'light'
                  ? 'bg-white text-[#111318] shadow-xs'
                  : 'text-[#9499A6] hover:text-white'
              }`}
            >
              <Sun className="w-3.5 h-3.5" />
              Alabaster
            </button>
          </div>

          <button
            type="button"
            onClick={() => setIsSenderMode(true)}
            className="h-9 px-3 rounded-lg bg-[#F5F5F2] dark:bg-[#181B22] hover:bg-[#EAEAE4] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] text-xs font-medium text-[#111318] dark:text-[#E2E4EA] flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
          >
            <Smartphone className="w-3.5 h-3.5 text-[#E11D48]" />
            Open Phone Sender Mode
          </button>
        </div>
      </aside>

      {/* Main Workspace Column */}
      <div className="flex-1 flex flex-col min-w-0 min-h-0">
        <header className="h-14 px-5 border-b border-[#DCDCD4] dark:border-[#242834] bg-white dark:bg-[#111318] flex items-center justify-between gap-6 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 text-[#5A606E] dark:text-[#9499A6] hover:text-[#111318] dark:hover:text-white"
              aria-label="Open navigation"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-[#5A606E] dark:text-[#9499A6] whitespace-nowrap">DeskCast</span>
              <span className="text-[#8A8F9B]" aria-hidden="true">/</span>
              <span className="font-medium text-[#111318] dark:text-[#F5F5F2] truncate">{activeNavLabel}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setActiveTab(activeTab === 'usb' ? 'stage' : 'usb')}
              className="h-8 px-3.5 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
            >
              {activeTab === 'usb' ? 'Back to Mirror Stage' : 'USB & Keyboard Mapping'}
            </button>
          </div>
        </header>

        {toast && (
          <div className="fixed bottom-5 right-5 z-50 px-4 py-2.5 rounded-lg bg-[#111318] dark:bg-[#1C2029] border border-[#E11D48]/50 text-xs font-medium text-[#F5F5F2] shadow-xl">
            {toast}
          </div>
        )}

        {activeTab === 'stage' && (
          <MirrorStage
            roomCode={roomCode}
            senderUrl={senderUrl}
            peerConnected={peerConnected}
            peerMeta={peerMeta}
            activeStream={activeStream}
            streamMeta={streamMeta}
            streamStats={streamStats}
            audioMode={audioMode}
            onChangeAudioMode={handleChangeAudioMode}
            seekSeconds={seekSeconds}
            onChangeSeekSeconds={setSeekSeconds}
            seekMethod={seekMethod}
            onChangeSeekMethod={setSeekMethod}
            keyBindings={keyBindings}
            onAndroidAction={handleAndroidAction}
            adbStatus={adbStatus}
            isRecording={isRecording}
            recordingDurationSec={recordingDurationSec}
            onSnapshot={handleSnapshot}
            onToggleRecording={handleToggleRecording}
            onDisconnectStream={closeActiveStream}
            onStartLocalPreview={() => void handleStartLocalPreview()}
            onOpenUsbTab={() => setActiveTab('usb')}
            onOpenWifiTab={() => setActiveTab('wifi')}
            onPointerPulse={(x, y) => sendWs({ type: 'pointer:pulse', x, y })}
          />
        )}

        {activeTab === 'wifi' && (
          <WifiPairingPanel
            roomCode={roomCode}
            networkInfo={networkInfo}
            peerConnected={peerConnected}
            peerMeta={peerMeta}
            audioMode={audioMode}
            onChangeAudioMode={handleChangeAudioMode}
            selectedPreset={selectedPreset}
            onSelectPreset={setSelectedPreset}
            onRegenerateCode={handleRegenerateCode}
            onOpenSenderHere={() => setIsSenderMode(true)}
          />
        )}

        {activeTab === 'usb' && (
          <UsbCablePanel
            audioMode={audioMode}
            onChangeAudioMode={handleChangeAudioMode}
            seekSeconds={seekSeconds}
            onChangeSeekSeconds={setSeekSeconds}
            seekMethod={seekMethod}
            onChangeSeekMethod={setSeekMethod}
            keyBindings={keyBindings}
            onChangeKeyBindings={handleChangeKeyBindings}
            onResetKeyBindings={handleResetKeyBindings}
            onTestAndroidAction={(action) => handleAndroidAction(action, 'landscape')}
            adbStatus={adbStatus}
            onRefreshAdb={refreshAdbStatus}
            onStartUsbVideoStream={handleStartUsbVideoStream}
            serverPort={networkInfo?.port || 3000}
          />
        )}

        {activeTab === 'captures' && (
          <CapturesPanel
            captures={captures}
            onDeleteCapture={handleDeleteCapture}
            onGoToStage={() => setActiveTab('stage')}
          />
        )}

        {activeTab === 'clipboard' && (
          <ClipboardPanel
            items={clipboardItems}
            peerConnected={peerConnected}
            onPushClipboard={handlePushClipboard}
            onClearClipboard={handleClearClipboard}
          />
        )}
      </div>
    </div>
  );
}
