import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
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
  const [osdBadge, setOsdBadge] = useState<{
    id: number;
    label: string;
    sub: string;
    side: 'left' | 'center' | 'right';
  } | null>(null);
  const [copiedKey, setCopiedKey] = useState<'link' | 'code' | null>(null);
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
    setOsdBadge({ id: Date.now(), label, sub, side });
    if (osdTimeoutRef.current) window.clearTimeout(osdTimeoutRef.current);
    osdTimeoutRef.current = window.setTimeout(() => setOsdBadge(null), 1050);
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

  const copyText = async (which: 'link' | 'code', value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedKey(which);
      setTimeout(() => setCopiedKey(null), 1500);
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
    setTimeout(() => setPointerRipple(null), 550);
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

  const formattedCode = roomCode ? `${roomCode.slice(0, 3)} ${roomCode.slice(3)}` : '--- ---';

  return (
    <div ref={stageContainerRef} className="flex-1 flex flex-col min-h-0 bg-[#F4F4F0] dark:bg-[#08090C]">
      {/* Precision Control Console Bar */}
      <div className="px-5 py-2.5 border-b border-[#DCDCD4] dark:border-[#202430] bg-white/95 dark:bg-[#101218]/95 backdrop-blur-sm flex flex-wrap items-center justify-between gap-3">
        {/* Group 1: Audio Output Routing */}
        <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#EAEAE4] dark:bg-[#08090C] border border-[#DCDCD4] dark:border-[#222633]">
          <button
            type="button"
            onClick={() => onChangeAudioMode('phone')}
            className={`h-8 px-3 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              audioMode === 'phone'
                ? 'bg-[#E11D48] text-white shadow-xs'
                : 'text-[#5A606E] dark:text-[#9499A6] hover:text-[#111318] dark:hover:text-white'
            }`}
            title="Play audio directly from your Nothing Phone speakers (zero delay)"
          >
            <Smartphone className="w-3.5 h-3.5" />
            Audio: Phone
          </button>
          <button
            type="button"
            onClick={() => onChangeAudioMode('pc')}
            className={`h-8 px-3 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 ${
              audioMode === 'pc'
                ? 'bg-[#E11D48] text-white shadow-xs'
                : 'text-[#5A606E] dark:text-[#9499A6] hover:text-[#111318] dark:hover:text-white'
            }`}
            title="Forward video audio to your PC speakers or headphones"
          >
            <Speaker className="w-3.5 h-3.5" />
            Audio: PC
          </button>
        </div>

        {/* Group 2: Tactile Playback + Android Navigation Deck */}
        <div className="flex items-center gap-1.5 flex-wrap">
          <button
            type="button"
            onClick={() => void triggerAction('seek_back')}
            className="h-8 px-2.5 rounded-md bg-[#F4F4F0] dark:bg-[#171A22] hover:bg-[#E7E7E0] dark:hover:bg-[#202430] border border-[#DCDCD4] dark:border-[#292E3C] text-xs font-medium text-[#111318] dark:text-[#F5F5F2] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 tabular-nums"
            title={`1-Tap Rewind ${seekSeconds}s (${getKeyFor('seek_back')})`}
          >
            <RotateCcw className="w-3.5 h-3.5 text-[#E11D48]" />
            −{seekSeconds}s
          </button>

          <button
            type="button"
            onClick={() => void triggerAction('play_pause')}
            className="h-8 px-3 rounded-md bg-[#F4F4F0] dark:bg-[#171A22] hover:bg-[#E7E7E0] dark:hover:bg-[#202430] border border-[#DCDCD4] dark:border-[#292E3C] text-xs font-medium text-[#111318] dark:text-[#F5F5F2] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            title={`Play / Pause (${getKeyFor('play_pause')})`}
          >
            {isPausedVisual ? <Play className="w-3.5 h-3.5 fill-current" /> : <Pause className="w-3.5 h-3.5" />}
            Play / Pause
          </button>

          <button
            type="button"
            onClick={() => void triggerAction('seek_forward')}
            className="h-8 px-2.5 rounded-md bg-[#F4F4F0] dark:bg-[#171A22] hover:bg-[#E7E7E0] dark:hover:bg-[#202430] border border-[#DCDCD4] dark:border-[#292E3C] text-xs font-medium text-[#111318] dark:text-[#F5F5F2] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 tabular-nums"
            title={`1-Tap Forward ${seekSeconds}s (${getKeyFor('seek_forward')})`}
          >
            +{seekSeconds}s
            <RotateCw className="w-3.5 h-3.5 text-[#E11D48]" />
          </button>

          <span className="h-4 w-px bg-[#DCDCD4] dark:bg-[#242834] mx-0.5 hidden sm:inline-block" />

          <button
            type="button"
            onClick={() => void triggerAction('back')}
            className="h-8 px-2.5 rounded-md bg-[#F4F4F0] dark:bg-[#171A22] hover:bg-[#E7E7E0] dark:hover:bg-[#202430] border border-[#DCDCD4] dark:border-[#292E3C] text-xs font-medium text-[#111318] dark:text-[#E2E4EA] inline-flex items-center gap-1 transition-colors whitespace-nowrap shrink-0"
            title={`Android Back (${getKeyFor('back')})`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back
          </button>

          <button
            type="button"
            onClick={() => void triggerAction('home')}
            className="h-8 w-8 rounded-md bg-[#F4F4F0] dark:bg-[#171A22] hover:bg-[#E7E7E0] dark:hover:bg-[#202430] border border-[#DCDCD4] dark:border-[#292E3C] text-[#373C47] dark:text-[#D4D7DF] inline-flex items-center justify-center transition-colors shrink-0"
            title={`Android Home (${getKeyFor('home')})`}
            aria-label="Android Home"
          >
            <Home className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void triggerAction('vol_down')}
            className="h-8 w-8 rounded-md bg-[#F4F4F0] dark:bg-[#171A22] hover:bg-[#E7E7E0] dark:hover:bg-[#202430] border border-[#DCDCD4] dark:border-[#292E3C] text-[#373C47] dark:text-[#D4D7DF] inline-flex items-center justify-center transition-colors shrink-0"
            title={`Phone Volume Down (${getKeyFor('vol_down')})`}
            aria-label="Phone Volume Down"
          >
            <Volume1 className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={() => void triggerAction('vol_up')}
            className="h-8 w-8 rounded-md bg-[#F4F4F0] dark:bg-[#171A22] hover:bg-[#E7E7E0] dark:hover:bg-[#202430] border border-[#DCDCD4] dark:border-[#292E3C] text-[#373C47] dark:text-[#D4D7DF] inline-flex items-center justify-center transition-colors shrink-0"
            title={`Phone Volume Up (${getKeyFor('vol_up')})`}
            aria-label="Phone Volume Up"
          >
            <Volume2 className="w-3.5 h-3.5" />
          </button>
        </div>

        {/* Group 3: Viewport & Recording Tools */}
        <div className="flex items-center gap-1.5">
          {activeStream && (
            <>
              <button
                type="button"
                onClick={() => setRotation((prev) => ((prev + 90) % 360) as 0 | 90 | 180 | 270)}
                className="h-8 px-2.5 rounded-md bg-[#F4F4F0] dark:bg-[#171A22] hover:bg-[#E7E7E0] dark:hover:bg-[#202430] border border-[#DCDCD4] dark:border-[#292E3C] text-xs text-[#373C47] dark:text-[#D4D7DF] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <RotateCw className="w-3.5 h-3.5" />
                Rotate
              </button>

              <button
                type="button"
                onClick={() => setShowBezel((prev) => !prev)}
                className="h-8 px-2.5 rounded-md bg-[#F4F4F0] dark:bg-[#171A22] hover:bg-[#E7E7E0] dark:hover:bg-[#202430] border border-[#DCDCD4] dark:border-[#292E3C] text-xs text-[#373C47] dark:text-[#D4D7DF] transition-colors whitespace-nowrap shrink-0"
              >
                {showBezel ? 'Cinema View' : 'Phone Frame'}
              </button>

              <button
                type="button"
                onClick={() => setFitMode((prev) => (prev === 'contain' ? 'cover' : 'contain'))}
                className="h-8 px-2.5 rounded-md bg-[#F4F4F0] dark:bg-[#171A22] hover:bg-[#E7E7E0] dark:hover:bg-[#202430] border border-[#DCDCD4] dark:border-[#292E3C] text-xs text-[#373C47] dark:text-[#D4D7DF] transition-colors whitespace-nowrap shrink-0"
              >
                {fitMode === 'contain' ? 'Fit' : 'Fill'}
              </button>

              <button
                type="button"
                onClick={() => onSnapshot(videoRef.current)}
                className="h-8 px-2.5 rounded-md bg-[#F4F4F0] dark:bg-[#171A22] hover:bg-[#E7E7E0] dark:hover:bg-[#202430] border border-[#DCDCD4] dark:border-[#292E3C] text-xs text-[#373C47] dark:text-[#D4D7DF] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
              >
                <Camera className="w-3.5 h-3.5" />
                Snapshot
              </button>

              <button
                type="button"
                onClick={onToggleRecording}
                className={`h-8 px-2.5 rounded-md text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 tabular-nums ${
                  isRecording
                    ? 'bg-[#E11D48] hover:bg-[#BE123C] text-white'
                    : 'bg-[#F4F4F0] dark:bg-[#171A22] hover:bg-[#E7E7E0] dark:hover:bg-[#202430] border border-[#DCDCD4] dark:border-[#292E3C] text-[#373C47] dark:text-[#D4D7DF]'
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
            className="h-8 w-8 rounded-md bg-[#F4F4F0] dark:bg-[#171A22] hover:bg-[#E7E7E0] dark:hover:bg-[#202430] border border-[#DCDCD4] dark:border-[#292E3C] text-[#373C47] dark:text-[#D4D7DF] inline-flex items-center justify-center transition-colors shrink-0"
            title="Toggle Fullscreen (F)"
            aria-label="Toggle Fullscreen"
          >
            {isFullscreen ? <Minimize2 className="w-3.5 h-3.5" /> : <Maximize2 className="w-3.5 h-3.5" />}
          </button>
        </div>
      </div>

      {/* Main Dot-Matrix Studio Canvas */}
      <div className="flex-1 relative stage-grid flex items-center justify-center p-6 min-h-[460px] overflow-y-auto">
        <AnimatePresence>
          {osdBadge && (
            <motion.div
              key={osdBadge.id}
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
              className={`pointer-events-none absolute top-1/2 -translate-y-1/2 z-30 px-5 py-3.5 rounded-2xl bg-[#090A0D]/92 border border-[#E11D48]/55 text-center backdrop-blur-md shadow-2xl ${
                osdBadge.side === 'left'
                  ? 'left-10'
                  : osdBadge.side === 'right'
                    ? 'right-10'
                    : 'left-1/2 -translate-x-1/2'
              }`}
            >
              <div className="text-xl font-semibold text-[#F5F5F2] font-mono tabular-nums tracking-tight">
                {osdBadge.label}
              </div>
              <div className="text-[11px] text-[#F59E0B] mt-0.5 font-medium">{osdBadge.sub}</div>
            </motion.div>
          )}
        </AnimatePresence>

        {activeStream ? (
          <div className="relative w-full h-full flex flex-col items-center justify-center">
            <div
              className={`relative flex items-center justify-center transition-transform duration-200 ${
                showBezel
                  ? 'rounded-[44px] bg-[#0C0D10] p-2.5 border-[3px] border-[#383D4A] shadow-[0_24px_64px_rgba(0,0,0,0.65)] max-h-full max-w-full'
                  : 'w-full h-full'
              }`}
              style={{
                transform: rotation !== 0 ? `rotate(${rotation}deg)` : undefined,
              }}
            >
              {/* Nothing Phone (3a) Pro Subtle Hardware Frame Accents */}
              {showBezel && !isLandscape && (
                <>
                  <span aria-hidden="true" className="pointer-events-none absolute -right-[5px] top-28 w-[3px] h-14 rounded-r bg-[#4B5161]" />
                  <span aria-hidden="true" className="pointer-events-none absolute -left-[5px] top-24 w-[3px] h-10 rounded-l bg-[#4B5161]" />
                  <span aria-hidden="true" className="pointer-events-none absolute -left-[5px] top-36 w-[3px] h-10 rounded-l bg-[#4B5161]" />
                  <span aria-hidden="true" className="pointer-events-none absolute top-4 left-1/2 -translate-x-1/2 w-2.5 h-2.5 rounded-full bg-[#16181F] ring-1 ring-white/10 z-10" />
                </>
              )}

              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted={audioMode === 'phone'}
                onClick={handleVideoClick}
                className={`cursor-crosshair bg-black ${
                  showBezel ? 'rounded-[34px] max-h-[72vh] max-w-[78vw]' : 'max-h-[76vh] max-w-full w-full h-full rounded-xl shadow-2xl'
                } ${fitMode === 'cover' ? 'object-cover' : 'object-contain'}`}
              />

              {pointerRipple && (
                <span
                  style={{ left: `${pointerRipple.x}%`, top: `${pointerRipple.y}%` }}
                  className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 w-8 h-8 rounded-full border-2 border-[#E11D48] bg-[#E11D48]/20"
                />
              )}
            </div>

            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 text-xs text-[#5A606E] dark:text-[#9499A6] font-mono tabular-nums">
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
          /* High-Craft 2-Column Studio Pairing Deck */
          <div className="w-full max-w-5xl grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
            {/* Dominant Focal Anchor: Optical QR & Pairing Console */}
            <div className="lg:col-span-7 studio-panel rounded-2xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#222633] p-7 flex flex-col justify-between gap-7">
              <div>
                <div className="flex items-center justify-between gap-3 text-xs">
                  <span className="font-semibold text-[#E11D48]">Same Wi-Fi · WebRTC Zero-Buffer</span>
                  <span className={peerConnected ? 'font-medium text-[#10B981]' : 'text-[#5A606E] dark:text-[#8E94A3]'}>
                    {peerConnected
                      ? `${peerMeta?.deviceName || 'Phone'} paired — tap Mirror on phone`
                      : 'Ready for Nothing Phone (3a) Pro'}
                  </span>
                </div>

                <h1 className="text-[28px] leading-[1.18] font-semibold text-[#111318] dark:text-[#F5F5F2] mt-3 tracking-tight">
                  Mirror your phone screen with zero video delay
                </h1>
                <p className="text-sm text-[#5A606E] dark:text-[#9499A6] mt-2 leading-relaxed max-w-xl">
                  Scan the viewfinder QR code on your Nothing Phone (3a) Pro—or open the installed Android APK and enter the 6-digit code. Sound stays on your phone speakers until you switch to PC.
                </p>
              </div>

              <div className="flex flex-col sm:flex-row items-start sm:items-center gap-7">
                <QrCodeBox value={senderUrl} size={168} />

                <div className="flex-1 min-w-0 flex flex-col gap-4">
                  <div>
                    <div className="text-xs text-[#5A606E] dark:text-[#8E94A3]">6-Digit Pairing Code</div>
                    <button
                      type="button"
                      onClick={() => void copyText('code', roomCode)}
                      className="group mt-1 inline-flex items-center gap-2.5 text-left"
                      title="Click to copy pairing code"
                    >
                      <span className="text-4xl font-semibold font-mono tracking-[0.14em] text-[#111318] dark:text-[#F5F5F2] tabular-nums">
                        {formattedCode}
                      </span>
                      {copiedKey === 'code' ? (
                        <Check className="w-4 h-4 text-[#10B981]" />
                      ) : (
                        <Copy className="w-4 h-4 text-[#8A8F9B] opacity-60 group-hover:opacity-100 transition-opacity" />
                      )}
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void copyText('link', senderUrl)}
                      className="h-9 px-3.5 rounded-lg bg-[#F4F4F0] dark:bg-[#171A22] hover:bg-[#E7E7E0] dark:hover:bg-[#202430] border border-[#DCDCD4] dark:border-[#292E3C] text-xs font-medium text-[#111318] dark:text-white inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                    >
                      {copiedKey === 'link' ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <Copy className="w-3.5 h-3.5" />}
                      {copiedKey === 'link' ? 'Phone Link Copied' : 'Copy Phone Link'}
                    </button>
                    <button
                      type="button"
                      onClick={onOpenWifiTab}
                      className="h-9 px-3 rounded-lg text-xs font-medium text-[#5A606E] dark:text-[#9499A6] hover:text-[#111318] dark:hover:text-white transition-colors whitespace-nowrap"
                    >
                      Wi-Fi &amp; APK Guide
                    </button>
                  </div>

                  <div className="text-xs text-[#6B7180] dark:text-[#7F8594] pt-1 border-t border-[#ECECE6] dark:border-[#1D212C]">
                    Nothing Phone (3a) Pro · {audioMode === 'phone' ? 'Audio on Phone Speakers' : 'Audio on PC'} · 60 fps Motion Hint
                  </div>
                </div>
              </div>
            </div>

            {/* Right Studio Column: USB Zero-Delay + Tactile Keycap Deck */}
            <div className="lg:col-span-5 flex flex-col gap-5">
              <div className="studio-panel rounded-2xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#222633] p-6 flex-1 flex flex-col justify-between gap-5">
                <div>
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-[#111318] dark:text-[#E2E4EA]">USB-C Cable · Zero Lag</span>
                    <span className="font-mono text-[#5A606E] dark:text-[#8E94A3]">
                      {adbStatus.devices.length > 0 ? `${adbStatus.devices.length} ADB ready` : '60–120 fps'}
                    </span>
                  </div>
                  <h2 className="text-lg font-semibold text-[#111318] dark:text-[#F5F5F2] mt-2 tracking-tight">
                    USB Mirror + Custom Keyboard Mapping
                  </h2>
                  <p className="text-xs text-[#5A606E] dark:text-[#9499A6] mt-1.5 leading-relaxed">
                    Best for watching movies and YouTube with zero frame lag, OLED screen-off, and custom ADB keyboard bindings.
                  </p>
                </div>

                <div className="flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={onOpenUsbTab}
                    className="h-10 px-4 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] text-white text-xs font-semibold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <Cable className="w-4 h-4" />
                    Configure USB &amp; Key Bindings
                  </button>
                  <button
                    type="button"
                    onClick={onStartLocalPreview}
                    className="h-9 px-4 rounded-lg bg-[#F4F4F0] dark:bg-[#171A22] hover:bg-[#E7E7E0] dark:hover:bg-[#202430] border border-[#DCDCD4] dark:border-[#292E3C] text-[#111318] dark:text-[#D4D7DF] text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
                  >
                    <Monitor className="w-3.5 h-3.5" />
                    Preview with a Local Window
                  </button>
                </div>
              </div>

              {/* Tactile Mini-Keyboard Preview Card */}
              <div className="studio-panel rounded-2xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#222633] p-5 flex flex-col gap-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#111318] dark:text-[#F5F5F2]">Active PC Keymap</span>
                  <div className="flex items-center gap-1.5">
                    <select
                      aria-label="Seek step duration"
                      value={seekSeconds}
                      onChange={(e) => onChangeSeekSeconds(Number(e.target.value))}
                      className="h-7 px-2 rounded-md bg-[#F4F4F0] dark:bg-[#08090C] border border-[#DCDCD4] dark:border-[#262B38] text-xs text-[#111318] dark:text-[#E2E4EA] font-mono tabular-nums focus:outline-none"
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
                      className="h-7 px-2 rounded-md bg-[#F4F4F0] dark:bg-[#08090C] border border-[#DCDCD4] dark:border-[#262B38] text-xs text-[#111318] dark:text-[#E2E4EA] focus:outline-none"
                    >
                      <option value="double-tap">Double-Tap</option>
                      <option value="media-keys">J / L Keys</option>
                    </select>
                    <button
                      type="button"
                      onClick={onOpenUsbTab}
                      className="h-7 px-2 rounded-md text-[11px] font-semibold text-[#E11D48] hover:underline inline-flex items-center gap-1 whitespace-nowrap"
                    >
                      <SlidersHorizontal className="w-3 h-3" />
                      Edit
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-x-4 gap-y-2.5 text-xs">
                  <div className="flex items-center justify-between text-[#5A606E] dark:text-[#9499A6]">
                    <span>Rewind {seekSeconds}s</span>
                    <kbd className="keycap font-mono text-[11px] font-semibold text-[#111318] dark:text-[#F5F5F2] bg-[#F3F3EE] dark:bg-[#1C2029] px-2 py-0.5 rounded border border-[#CECEC6] dark:border-[#323847]">
                      {getKeyFor('seek_back')}
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between text-[#5A606E] dark:text-[#9499A6]">
                    <span>Forward {seekSeconds}s</span>
                    <kbd className="keycap font-mono text-[11px] font-semibold text-[#111318] dark:text-[#F5F5F2] bg-[#F3F3EE] dark:bg-[#1C2029] px-2 py-0.5 rounded border border-[#CECEC6] dark:border-[#323847]">
                      {getKeyFor('seek_forward')}
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between text-[#5A606E] dark:text-[#9499A6]">
                    <span>Play / Pause</span>
                    <kbd className="keycap font-mono text-[11px] font-semibold text-[#111318] dark:text-[#F5F5F2] bg-[#F3F3EE] dark:bg-[#1C2029] px-2 py-0.5 rounded border border-[#CECEC6] dark:border-[#323847]">
                      {getKeyFor('play_pause')}
                    </kbd>
                  </div>
                  <div className="flex items-center justify-between text-[#5A606E] dark:text-[#9499A6]">
                    <span>Android Back</span>
                    <kbd className="keycap font-mono text-[11px] font-semibold text-[#111318] dark:text-[#F5F5F2] bg-[#F3F3EE] dark:bg-[#1C2029] px-2 py-0.5 rounded border border-[#CECEC6] dark:border-[#323847]">
                      {getKeyFor('back')}
                    </kbd>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Bottom Quiet Status & Shortcut Guide */}
      <div className="px-5 py-2 border-t border-[#DCDCD4] dark:border-[#202430] bg-white dark:bg-[#0D0F14] flex flex-wrap items-center justify-between gap-3 text-xs text-[#5A606E] dark:text-[#7F8594]">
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
                ? `Wi-Fi remote paired (${peerMeta?.deviceName || 'Phone'})`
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
