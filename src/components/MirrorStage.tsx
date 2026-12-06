import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Cable,
  Camera,
  Check,
  Copy,
  Home,
  Maximize2,
  Minimize2,
  Monitor,
  Pause,
  Play,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Smartphone,
  Speaker,
  Square,
  Video,
  Volume1,
  Volume2,
  Wifi,
} from 'lucide-react';
import type {
  AdbStatus,
  AndroidActionId,
  AudioOutputMode,
  KeyBinding,
  LiveStreamStats,
  PeerMeta,
  SeekMethod,
  StreamMeta,
  ViewportFitMode,
} from '../types';
import {
  findMatchingBinding,
  formatKeycapLabel,
  getActionShortLabel,
} from '../lib/keymap';
import { QrCodeBox } from './QrCodeBox';

interface MirrorStageProps {
  roomCode: string;
  senderUrl: string;
  peerConnected: boolean;
  peerMeta: PeerMeta | null;
  activeStream: MediaStream | null;
  streamMeta: StreamMeta | null;
  streamStats: LiveStreamStats | null;
  audioMode: AudioOutputMode;
  onChangeAudioMode: (mode: AudioOutputMode) => void;
  seekSeconds: number;
  onChangeSeekSeconds: (sec: number) => void;
  seekMethod: SeekMethod;
  onChangeSeekMethod: (method: SeekMethod) => void;
  keyBindings: KeyBinding[];
  onAndroidAction: (action: AndroidActionId, orientation: 'portrait' | 'landscape') => Promise<string>;
  adbStatus: AdbStatus;
  isRecording: boolean;
  recordingDurationSec: number;
  onSnapshot: (videoEl: HTMLVideoElement | null) => void;
  onToggleRecording: () => void;
  onDisconnectStream: () => void;
  onStartLocalPreview: () => void;
  onOpenUsbTab: () => void;
  onOpenWifiTab: () => void;
  onPointerPulse: (x: number, y: number) => void;
}

export function MirrorStage({
  roomCode,
  senderUrl,
  peerConnected,
  peerMeta,
  activeStream,
  streamMeta,
  streamStats,
  audioMode,
  onChangeAudioMode,
  seekSeconds,
  onChangeSeekSeconds,
  seekMethod,
  onChangeSeekMethod,
  keyBindings,
  onAndroidAction,
  adbStatus,
  isRecording,
  recordingDurationSec,
  onSnapshot,
  onToggleRecording,
  onDisconnectStream,
  onStartLocalPreview,
  onOpenUsbTab,
  onOpenWifiTab,
  onPointerPulse,
}: MirrorStageProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const stageContainerRef = useRef<HTMLDivElement | null>(null);

  const [rotation, setRotation] = useState<0 | 90 | 180 | 270>(0);
  const [fitMode, setFitMode] = useState<ViewportFitMode>('contain');
  const [showBezel, setShowBezel] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isPausedVisual, setIsPausedVisual] = useState(false);
  const [osdBadge, setOsdBadge] = useState<{ label: string; sub: string; side: 'left' | 'center' | 'right' } | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);
  const [pointerRipple, setPointerRipple] = useState<{ x: number; y: number } | null>(null);
  const osdTimeoutRef = useRef<number | null>(null);

  const isLandscape =
    rotation === 90 ||
    rotation === 270 ||
    (streamStats ? streamStats.width > streamStats.height : false) ||
    (streamMeta ? streamMeta.width > streamMeta.height : false);

  const currentOrientation: 'portrait' | 'landscape' = isLandscape ? 'landscape' : 'portrait';

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    if (activeStream) {
      video.srcObject = activeStream;
      video.muted = audioMode === 'phone';
      video.play().catch(() => {});
    } else {
      video.srcObject = null;
    }
  }, [activeStream, audioMode]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.muted = audioMode === 'phone';
    }
  }, [audioMode]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const flashOsd = (label: string, sub: string, side: 'left' | 'center' | 'right' = 'center') => {
    setOsdBadge({ label, sub, side });
    if (osdTimeoutRef.current) window.clearTimeout(osdTimeoutRef.current);
    osdTimeoutRef.current = window.setTimeout(() => setOsdBadge(null), 1100);
  };

  const triggerAction = async (action: AndroidActionId) => {
    if (action === 'play_pause') {
      setIsPausedVisual((prev) => !prev);
    }
    const channel = await onAndroidAction(action, currentOrientation);
    const side = action === 'seek_back' ? 'left' : action === 'seek_forward' ? 'right' : 'center';
    const label =
      action === 'play_pause'
        ? isPausedVisual
          ? 'Play'
          : 'Pause'
        : getActionShortLabel(action, seekSeconds);
    flashOsd(label, channel, side);
  };

  // Dynamic PC keyboard listener powered by the user's custom KeyBinding store
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const matched = findMatchingBinding(keyBindings, e.key);
      if (matched) {
        e.preventDefault();
        void triggerAction(matched.action);
        return;
      }

      if (e.key === 'm' || e.key === 'M') {
        e.preventDefault();
        const next: AudioOutputMode = audioMode === 'phone' ? 'pc' : 'phone';
        onChangeAudioMode(next);
        flashOsd(next === 'phone' ? 'Audio: Phone' : 'Audio: PC', 'Output switched', 'center');
      } else if (e.key === 'f' || e.key === 'F') {
        e.preventDefault();
        void toggleFullscreen();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keyBindings, audioMode, seekSeconds, seekMethod, currentOrientation, isPausedVisual]);

  const toggleFullscreen = async () => {
    const el = stageContainerRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen restriction inside iframe
    }
  };

  const handleCopySenderUrl = async () => {
    try {
      await navigator.clipboard.writeText(senderUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 1600);
    } catch {
      // Ignore
    }
  };

  const handleVideoClick = (e: React.MouseEvent<HTMLVideoElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = (e.clientX - rect.left) / rect.width;
    const y = (e.clientY - rect.top) / rect.height;
    setPointerRipple({ x: x * 100, y: y * 100 });
    onPointerPulse(x, y);
    setTimeout(() => setPointerRipple(null), 600);
  };

  const formatTimer = (sec: number) => {
    const mins = Math.floor(sec / 60);
    const rem = sec % 60;
    return `${String(mins).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  const getKeyFor = (action: AndroidActionId): string => {
    const found = keyBindings.find((b) => b.action === action && b.enabled);
    return found ? formatKeycapLabel(found.key) : 'Off';
  };

  const formattedCode = roomCode ? `${roomCode.slice(0, 3)}-${roomCode.slice(3)}` : '------';

  return (
    <div ref={stageContainerRef} className="flex-1 flex flex-col min-h-0 bg-[#F5F5F2] dark:bg-[#090A0D]">
      {/* Live Video & Android Control Strip */}
      <div className="px-5 py-2.5 border-b border-[#DCDCD4] dark:border-[#242834] bg-white dark:bg-[#111318] flex flex-wrap items-center justify-between gap-3">
        {/* Left: Audio Output Switch */}
        <div className="flex items-center gap-3 flex-wrap">
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#EBEBE6] dark:bg-[#090A0D] border border-[#DCDCD4] dark:border-[#242834]">
            <button
              type="button"
              onClick={() => onChangeAudioMode('phone')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                audioMode === 'phone'
                  ? 'bg-[#E11D48] text-white'
                  : 'text-[#5A606E] dark:text-[#9499A6] hover:text-[#111318] dark:hover:text-white'
              }`}
              title="Keep audio on your Nothing Phone speakers (zero delay)"
            >
              <Smartphone className="w-3.5 h-3.5" />
              Audio: Phone
            </button>
            <button
              type="button"
              onClick={() => onChangeAudioMode('pc')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
                audioMode === 'pc'
                  ? 'bg-[#E11D48] text-white'
                  : 'text-[#5A606E] dark:text-[#9499A6] hover:text-[#111318] dark:hover:text-white'
              }`}
              title="Route audio to PC speakers or headphones"
            >
              <Speaker className="w-3.5 h-3.5" />
              Audio: PC
            </button>
          </div>
        </div>

        {/* Center: 1-Tap 10s Seek, Playback & Android Nav */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => void triggerAction('seek_back')}
            className="h-8 px-2.5 rounded-md bg-[#F5F5F2] dark:bg-[#181B22] hover:bg-[#EAEAE4] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] text-xs font-medium text-[#111318] dark:text-[#F5F5F2] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 tabular-nums"
            title={`1-Tap Rewind ${seekSeconds}s (${getKeyFor('seek_back')})`}
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#E11D48]" />
            −{seekSeconds}s
          </button>

          <button
            type="button"
            onClick={() => void triggerAction('play_pause')}
            className="h-8 px-3 rounded-md bg-[#F5F5F2] dark:bg-[#181B22] hover:bg-[#EAEAE4] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] text-xs font-medium text-[#111318] dark:text-[#F5F5F2] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            title={`Play / Pause (${getKeyFor('play_pause')})`}
          >
            {isPausedVisual ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5" />}
            Play / Pause
          </button>

          <button
            type="button"
            onClick={() => void triggerAction('seek_forward')}
            className="h-8 px-2.5 rounded-md bg-[#F5F5F2] dark:bg-[#181B22] hover:bg-[#EAEAE4] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] text-xs font-medium text-[#111318] dark:text-[#F5F5F2] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 tabular-nums"
            title={`1-Tap Forward ${seekSeconds}s (${getKeyFor('seek_forward')})`}
          >
            +{seekSeconds}s
            <RotateCw className="w-3.5 h-3.5 text-[#E11D48]" />
          </button>

          <span className="h-4 w-px bg-[#DCDCD4] dark:bg-[#242834] mx-0.5 hidden sm:inline-block" />

          <button
            type="button"
            onClick={() => void triggerAction('back')}
            className="h-8 px-2.5 rounded-md bg-[#F5F5F2] dark:bg-[#181B22] hover:bg-[#EAEAE4] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] text-xs font-medium text-[#111318] dark:text-[#E2E4EA] flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
            title={`Android Back (${getKeyFor('back')})`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>

          <button
            type="button"
            onClick={() => void triggerAction('home')}
            className="h-8 w-8 rounded-md bg-[#F5F5F2] dark:bg-[#181B22] hover:bg-[#EAEAE4] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] text-[#373C47] dark:text-[#D4D7DF] flex items-center justify-center transition-colors shrink-0"
            title={`Android Home (${getKeyFor('home')})`}
            aria-label="Android Home"
          >
            <Home className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void triggerAction('vol_down')}
            className="h-8 w-8 rounded-md bg-[#F5F5F2] dark:bg-[#181B22] hover:bg-[#EAEAE4] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] text-[#373C47] dark:text-[#D4D7DF] flex items-center justify-center transition-colors shrink-0"
            title={`Volume Down (${getKeyFor('vol_down')})`}
            aria-label="Phone Volume Down"
          >
            <Volume1 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void triggerAction('vol_up')}
            className="h-8 w-8 rounded-md bg-[#F5F5F2] dark:bg-[#181B22] hover:bg-[#EAEAE4] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] text-[#373C47] dark:text-[#D4D7DF] flex items-center justify-center transition-colors shrink-0"
            title={`Volume Up (${getKeyFor('vol_up')})`}
            aria-label="Phone Volume Up"
          >
            <Volume2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Right: Viewport Tools */}
        <div className="flex items-center gap-1.5">
          {activeStream && (
            <>
              <button
                type="button"
                onClick={() => setRotation((prev) => ((prev + 90) % 360) as 0 | 90 | 180 | 270)}
                className="h-8 px-2.5 rounded-md bg-[#F5F5F2] dark:bg-[#181B22] hover:bg-[#EAEAE4] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] text-xs text-[#373C47] dark:text-[#D4D7DF] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCw className="w-3.5 h-3.5" />
                Rotate
              </button>

              <button
                type="button"
                onClick={() => setShowBezel((prev) => !prev)}
                className="h-8 px-2.5 rounded-md bg-[#F5F5F2] dark:bg-[#181B22] hover:bg-[#EAEAE4] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] text-xs text-[#373C47] dark:text-[#D4D7DF] transition-colors whitespace-nowrap shrink-0"
              >
                {showBezel ? 'Cinema View' : 'Phone Frame'}
              </button>

              <button
                type="button"
                onClick={() => setFitMode((prev) => (prev === 'contain' ? 'cover' : 'contain'))}
                className="h-8 px-2.5 rounded-md bg-[#F5F5F2] dark:bg-[#181B22] hover:bg-[#EAEAE4] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] text-xs text-[#373C47] dark:text-[#D4D7DF] transition-colors whitespace-nowrap shrink-0"
              >
                {fitMode === 'contain' ? 'Fit' : 'Fill'}
              </button>

              <button
                type="button"
                onClick={() => onSnapshot(videoRef.current)}
                className="h-8 px-2.5 rounded-md bg-[#F5F5F2] dark:bg-[#181B22] hover:bg-[#EAEAE4] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] text-xs text-[#373C47] dark:text-[#D4D7DF] flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Camera className="w-3.5 h-3.5" />
                Snapshot
              </button>

              <button
                type="button"
                onClick={onToggleRecording}
                className={`h-8 px-2.5 rounded-md text-xs font-medium flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  isRecording
                    ? 'bg-[#E11D48] hover:bg-[#BE123C] text-white'
                    : 'bg-[#F5F5F2] dark:bg-[#181B22] hover:bg-[#EAEAE4] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] text-[#373C47] dark:text-[#D4D7DF]'
                }`}
              >
                {isRecording ? <Square className="w-3 h-3 fill-current" /> : <Video className="w-3.5 h-3.5" />}
                {isRecording ? formatTimer(recordingDurationSec) : 'Record'}
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            className="h-8 w-8 rounded-md bg-[#F5F5F2] dark:bg-[#181B22] hover:bg-[#EAEAE4] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] text-[#373C47] dark:text-[#D4D7DF] flex items-center justify-center transition-colors shrink-0"
            title="Toggle Fullscreen (F)"
            aria-label="Toggle Fullscreen"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Main Dot-Matrix Studio Canvas */}
      <div className="flex-1 relative stage-grid flex items-center justify-center p-5 min-h-[440px] overflow-hidden">
        {osdBadge && (
          <div
            className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-30 px-5 py-3 rounded-xl bg-[#090A0D]/90 border border-[#E11D48]/50 text-center backdrop-blur-sm shadow-2xl ${
              osdBadge.side === 'left'
                ? 'left-10'
                : osdBadge.side === 'right'
                  ? 'right-10'
                  : 'left-1/2 -translate-x-1/2'
            }`}
          >
            <div className="text-xl font-semibold text-[#F5F5F2] font-mono tabular-nums">{osdBadge.label}</div>
            <div className="text-[11px] text-[#F59E0B] mt-0.5 font-medium">{osdBadge.sub}</div>
          </div>
        )}

        {activeStream ? (
          <div className="relative w-full h-full flex flex-col items-center justify-center">
            <div
              className={`relative flex items-center justify-center transition-transform duration-200 ${
                showBezel
                  ? 'rounded-[40px] bg-[#0B0C0F] p-2.5 border-[3px] border-[#353945] shadow-2xl max-h-full max-w-full'
                  : 'w-full h-full'
              }`}
              style={{
                transform: rotation !== 0 ? `rotate(${rotation}deg)` : undefined,
              }}
            >
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted={audioMode === 'phone'}
                onClick={handleVideoClick}
                className={`cursor-crosshair bg-black ${
                  showBezel ? 'rounded-[30px] max-h-[72vh] max-w-[78vw]' : 'max-h-[76vh] max-w-full w-full h-full rounded-lg'
                } ${fitMode === 'cover' ? 'object-cover' : 'object-contain'}`}
              />

              {pointerRipple && (
                <span
                  style={{ left: `${pointerRipple.x}%`, top: `${pointerRipple.y}%` }}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full border-2 border-[#E11D48] bg-[#E11D48]/20"
                />
              )}
            </div>

            <div className="mt-3 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-[#5A606E] dark:text-[#9499A6] font-mono tabular-nums">
              <span className="inline-flex items-center gap-1.5 text-[#10B981] font-sans font-semibold">
                <span className="w-1.5 h-1.5 rounded-full bg-[#10B981]" />
                Live
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-sans text-[#111318] dark:text-[#F5F5F2] font-medium">
                {peerMeta?.deviceName || (streamMeta?.sourceType === 'usb-video' ? 'USB Video Input' : 'Local Preview')}
              </span>
              {streamStats && streamStats.width > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>
                    {streamStats.width}×{streamStats.height}
                  </span>
                </>
              )}
              {streamStats && streamStats.fps > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{streamStats.fps} fps</span>
                </>
              )}
              {streamStats && streamStats.bitrateKbps > 0 && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{streamStats.bitrateKbps.toLocaleString()} kbps</span>
                </>
              )}
              {streamStats && streamStats.rttMs !== null && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>{streamStats.rttMs} ms</span>
                </>
              )}
              {streamStats && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-sans">{streamStats.transport}</span>
                </>
              )}
              <span aria-hidden="true">·</span>
              <button
                type="button"
                onClick={onDisconnectStream}
                className="font-sans text-[#E11D48] hover:underline underline-offset-2 font-medium"
              >
                End Stream
              </button>
            </div>
          </div>
        ) : (
          /* Clean 2-Column Pairing & Controls Console */
          <div className="w-full max-w-4xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            <div className="lg:col-span-7 rounded-xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#242834] p-6 flex flex-col justify-between gap-6">
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#E11D48]">Same Wi-Fi Mirroring</span>
                  <span className="text-xs text-[#5A606E] dark:text-[#9499A6]">
                    {peerConnected
                      ? `${peerMeta?.deviceName || 'Phone'} paired — tap Mirror on phone`
                      : 'Waiting for phone'}
                  </span>
                </div>
                <h1 className="text-2xl font-semibold text-[#111318] dark:text-[#F5F5F2] mt-2 tracking-tight">
                  Scan with your Nothing Phone (3a) Pro
                </h1>
                <p className="text-sm text-[#5A606E] dark:text-[#9499A6] mt-1.5 leading-relaxed">
                  Point your phone camera at the QR code or enter the 6-digit code. Audio stays on your phone speakers by default for zero video delay.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6">
                <QrCodeBox value={senderUrl} size={164} />

                <div className="flex-1 min-w-0 flex flex-col gap-3">
                  <div>
                    <div className="text-xs text-[#5A606E] dark:text-[#9499A6]">6-Digit Pairing Code</div>
                    <div className="text-3xl font-semibold font-mono tracking-wider text-[#111318] dark:text-[#F5F5F2] tabular-nums mt-0.5">
                      {formattedCode}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCopySenderUrl}
                      className="h-9 px-3.5 rounded-lg bg-[#F5F5F2] dark:bg-[#181B22] hover:bg-[#EAEAE4] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] text-xs font-medium text-[#111318] dark:text-white flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      {copiedLink ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedLink ? 'Link Copied' : 'Copy Phone Link'}
                    </button>
                    <button
                      type="button"
                      onClick={onOpenWifiTab}
                      className="h-9 px-3.5 rounded-lg text-xs font-medium text-[#5A606E] dark:text-[#9499A6] hover:text-[#111318] dark:hover:text-white transition-colors whitespace-nowrap"
                    >
                      Wi-Fi Settings
                    </button>
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-5 flex flex-col gap-4">
              <div className="rounded-xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#242834] p-5 flex-1 flex flex-col justify-between gap-4">
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-[#111318] dark:text-[#E2E4EA]">
                      USB Cable · Zero Video Delay
                    </span>
                    <span className="text-xs text-[#5A606E] dark:text-[#7F8594] font-mono">
                      {adbStatus.devices.length > 0 ? `${adbStatus.devices.length} ADB ready` : 'USB-C'}
                    </span>
                  </div>
                  <h2 className="text-base font-semibold text-[#111318] dark:text-[#F5F5F2] mt-1.5">
                    60–120 fps USB + Custom Key Mapper
                  </h2>
                  <p className="text-xs text-[#5A606E] dark:text-[#9499A6] mt-1 leading-relaxed">
                    Bind any PC key to Android Play/Pause, 1-tap {seekSeconds}s seek, Back, Home, or Recents and export your Nothing Phone (3a) Pro launcher.
                  </p>
                </div>

                <div className="flex flex-col gap-2">
                  <button
                    type="button"
                    onClick={onOpenUsbTab}
                    className="h-10 px-4 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] text-white text-xs font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <Cable className="w-4 h-4" />
                    Open USB Cable &amp; Keyboard Mapping
                  </button>
                  <button
                    type="button"
                    onClick={onStartLocalPreview}
                    className="h-9 px-4 rounded-lg bg-[#F5F5F2] dark:bg-[#181B22] hover:bg-[#EAEAE4] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] text-[#111318] dark:text-[#D4D7DF] text-xs font-medium flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    Test Viewport with a Local Window
                  </button>
                </div>
              </div>

              {/* Dynamic Sculpted Keycap Legend */}
              <div className="rounded-xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#242834] p-4 flex flex-col gap-3">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#111318] dark:text-[#F5F5F2]">Active PC Keymap</span>
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label="Seek step duration"
                      value={seekSeconds}
                      onChange={(e) => onChangeSeekSeconds(Number(e.target.value))}
                      className="h-7 px-2 rounded bg-[#F5F5F2] dark:bg-[#090A0D] border border-[#DCDCD4] dark:border-[#262B38] text-xs text-[#111318] dark:text-[#E2E4EA] font-mono tabular-nums focus:outline-none"
                    >
                      <option value={5}>5s</option>
                      <option value={10}>10s</option>
                      <option value={15}>15s</option>
                      <option value={30}>30s</option>
                    </select>
                    <select
                      aria-label="Seek method"
                      value={seekMethod}
                      onChange={(e) => onChangeSeekMethod(e.target.value as SeekMethod)}
                      className="h-7 px-2 rounded bg-[#F5F5F2] dark:bg-[#090A0D] border border-[#DCDCD4] dark:border-[#262B38] text-xs text-[#111318] dark:text-[#E2E4EA] focus:outline-none"
                    >
                      <option value="double-tap">Double-Tap</option>
                      <option value="media-keys">J / L Keys</option>
                    </select>
                    <button
                      type="button"
                      onClick={onOpenUsbTab}
                      className="h-7 px-2 rounded text-[11px] font-medium text-[#E11D48] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                      Edit
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  <div className="flex items-center justify-between text-[#5A606E] dark:text-[#9499A6]">
                    <span>Rewind {seekSeconds}s</span>
                    <kbd className="keycap font-mono text-[11px] text-[#111318] dark:text-[#F5F5F2] bg-[#F3F3EE] dark:bg-[#1C2029] px-1.5 py-0.5 rounded border border-[#CECEC6] dark:border-[#323847]">
                      {getKeyFor('seek_back')}
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between text-[#5A606E] dark:text-[#9499A6]">
                    <span>Forward {seekSeconds}s</span>
                    <kbd className="keycap font-mono text-[11px] text-[#111318] dark:text-[#F5F5F2] bg-[#F3F3EE] dark:bg-[#1C2029] px-1.5 py-0.5 rounded border border-[#CECEC6] dark:border-[#323847]">
                      {getKeyFor('seek_forward')}
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between text-[#5A606E] dark:text-[#9499A6]">
                    <span>Play / Pause</span>
                    <kbd className="keycap font-mono text-[11px] text-[#111318] dark:text-[#F5F5F2] bg-[#F3F3EE] dark:bg-[#1C2029] px-1.5 py-0.5 rounded border border-[#CECEC6] dark:border-[#323847]">
                      {getKeyFor('play_pause')}
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between text-[#5A606E] dark:text-[#9499A6]">
                    <span>Android Back</span>
                    <kbd className="keycap font-mono text-[11px] text-[#111318] dark:text-[#F5F5F2] bg-[#F3F3EE] dark:bg-[#1C2029] px-1.5 py-0.5 rounded border border-[#CECEC6] dark:border-[#323847]">
                      {getKeyFor('back')}
                    </kbd>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Quiet Helper Strip */}
      <div className="px-5 py-2 border-t border-[#DCDCD4] dark:border-[#242834] bg-white dark:bg-[#0D0F14] flex flex-wrap items-center justify-between gap-3 text-xs text-[#5A606E] dark:text-[#7F8594]">
        <div className="flex items-center gap-2">
          <Wifi className="w-3.5 h-3.5" />
          <span>
            Room <span className="font-mono text-[#111318] dark:text-[#E2E4EA] tabular-nums">{formattedCode}</span>
          </span>
          <span aria-hidden="true">·</span>
          <span>
            {adbStatus.devices.length > 0
              ? `ADB keyboard remote active (${adbStatus.devices[0].model})`
              : peerConnected
                ? `Wi-Fi keyboard remote paired (${peerMeta?.deviceName || 'Phone'})`
                : 'Custom PC keymap active'}
          </span>
        </div>
        <div className="font-mono text-[11px] tabular-nums">
          {getKeyFor('seek_back')} / {getKeyFor('seek_forward')} ±{seekSeconds}s · {getKeyFor('play_pause')} Pause · {getKeyFor('back')} Back · M Audio · F Fullscreen
        </div>
      </div>
    </div>
  );
}
