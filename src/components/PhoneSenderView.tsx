import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  ClipboardCopy,
  MonitorSmartphone,
  RefreshCw,
  Send,
  Smartphone,
  Speaker,
  Square,
  Volume2,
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
  detectDeviceLabel,
  getWebSocketUrl,
  preferLowLatencyVideoCodecs,
  RTC_CONFIG,
} from '../lib/webrtc';

interface PhoneSenderViewProps {
  initialCode: string;
  onExitSenderMode: () => void;
}

export function PhoneSenderView({ initialCode, onExitSenderMode }: PhoneSenderViewProps) {
  const detected = detectDeviceLabel();
  const [roomCode, setRoomCode] = useState(initialCode.replace(/[^0-9A-Za-z]/g, '').slice(0, 6));
  const [deviceName, setDeviceName] = useState(detected.deviceName);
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
    setLastRemoteCommand(`PC pressed ${getActionShortLabel(event.action, event.seconds)}`);
    if (remoteCmdTimerRef.current) {
      window.clearTimeout(remoteCmdTimerRef.current);
    }
    remoteCmdTimerRef.current = window.setTimeout(() => {
      setLastRemoteCommand(null);
    }, 2400);
  }, []);

  const connectToRoom = useCallback(
    (codeToJoin: string) => {
      const cleaned = codeToJoin.replace(/[^0-9A-Za-z]/g, '').slice(0, 6);
      if (cleaned.length !== 6) {
        setErrorMessage('Enter the 6-digit pairing code shown on your PC.');
        return;
      }

      setErrorMessage(null);
      setStatus('connecting');

      if (wsRef.current) {
        wsRef.current.close();
      }

      const ws = new WebSocket(getWebSocketUrl());
      wsRef.current = ws;

      ws.onopen = () => {
        ws.send(
          JSON.stringify({
            type: 'room:join',
            code: cleaned,
            deviceName: deviceName.trim() || 'Nothing Phone (3a) Pro',
            platform: detected.platform,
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
          setErrorMessage('PC receiver closed the session. Re-enter the code to reconnect.');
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
        setErrorMessage('Connection lost. Make sure both devices are on the same Wi-Fi network.');
      };

      ws.onclose = () => {
        setStatus('disconnected');
      };
    },
    [detected.platform, deviceName, showRemoteFeedback, stopMirroring]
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

      setErrorMessage(null);
      stopMirroring(false);

      try {
        let stream: MediaStream;
        const captureAudioForPc = audioMode === 'pc';

        if (source === 'screen') {
          if (!navigator.mediaDevices?.getDisplayMedia) {
            throw new Error(
              'Screen capture in the browser requires Android Chrome/Edge (or use USB Cable Zero-Delay mode for full Nothing Phone mirroring).'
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
            setErrorMessage('Stream connection interrupted. Tap Start Mirror to reconnect.');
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
    setAudioMode(mode);
    sendWs({ type: 'audio:mode', mode });
  };

  const handlePushClipboard = () => {
    const trimmed = clipboardDraft.trim();
    if (!trimmed) return;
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
    <div className="min-h-screen bg-[#F5F5F2] dark:bg-[#090A0D] text-[#111318] dark:text-[#F5F5F2] flex flex-col">
      <header className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-[#DCDCD4] dark:border-[#242834] bg-white dark:bg-[#111318]">
        <div className="flex items-center gap-3 min-w-0">
          <span className="font-semibold text-base tracking-tight whitespace-nowrap shrink-0">
            DeskCast
          </span>
          <span className="text-[#8A8F9B]" aria-hidden="true">/</span>
          <span className="text-sm text-[#5A606E] dark:text-[#9499A6] truncate">Phone Sender</span>
        </div>
        <button
          type="button"
          onClick={onExitSenderMode}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#DCDCD4] dark:border-[#2A2F3D] text-xs font-medium text-[#111318] dark:text-[#E2E4EA] hover:bg-[#EBEBE6] dark:hover:bg-[#181B22] transition-colors whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          PC Receiver
        </button>
      </header>

      <main className="flex-1 w-full max-w-lg mx-auto px-5 py-6 flex flex-col gap-6">
        {lastRemoteCommand && (
          <div className="rounded-lg bg-[#FFF1F2] dark:bg-[#231017] border border-[#E11D48]/50 px-4 py-2.5 text-sm text-[#9F1239] dark:text-[#FDA4AF] font-medium text-center">
            {lastRemoteCommand}
          </div>
        )}

        {errorMessage && (
          <div className="rounded-lg bg-[#FEF2F2] dark:bg-[#2A1418] border border-[#EF4444]/40 px-4 py-3 text-sm text-[#B91C1C] dark:text-[#FECACA]">
            {errorMessage}
          </div>
        )}

        <section className="rounded-xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#242834] p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h1 className="text-base font-semibold">Pair with PC Receiver</h1>
              <p className="text-xs text-[#5A606E] dark:text-[#9499A6] mt-0.5">
                {status === 'paired' || status === 'streaming'
                  ? `Connected to ${receiverName} · Code ${roomCode.slice(0, 3)}-${roomCode.slice(3)}`
                  : 'Enter the 6-digit code shown on your computer'}
              </p>
            </div>
            {(status === 'paired' || status === 'streaming') && (
              <span className="text-xs font-medium text-[#10B981] whitespace-nowrap">
                {status === 'streaming' ? 'Streaming' : 'Paired'}
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-[#5A606E] dark:text-[#9499A6]">6-Digit Pairing Code</span>
              <input
                type="text"
                inputMode="numeric"
                maxLength={6}
                value={roomCode}
                onChange={(e) => setRoomCode(e.target.value.replace(/[^0-9A-Za-z]/g, '').slice(0, 6))}
                placeholder="482915"
                className="h-11 px-3.5 rounded-lg bg-[#F5F5F2] dark:bg-[#090A0D] border border-[#DCDCD4] dark:border-[#2A2F3D] font-mono text-lg tracking-widest focus:outline-none focus:border-[#E11D48] tabular-nums"
              />
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-[#5A606E] dark:text-[#9499A6]">Phone Name</span>
              <input
                type="text"
                value={deviceName}
                onChange={(e) => setDeviceName(e.target.value)}
                placeholder="Nothing Phone (3a) Pro"
                className="h-11 px-3.5 rounded-lg bg-[#F5F5F2] dark:bg-[#090A0D] border border-[#DCDCD4] dark:border-[#2A2F3D] text-sm focus:outline-none focus:border-[#E11D48]"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={() => connectToRoom(roomCode)}
            disabled={status === 'connecting'}
            className="h-11 px-4 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] disabled:opacity-60 text-white text-sm font-medium transition-colors flex items-center justify-center gap-2"
          >
            <Wifi className="w-4 h-4" />
            {status === 'connecting'
              ? 'Connecting to PC...'
              : status === 'paired' || status === 'streaming'
                ? 'Reconnect Pairing'
                : 'Pair Over Wi-Fi'}
          </button>
        </section>

        <section className="rounded-xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#242834] p-5 flex flex-col gap-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold">Video Stream &amp; Audio Output</h2>
            <span className="text-xs text-[#E11D48] font-mono tabular-nums font-medium">{preset.frameRate} fps</span>
          </div>

          <div className="flex flex-col gap-2">
            <span className="text-xs text-[#5A606E] dark:text-[#9499A6]">Where should video audio play?</span>
            <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#EBEBE6] dark:bg-[#090A0D] border border-[#DCDCD4] dark:border-[#242834]">
              <button
                type="button"
                onClick={() => toggleAudioRouting('phone')}
                className={`h-10 px-3 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  audioMode === 'phone'
                    ? 'bg-[#E11D48] text-white'
                    : 'text-[#5A606E] dark:text-[#9499A6] hover:text-[#111318] dark:hover:text-white'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                Phone Speakers
              </button>
              <button
                type="button"
                onClick={() => toggleAudioRouting('pc')}
                className={`h-10 px-3 rounded-md text-xs font-medium flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                  audioMode === 'pc'
                    ? 'bg-[#E11D48] text-white'
                    : 'text-[#5A606E] dark:text-[#9499A6] hover:text-[#111318] dark:hover:text-white'
                }`}
              >
                <Speaker className="w-3.5 h-3.5" />
                PC Speakers
              </button>
            </div>
            <p className="text-xs text-[#5A606E] dark:text-[#9499A6]">
              {audioMode === 'phone'
                ? 'Audio stays directly on your Nothing Phone speakers (zero audio lag).'
                : 'Audio forwards to your PC over WebRTC (restart mirror if already streaming).'}
            </p>
          </div>

          <label className="flex flex-col gap-1.5">
            <span className="text-xs text-[#5A606E] dark:text-[#9499A6]">Latency &amp; Quality Profile</span>
            <select
              value={preset.id}
              onChange={(e) => {
                const found = QUALITY_PRESETS.find((p) => p.id === e.target.value);
                if (found) setPreset(found);
              }}
              className="h-11 px-3 rounded-lg bg-[#F5F5F2] dark:bg-[#090A0D] border border-[#DCDCD4] dark:border-[#2A2F3D] text-sm focus:outline-none focus:border-[#E11D48]"
            >
              {QUALITY_PRESETS.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.label}
                </option>
              ))}
            </select>
          </label>

          {status === 'streaming' ? (
            <div className="flex flex-col gap-3">
              <div className="relative rounded-lg overflow-hidden bg-black border border-[#242834] aspect-video">
                <video ref={previewRef} muted playsInline autoPlay className="w-full h-full object-contain" />
              </div>

              <div className="flex items-center gap-2">
                {activeSource === 'camera' && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = facingMode === 'environment' ? 'user' : 'environment';
                      setFacingMode(next);
                      void startWebRtcStream('camera', next);
                    }}
                    className="flex-1 h-11 px-4 rounded-lg bg-[#F5F5F2] dark:bg-[#181B22] border border-[#DCDCD4] dark:border-[#2A2F3D] text-sm font-medium flex items-center justify-center gap-2 transition-colors"
                  >
                    <RefreshCw className="w-4 h-4" />
                    Flip Camera
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => stopMirroring(true)}
                  className="flex-1 h-11 px-4 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors"
                >
                  <Square className="w-4 h-4 fill-current" />
                  Stop Mirroring
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => void startWebRtcStream('screen')}
                disabled={status !== 'paired'}
                className="h-12 px-4 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] disabled:bg-[#E2E2DC] dark:disabled:bg-[#1B1E28] disabled:text-[#8A8F9B] text-white text-sm font-medium flex items-center justify-center gap-2 transition-colors"
              >
                <MonitorSmartphone className="w-4 h-4" />
                Mirror Phone Screen
              </button>
              <button
                type="button"
                onClick={() => void startWebRtcStream('camera')}
                disabled={status !== 'paired'}
                className="h-12 px-4 rounded-lg bg-[#F5F5F2] dark:bg-[#181B22] hover:bg-[#EAEAE4] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] disabled:opacity-50 text-sm font-medium flex items-center justify-center gap-2 transition-colors"
              >
                <Camera className="w-4 h-4" />
                Stream Camera Feed
              </button>
            </div>
          )}

          <div className="pt-2 border-t border-[#DCDCD4] dark:border-[#242834] flex items-center gap-2 text-xs text-[#5A606E] dark:text-[#9499A6]">
            <Volume2 className="w-3.5 h-3.5 shrink-0 text-[#E11D48]" />
            <span>
              Tip: Use the USB Cable launcher on your PC for zero-delay movies and full custom ADB keyboard shortcuts.
            </span>
          </div>
        </section>

        <section className="rounded-xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#242834] p-5 flex flex-col gap-3">
          <h2 className="text-sm font-semibold">Send Video Link to PC</h2>
          <div className="flex gap-2">
            <input
              type="text"
              value={clipboardDraft}
              onChange={(e) => setClipboardDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handlePushClipboard();
              }}
              placeholder="Paste a link or text to sync..."
              disabled={status !== 'paired' && status !== 'streaming'}
              className="flex-1 h-11 px-3.5 rounded-lg bg-[#F5F5F2] dark:bg-[#090A0D] border border-[#DCDCD4] dark:border-[#2A2F3D] text-sm focus:outline-none focus:border-[#E11D48] disabled:opacity-50"
            />
            <button
              type="button"
              onClick={handlePushClipboard}
              disabled={(status !== 'paired' && status !== 'streaming') || !clipboardDraft.trim()}
              className="h-11 px-4 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] disabled:opacity-40 text-white text-sm font-medium flex items-center gap-1.5 transition-colors shrink-0"
            >
              <Send className="w-4 h-4" />
              Send
            </button>
          </div>

          {clipboardItems.length > 0 && (
            <div className="divide-y divide-[#ECECE6] dark:divide-[#1C202A] mt-1">
              {clipboardItems.slice(0, 5).map((item) => (
                <div key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm truncate">{item.text}</p>
                    <p className="text-xs text-[#6B7180] dark:text-[#7F8594] mt-0.5">
                      {item.deviceName} · {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopyItem(item)}
                    className="h-9 px-3 rounded-md bg-[#F5F5F2] dark:bg-[#181B22] border border-[#DCDCD4] dark:border-[#2A2F3D] text-xs flex items-center gap-1 shrink-0"
                  >
                    {copiedId === item.id ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <ClipboardCopy className="w-3.5 h-3.5" />}
                    {copiedId === item.id ? 'Copied' : 'Copy'}
                  </button>
                </div>
              ))}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
