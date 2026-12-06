import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  ClipboardCopy,
  ClipboardList,
  MonitorSmartphone,
  RefreshCw,
  Send,
  Server,
  SlidersHorizontal,
  Smartphone,
  Speaker,
  Square,
  Wifi,
} from 'lucide-react';
import {
  QUALITY_PRESETS,
  type AudioOutputMode,
  type ClipboardItem,
  type MediaControlEvent,
  type MirrorSourceType,
  type QualityPreset,
} from '../types';
import { getActionShortLabel } from '../lib/keymap';
import {
  applySenderEncodingTuning,
  CUSTOM_SERVER_STORAGE_KEY,
  detectDeviceLabel,
  getWebSocketUrl,
  isRunningInsideApk,
  preferLowLatencyVideoCodecs,
  RTC_CONFIG,
} from '../lib/webrtc';
import { BrandMark } from './BrandMark';

interface PhoneSenderViewProps {
  initialCode: string;
  onExitSenderMode: () => void;
}

type MobileTab = 'mirror' | 'audio' | 'clipboard' | 'server';

export function PhoneSenderView({ initialCode, onExitSenderMode }: PhoneSenderViewProps) {
  const detected = detectDeviceLabel();
  const runningInApk = isRunningInsideApk();

  const [mobileTab, setMobileTab] = useState<MobileTab>('mirror');
  const [roomCode, setRoomCode] = useState(initialCode.replace(/[^0-9A-Za-z]/g, '').slice(0, 6));
  const [deviceName, setDeviceName] = useState(detected.deviceName);
  const [customServerUrl, setCustomServerUrl] = useState<string>(() => {
    try {
      return window.localStorage.getItem(CUSTOM_SERVER_STORAGE_KEY) || '';
    } catch {
      return '';
    }
  });
  const [serverSavedNotice, setServerSavedNotice] = useState(false);

  const [status, setStatus] = useState<'disconnected' | 'connecting' | 'paired' | 'streaming'>('disconnected');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [receiverName, setReceiverName] = useState<string>('PC Receiver');
  const [audioMode, setAudioMode] = useState<AudioOutputMode>('phone');
  const [preset, setPreset] = useState<QualityPreset>(QUALITY_PRESETS[0]);
  const [activeSource, setActiveSource] = useState<MirrorSourceType | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [lastRemoteCommand, setLastRemoteCommand] = useState<string | null>(null);
  const [clipboardItems, setClipboardItems] = useState<ClipboardItem[]>([]);
  const [clipboardDraft, setClipboardDraft] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const wsRef = useRef<WebSocket | null>(null);
  const pcRef = useRef<RTCPeerConnection | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const previewRef = useRef<HTMLVideoElement | null>(null);
  const pendingIceRef = useRef<RTCIceCandidateInit[]>([]);
  const remoteCmdTimerRef = useRef<number | null>(null);

  const pulseHaptic = () => {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(12);
    }
  };

  const sendWs = useCallback((payload: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify(payload));
    }
  }, []);

  const stopMirroring = useCallback(
    (notifyPeer = true) => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      if (pcRef.current) {
        pcRef.current.close();
        pcRef.current = null;
      }
      if (previewRef.current) {
        previewRef.current.srcObject = null;
      }
      pendingIceRef.current = [];
      setActiveSource(null);
      setStatus((prev) => (prev === 'streaming' ? 'paired' : prev));
      if (notifyPeer) {
        sendWs({ type: 'stream:stopped' });
      }
    },
    [sendWs]
  );

  const showRemoteFeedback = useCallback((event: MediaControlEvent) => {
    setLastRemoteCommand(`PC triggered ${getActionShortLabel(event.action, event.seconds)}`);
    if (remoteCmdTimerRef.current) {
      window.clearTimeout(remoteCmdTimerRef.current);
    }
    remoteCmdTimerRef.current = window.setTimeout(() => {
      setLastRemoteCommand(null);
    }, 2400);
  }, []);

  const connectToRoom = useCallback(
    (codeToJoin: string, overrideServer?: string) => {
      const cleaned = codeToJoin.replace(/[^0-9A-Za-z]/g, '').slice(0, 6);
      if (cleaned.length !== 6) {
        setErrorMessage('Enter the 6-digit pairing code shown on your PC.');
        return;
      }

      const targetServer = overrideServer !== undefined ? overrideServer : customServerUrl;
      if (runningInApk && !targetServer.trim()) {
        setErrorMessage('Set your PC Server URL in the Server tab first (e.g. http://192.168.1.10:3000 or hosted DeskCast URL).');
        setMobileTab('server');
        return;
      }

      pulseHaptic();
      setErrorMessage(null);
      setStatus('connecting');

      if (wsRef.current) {
        wsRef.current.close();
      }

      const ws = new WebSocket(getWebSocketUrl(targetServer));
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'room:join',
            code: cleaned,
            deviceName: deviceName.trim() || 'Nothing Phone (3a) Pro',
            platform: runningInApk ? 'Android APK' : detected.platform,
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
        if (type === 'room:joined') {
          const meta = msg.receiverMeta as { deviceName?: string } | null;
          setReceiverName(meta?.deviceName || 'PC Receiver');
          setAudioMode(msg.audioMode === 'pc' ? 'pc' : 'phone');
          if (Array.isArray(msg.clipboard)) {
            setClipboardItems(msg.clipboard as ClipboardItem[]);
          }
          setStatus('paired');
          setErrorMessage(null);
          return;
        }

        if (type === 'room:error') {
          setErrorMessage(typeof msg.message === 'string' ? msg.message : 'Unable to pair with PC.');
          setStatus('disconnected');
          return;
        }

        if (type === 'audio:mode') {
          setAudioMode(msg.mode === 'pc' ? 'pc' : 'phone');
          return;
        }

        if (type === 'media:control' && msg.event) {
          showRemoteFeedback(msg.event as MediaControlEvent);
          return;
        }

        if (type === 'peer:left') {
          stopMirroring(false);
          setStatus('disconnected');
          setErrorMessage('PC receiver closed the session. Tap Pair to reconnect.');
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

        if (type === 'webrtc:answer' && pcRef.current && msg.payload) {
          await pcRef.current.setRemoteDescription(new RTCSessionDescription(msg.payload as RTCSessionDescriptionInit));
          for (const candidate of pendingIceRef.current) {
            await pcRef.current.addIceCandidate(new RTCIceCandidate(candidate)).catch(() => {});
          }
          pendingIceRef.current = [];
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

      ws.onerror = () => {
        setErrorMessage('Unable to reach PC server. Check your Wi-Fi network or PC Server URL.');
      };

      ws.onclose = () => {
        setStatus('disconnected');
      };
    },
    [customServerUrl, detected.platform, deviceName, runningInApk, showRemoteFeedback, stopMirroring]
  );

  useEffect(() => {
    if (initialCode && initialCode.replace(/[^0-9A-Za-z]/g, '').length === 6) {
      connectToRoom(initialCode);
    }
    return () => {
      stopMirroring(false);
      wsRef.current?.close();
      if (remoteCmdTimerRef.current) {
        window.clearTimeout(remoteCmdTimerRef.current);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const startWebRtcStream = useCallback(
    async (source: 'screen' | 'camera', cameraFacing: 'environment' | 'user' = facingMode) => {
      if (status !== 'paired' && status !== 'streaming') {
        setErrorMessage('Pair with your PC first before starting the mirror stream.');
        return;
      }

      pulseHaptic();
      setErrorMessage(null);
      stopMirroring(false);

      try {
        let stream: MediaStream;
        const captureAudioForPc = audioMode === 'pc';

        if (source === 'screen') {
          if (!navigator.mediaDevices?.getDisplayMedia) {
            throw new Error(
              'Screen capture requires Android Chrome/Edge (or use USB Cable launcher on your PC for 60–120 fps mirroring).'
            );
          }
          stream = await navigator.mediaDevices.getDisplayMedia({
            video: {
              width: { ideal: preset.maxWidth },
              height: { ideal: preset.maxHeight },
              frameRate: { ideal: preset.frameRate, max: preset.frameRate },
            },
            audio: captureAudioForPc
              ? {
                  echoCancellation: false,
                  noiseSuppression: false,
                  autoGainControl: false,
                }
              : false,
          });
        } else {
          stream = await navigator.mediaDevices.getUserMedia({
            video: {
              facingMode: { ideal: cameraFacing },
              width: { ideal: preset.maxWidth },
              height: { ideal: preset.maxHeight },
              frameRate: { ideal: preset.frameRate },
            },
            audio: captureAudioForPc,
          });
        }

        streamRef.current = stream;
        if (previewRef.current) {
          previewRef.current.srcObject = stream;
          previewRef.current.play().catch(() => {});
        }

        const videoTrack = stream.getVideoTracks()[0];
        if (videoTrack) {
          if ('contentHint' in videoTrack) {
            videoTrack.contentHint = preset.contentHint;
          }
          videoTrack.onended = () => {
            stopMirroring(true);
          };
        }

        const pc = new RTCPeerConnection(RTC_CONFIG);
        pcRef.current = pc;

        pc.onicecandidate = (e) => {
          if (e.candidate) {
            sendWs({ type: 'webrtc:ice', payload: e.candidate.toJSON() });
          }
        };

        pc.onconnectionstatechange = () => {
          if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') {
            setErrorMessage('Stream connection interrupted. Tap Mirror Phone Screen to reconnect.');
          }
        };

        stream.getTracks().forEach((track) => {
          pc.addTrack(track, stream);
        });

        preferLowLatencyVideoCodecs(pc);

        const offer = await pc.createOffer();
        await pc.setLocalDescription(offer);
        sendWs({ type: 'webrtc:offer', payload: pc.localDescription });

        await applySenderEncodingTuning(pc, preset.maxBitrateKbps, preset.frameRate, preset.contentHint);

        const settings = videoTrack?.getSettings();
        sendWs({
          type: 'stream:meta',
          meta: {
            sourceType: source,
            width: settings?.width || preset.maxWidth,
            height: settings?.height || preset.maxHeight,
            fps: Math.round(settings?.frameRate || preset.frameRate),
            audioEnabled: stream.getAudioTracks().length > 0,
            facingMode: source === 'camera' ? cameraFacing : undefined,
          },
        });

        setActiveSource(source);
        setStatus('streaming');
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Unable to access screen or camera.';
        if (message.toLowerCase().includes('denied') || message.toLowerCase().includes('cancel')) {
          setErrorMessage('Capture permission was cancelled.');
        } else {
          setErrorMessage(message);
        }
        stopMirroring(false);
      }
    },
    [audioMode, facingMode, preset, sendWs, status, stopMirroring]
  );

  const toggleAudioRouting = (mode: AudioOutputMode) => {
    pulseHaptic();
    setAudioMode(mode);
    sendWs({ type: 'audio:mode', mode });
  };

  const handleSaveServerUrl = () => {
    pulseHaptic();
    try {
      window.localStorage.setItem(CUSTOM_SERVER_STORAGE_KEY, customServerUrl.trim());
    } catch {
      // Ignore
    }
    setServerSavedNotice(true);
    setTimeout(() => setServerSavedNotice(false), 1800);
  };

  const handlePushClipboard = () => {
    const trimmed = clipboardDraft.trim();
    if (!trimmed) return;
    pulseHaptic();
    sendWs({
      type: 'clipboard:push',
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      text: trimmed,
    });
    setClipboardDraft('');
  };

  const handleCopyItem = async (item: ClipboardItem) => {
    try {
      await navigator.clipboard.writeText(item.text);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F4F0] dark:bg-[#08090C] text-[#111318] dark:text-[#F5F5F2] flex flex-col">
      {/* Compact 52px Mobile App Bar */}
      <header className="sticky top-0 z-30 h-[52px] px-4 border-b border-[#DCDCD4] dark:border-[#202430] bg-white/90 dark:bg-[#101218]/90 backdrop-blur-md flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <BrandMark className="w-5 h-5 text-[#111318] dark:text-[#F5F5F2] shrink-0" />
          <span className="font-semibold text-base tracking-tight whitespace-nowrap shrink-0">
            DeskCast
          </span>
          <span className="text-xs text-[#5A606E] dark:text-[#8E94A3] truncate">
            · {status === 'streaming' ? 'Live' : status === 'paired' ? 'Paired' : 'Phone'}
          </span>
        </div>

        {!runningInApk && (
          <button
            type="button"
            onClick={onExitSenderMode}
            className="h-9 px-3 rounded-lg border border-[#DCDCD4] dark:border-[#292E3C] text-xs font-medium text-[#111318] dark:text-[#E2E4EA] hover:bg-[#EAEAE4] dark:hover:bg-[#171A22] inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            PC View
          </button>
        )}
      </header>

      {/* Scrollable Content Viewport (with bottom padding for fixed thumb bar) */}
      <main className="flex-1 w-full max-w-xl mx-auto px-4 pt-5 pb-24 flex flex-col gap-5">
        {lastRemoteCommand && (
          <div className="rounded-xl bg-[#FFF1F2] dark:bg-[#231017] border border-[#E11D48]/50 px-4 py-3 text-sm text-[#9F1239] dark:text-[#FDA4AF] font-medium text-center">
            {lastRemoteCommand}
          </div>
        )}

        {errorMessage && (
          <div className="rounded-xl bg-[#FEF2F2] dark:bg-[#2A1418] border border-[#EF4444]/40 px-4 py-3 text-sm text-[#B91C1C] dark:text-[#FECACA]">
            {errorMessage}
          </div>
        )}

        {/* TAB 1: MIRROR & PAIRING */}
        {mobileTab === 'mirror' && (
          <>
            <section className="studio-panel rounded-2xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#222633] p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <h1 className="text-base font-semibold">Pair with PC Receiver</h1>
                  <p className="text-xs text-[#5A606E] dark:text-[#9499A6] mt-0.5">
                    {status === 'paired' || status === 'streaming'
                      ? `Connected to ${receiverName}`
                      : 'Enter the 6-digit code shown on your PC'}
                  </p>
                </div>
                {(status === 'paired' || status === 'streaming') && (
                  <span className="text-xs font-semibold text-[#10B981] whitespace-nowrap">
                    {status === 'streaming' ? 'Streaming' : 'Paired'}
                  </span>
                )}
              </div>

              <div className="flex flex-col gap-3">
                <label className="flex flex-col gap-1.5">
                  <span className="text-xs text-[#5A606E] dark:text-[#9499A6]">6-Digit Pairing Code</span>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    value={roomCode}
                    onChange={(e) => setRoomCode(e.target.value.replace(/[^0-9A-Za-z]/g, '').slice(0, 6))}
                    placeholder="482915"
                    className="h-12 px-4 rounded-xl bg-[#F4F4F0] dark:bg-[#08090C] border border-[#DCDCD4] dark:border-[#292E3C] font-mono text-2xl text-center tracking-[0.25em] focus:outline-none focus:border-[#E11D48] tabular-nums"
                  />
                </label>

                <label className="flex flex-col gap-1.5">
                  <span className="text-xs text-[#5A606E] dark:text-[#9499A6]">Phone Name</span>
                  <input
                    type="text"
                    value={deviceName}
                    onChange={(e) => setDeviceName(e.target.value)}
                    placeholder="Nothing Phone (3a) Pro"
                    className="h-11 px-3.5 rounded-xl bg-[#F4F4F0] dark:bg-[#08090C] border border-[#DCDCD4] dark:border-[#292E3C] text-sm focus:outline-none focus:border-[#E11D48]"
                  />
                </label>
              </div>

              <button
                type="button"
                onClick={() => connectToRoom(roomCode)}
                disabled={status === 'connecting'}
                className="h-12 px-4 rounded-xl bg-[#E11D48] hover:bg-[#BE123C] active:scale-[0.99] disabled:opacity-60 text-white text-sm font-semibold transition-all flex items-center justify-center gap-2"
              >
                <Wifi className="w-4 h-4" />
                {status === 'connecting'
                  ? 'Connecting to PC...'
                  : status === 'paired' || status === 'streaming'
                    ? 'Reconnect Pairing'
                    : 'Pair Over Wi-Fi'}
              </button>
            </section>

            {/* Primary Mirroring Trigger Card */}
            <section className="studio-panel rounded-2xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#222633] p-5 flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">Live Mirror Control</h2>
                <span className="text-xs font-mono text-[#5A606E] dark:text-[#8E94A3] tabular-nums">
                  {audioMode === 'phone' ? 'Audio: Phone' : 'Audio: PC'} · {preset.frameRate} fps
                </span>
              </div>

              {status === 'streaming' ? (
                <div className="flex flex-col gap-3">
                  <div className="relative rounded-xl overflow-hidden bg-black border border-[#242834] aspect-video">
                    <video ref={previewRef} muted playsInline autoPlay className="w-full h-full object-contain" />
                  </div>
                  <div className="grid grid-cols-2 gap-2.5">
                    {activeSource === 'camera' && (
                      <button
                        type="button"
                        onClick={() => {
                          const next = facingMode === 'environment' ? 'user' : 'environment';
                          setFacingMode(next);
                          void startWebRtcStream('camera', next);
                        }}
                        className="h-12 px-4 rounded-xl bg-[#F4F4F0] dark:bg-[#171A22] border border-[#DCDCD4] dark:border-[#292E3C] text-sm font-medium flex items-center justify-center gap-2"
                      >
                        <RefreshCw className="w-4 h-4" />
                        Flip Lens
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => stopMirroring(true)}
                      className={`${activeSource === 'camera' ? '' : 'col-span-2'} h-12 px-4 rounded-xl bg-[#E11D48] hover:bg-[#BE123C] text-white text-sm font-semibold flex items-center justify-center gap-2`}
                    >
                      <Square className="w-4 h-4 fill-current" />
                      Stop Mirroring
                    </button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={() => void startWebRtcStream('screen')}
                    disabled={status !== 'paired'}
                    className="h-12 px-4 rounded-xl bg-[#E11D48] hover:bg-[#BE123C] disabled:bg-[#E2E2DC] dark:disabled:bg-[#1B1E28] disabled:text-[#8A8F9B] text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors"
                  >
                    <MonitorSmartphone className="w-4 h-4" />
                    Start Screen Mirror
                  </button>
                  <button
                    type="button"
                    onClick={() => void startWebRtcStream('camera')}
                    disabled={status !== 'paired'}
                    className="h-12 px-4 rounded-xl bg-[#F4F4F0] dark:bg-[#171A22] border border-[#DCDCD4] dark:border-[#292E3C] disabled:opacity-50 text-sm font-medium flex items-center justify-center gap-2 transition-colors"
                  >
                    <Camera className="w-4 h-4" />
                    Stream Camera Feed
                  </button>
                </div>
              )}
            </section>
          </>
        )}

        {/* TAB 2: AUDIO & VIDEO QUALITY */}
        {mobileTab === 'audio' && (
          <section className="studio-panel rounded-2xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#222633] p-5 flex flex-col gap-5">
            <div>
              <h1 className="text-base font-semibold">Audio Output &amp; Video Profile</h1>
              <p className="text-xs text-[#5A606E] dark:text-[#9499A6] mt-1">
                Keep sound on your Nothing Phone (3a) Pro stereo speakers for zero A/V drift when your PC has no speakers.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#EAEAE4] dark:bg-[#08090C] border border-[#DCDCD4] dark:border-[#222633]">
              <button
                type="button"
                onClick={() => toggleAudioRouting('phone')}
                className={`h-11 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  audioMode === 'phone'
                    ? 'bg-[#E11D48] text-white'
                    : 'text-[#5A606E] dark:text-[#9499A6]'
                }`}
              >
                <Smartphone className="w-4 h-4" />
                Phone Speakers
              </button>
              <button
                type="button"
                onClick={() => toggleAudioRouting('pc')}
                className={`h-11 px-3 rounded-lg text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors ${
                  audioMode === 'pc'
                    ? 'bg-[#E11D48] text-white'
                    : 'text-[#5A606E] dark:text-[#9499A6]'
                }`}
              >
                <Speaker className="w-4 h-4" />
                PC Speakers
              </button>
            </div>

            <div className="flex flex-col gap-2.5">
              <span className="text-xs font-medium text-[#5A606E] dark:text-[#9499A6]">Zero-Delay Video Preset</span>
              {QUALITY_PRESETS.map((p) => {
                const selected = p.id === preset.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      pulseHaptic();
                      setPreset(p);
                    }}
                    className={`p-4 rounded-xl border text-left transition-colors ${
                      selected
                        ? 'bg-[#FFF1F2] dark:bg-[#231017] border-[#E11D48]'
                        : 'bg-[#F4F4F0] dark:bg-[#0C0E13] border-[#DCDCD4] dark:border-[#242834]'
                    }`}
                  >
                    <div className="text-xs font-semibold font-mono tabular-nums">{p.label}</div>
                    <div className="text-xs text-[#5A606E] dark:text-[#9499A6] mt-1">{p.summary}</div>
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* TAB 3: CLIPBOARD SYNC */}
        {mobileTab === 'clipboard' && (
          <section className="studio-panel rounded-2xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#222633] p-5 flex flex-col gap-4">
            <div>
              <h1 className="text-base font-semibold">Two-Way Clipboard</h1>
              <p className="text-xs text-[#5A606E] dark:text-[#9499A6] mt-0.5">
                Share YouTube or movie links instantly with your PC.
              </p>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={clipboardDraft}
                onChange={(e) => setClipboardDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handlePushClipboard();
                }}
                placeholder="Paste URL or note..."
                disabled={status !== 'paired' && status !== 'streaming'}
                className="flex-1 h-12 px-3.5 rounded-xl bg-[#F4F4F0] dark:bg-[#08090C] border border-[#DCDCD4] dark:border-[#292E3C] text-sm focus:outline-none focus:border-[#E11D48] disabled:opacity-50"
              />
              <button
                type="button"
                onClick={handlePushClipboard}
                disabled={(status !== 'paired' && status !== 'streaming') || !clipboardDraft.trim()}
                className="h-12 px-4 rounded-xl bg-[#E11D48] hover:bg-[#BE123C] disabled:opacity-40 text-white text-sm font-semibold inline-flex items-center gap-1.5 shrink-0"
              >
                <Send className="w-4 h-4" />
                Send
              </button>
            </div>

            {clipboardItems.length === 0 ? (
              <div className="py-8 text-center text-xs text-[#6B7180] dark:text-[#7F8594]">
                No shared links yet. Pair with your PC to sync clipboard items.
              </div>
            ) : (
              <div className="divide-y divide-[#ECECE6] dark:divide-[#1C202A]">
                {clipboardItems.map((item) => (
                  <div key={item.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm truncate">{item.text}</p>
                      <p className="text-xs text-[#6B7180] dark:text-[#7F8594] mt-0.5 font-mono tabular-nums">
                        {item.deviceName} · {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleCopyItem(item)}
                      className="h-10 px-3 rounded-lg bg-[#F4F4F0] dark:bg-[#171A22] border border-[#DCDCD4] dark:border-[#292E3C] text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
                    >
                      {copiedId === item.id ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                      {copiedId === item.id ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>
        )}

        {/* TAB 4: PC SERVER URL (FOR INSTALLED ANDROID APK) */}
        {mobileTab === 'server' && (
          <section className="studio-panel rounded-2xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#222633] p-5 flex flex-col gap-4">
            <div>
              <h1 className="text-base font-semibold">PC Server Address (Android APK)</h1>
              <p className="text-xs text-[#5A606E] dark:text-[#9499A6] mt-1 leading-relaxed">
                When running the installed DeskCast APK on your Nothing Phone (3a) Pro, enter your PC’s DeskCast address below (leave blank when using the browser directly).
              </p>
            </div>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-[#5A606E] dark:text-[#9499A6]">DeskCast Server URL</span>
              <input
                type="url"
                value={customServerUrl}
                onChange={(e) => setCustomServerUrl(e.target.value)}
                placeholder="http://192.168.1.10:3000 or https://..."
                className="h-12 px-3.5 rounded-xl bg-[#F4F4F0] dark:bg-[#08090C] border border-[#DCDCD4] dark:border-[#292E3C] font-mono text-xs focus:outline-none focus:border-[#E11D48]"
              />
            </label>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setCustomServerUrl('http://127.0.0.1:3000')}
                className="h-11 px-3 rounded-xl bg-[#F4F4F0] dark:bg-[#171A22] border border-[#DCDCD4] dark:border-[#292E3C] text-xs font-medium"
              >
                Use USB Tunnel (127.0.0.1)
              </button>
              <button
                type="button"
                onClick={handleSaveServerUrl}
                className="h-11 px-3 rounded-xl bg-[#E11D48] hover:bg-[#BE123C] text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
              >
                {serverSavedNotice ? <Check className="w-4 h-4" /> : <Server className="w-4 h-4" />}
                {serverSavedNotice ? 'Saved' : 'Save Server'}
              </button>
            </div>
          </section>
        )}
      </main>

      {/* Fixed Thumb-Zone Bottom Tab Bar (64px) */}
      <nav
        aria-label="Phone navigation"
        className="fixed bottom-0 left-0 right-0 z-40 h-16 bg-white/92 dark:bg-[#101218]/92 backdrop-blur-md border-t border-[#DCDCD4] dark:border-[#202430] grid grid-cols-4 items-center"
      >
        {(
          [
            { id: 'mirror', label: 'Mirror', icon: MonitorSmartphone },
            { id: 'audio', label: 'Audio', icon: SlidersHorizontal },
            { id: 'clipboard', label: 'Clipboard', icon: ClipboardList },
            { id: 'server', label: 'PC Server', icon: Server },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = mobileTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => {
                pulseHaptic();
                setMobileTab(tab.id);
              }}
              className={`h-full flex flex-col items-center justify-center gap-1 transition-colors ${
                active
                  ? 'text-[#E11D48]'
                  : 'text-[#5A606E] dark:text-[#8E94A3]'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="text-[11px] font-medium tracking-tight">{tab.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
