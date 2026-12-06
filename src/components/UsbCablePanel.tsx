import { useCallback, useEffect, useState } from 'react';
import {
  Cable,
  Check,
  Copy,
  Download,
  Keyboard,
  RefreshCw,
  Smartphone,
  Speaker,
  Terminal,
  Usb,
  Video,
} from 'lucide-react';
import type {
  AdbStatus,
  AndroidActionId,
  AudioOutputMode,
  DetectedUsbDevice,
  KeyBinding,
  SeekMethod,
  UsbVideoInput,
} from '../types';
import {
  enumerateUsbVideoInputs,
  getAuthorizedUsbPhones,
  isWebUsbSupported,
  requestUsbPhoneDevice,
  subscribeUsbChanges,
} from '../lib/usb';
import {
  buildAdbReverseCommand,
  buildLauncherScript,
  buildScrcpyCommand,
  triggerTextDownload,
  type UsbLauncherConfig,
} from '../lib/launchers';
import { KeyboardMappingPanel } from './KeyboardMappingPanel';

interface UsbCablePanelProps {
  audioMode: AudioOutputMode;
  onChangeAudioMode: (mode: AudioOutputMode) => void;
  seekSeconds: number;
  onChangeSeekSeconds: (sec: number) => void;
  seekMethod: SeekMethod;
  onChangeSeekMethod: (method: SeekMethod) => void;
  keyBindings: KeyBinding[];
  onChangeKeyBindings: (next: KeyBinding[]) => void;
  onResetKeyBindings: () => void;
  onTestAndroidAction: (action: AndroidActionId) => Promise<string>;
  adbStatus: AdbStatus;
  onRefreshAdb: () => Promise<void>;
  onStartUsbVideoStream: (deviceId: string, label: string) => Promise<void>;
  serverPort: number;
}

export function UsbCablePanel({
  audioMode,
  onChangeAudioMode,
  seekSeconds,
  onChangeSeekSeconds,
  seekMethod,
  onChangeSeekMethod,
  keyBindings,
  onChangeKeyBindings,
  onResetKeyBindings,
  onTestAndroidAction,
  adbStatus,
  onRefreshAdb,
  onStartUsbVideoStream,
  serverPort,
}: UsbCablePanelProps) {
  const [usbDevices, setUsbDevices] = useState<DetectedUsbDevice[]>([]);
  const [usbError, setUsbError] = useState<string | null>(null);
  const [usbVideoInputs, setUsbVideoInputs] = useState<UsbVideoInput[]>([]);
  const [selectedVideoInput, setSelectedVideoInput] = useState('');
  const [tunnelMessage, setTunnelMessage] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const [connectionMode, setConnectionMode] = useState<'usb-cable' | 'wifi-adb'>('usb-cable');
  const [phoneIp, setPhoneIp] = useState('192.168.1.');
  const [maxSize, setMaxSize] = useState<1080 | 1440 | 1920 | 0>(1080);
  const [fps, setFps] = useState<60 | 90 | 120>(60);
  const [bitrateMbps, setBitrateMbps] = useState<8 | 12 | 16 | 24>(12);
  const [codec, setCodec] = useState<'h265' | 'h264'>('h265');
  const [stayAwake, setStayAwake] = useState(true);
  const [turnScreenOff, setTurnScreenOff] = useState(true);

  const webUsbAvailable = isWebUsbSupported();

  const refreshUsbHardware = useCallback(async () => {
    const [authorized, videoInputs] = await Promise.all([
      getAuthorizedUsbPhones(),
      enumerateUsbVideoInputs(),
    ]);
    setUsbDevices(authorized);
    setUsbVideoInputs(videoInputs);
    if (videoInputs.length > 0 && !selectedVideoInput) {
      setSelectedVideoInput(videoInputs[0].deviceId);
    }
  }, [selectedVideoInput]);

  useEffect(() => {
    void refreshUsbHardware();
    const unsub = subscribeUsbChanges(() => {
      void refreshUsbHardware();
    });
    return unsub;
  }, [refreshUsbHardware]);

  const handleRequestUsbDevice = async () => {
    setUsbError(null);
    try {
      const device = await requestUsbPhoneDevice();
      if (device) {
        await refreshUsbHardware();
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to connect to USB device.';
      if (!msg.toLowerCase().includes('no device selected')) {
        setUsbError(msg);
      }
    }
  };

  const handleEnableAdbReverse = async () => {
    setTunnelMessage(null);
    try {
      const res = await fetch('/api/adb/reverse', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ serial: adbStatus.devices[0]?.serial || '' }),
      });
      const data = await res.json();
      if (data.ok) {
        setTunnelMessage(`USB tunnel active. Open ${data.url} on your Nothing Phone (3a) Pro Chrome browser.`);
      } else {
        setTunnelMessage(data.error || 'Could not start ADB reverse tunnel.');
      }
    } catch {
      setTunnelMessage('Local ADB server unavailable in hosted preview. Copy the command below on your PC.');
    }
  };

  const launcherConfig: UsbLauncherConfig = {
    deviceProfile: 'nothing-3a-pro',
    connectionMode,
    phoneIp,
    maxSize,
    fps,
    bitrateMbps,
    codec,
    audioMode,
    stayAwake,
    turnScreenOff,
    seekSeconds,
    seekMethod,
    deskcastPort: serverPort,
    keyBindings,
  };

  const scrcpyCommand = buildScrcpyCommand(launcherConfig);
  const reverseCommand = buildAdbReverseCommand(serverPort);

  const copyCommand = async (id: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Ignore
    }
  };

  const handleDownloadLauncher = (platform: 'windows' | 'unix') => {
    const file = buildLauncherScript(launcherConfig, platform);
    triggerTextDownload(file.filename, file.content);
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 bg-[#F5F5F2] dark:bg-[#090A0D]">
      <div className="max-w-5xl mx-auto flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DCDCD4] dark:border-[#242834] pb-5">
          <div>
            <h1 className="text-xl font-semibold text-[#111318] dark:text-[#F5F5F2] tracking-tight">
              USB Cable &amp; Nothing Phone (3a) Pro Zero-Delay Setup
            </h1>
            <p className="text-sm text-[#5A606E] dark:text-[#9499A6] mt-1">
              Customize PC-to-Android ADB key bindings, configure zero-buffer 60–120 fps USB mirroring, and export ready-to-run launchers.
            </p>
          </div>

          <button
            type="button"
            onClick={() => {
              void refreshUsbHardware();
              void onRefreshAdb();
            }}
            className="h-9 px-3.5 rounded-lg bg-white dark:bg-[#181B22] hover:bg-[#ECECE6] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] text-xs font-medium text-[#111318] dark:text-[#E2E4EA] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Rescan USB Ports
          </button>
        </div>

        {/* Section 1: Dedicated Interactive Keyboard Mapping Interface */}
        <KeyboardMappingPanel
          bindings={keyBindings}
          onChangeBindings={onChangeKeyBindings}
          onResetDefaults={onResetKeyBindings}
          seekSeconds={seekSeconds}
          seekMethod={seekMethod}
          onTestAction={onTestAndroidAction}
        />

        {/* Section 2: Zero-Delay Launcher Builder */}
        <section className="studio-panel rounded-2xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#222633] p-6 flex flex-col gap-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#111318] dark:text-[#F5F5F2]">
                Nothing Phone (3a) Pro Zero-Delay Video + Custom Key Launcher
              </h2>
              <p className="text-xs text-[#5A606E] dark:text-[#9499A6] mt-0.5">
                Compiles your exact custom key bindings above into an instant USB launcher with zero video buffer.
              </p>
            </div>
            <span className="text-xs font-mono text-[#E11D48] tabular-nums font-medium">
              {fps} fps · {bitrateMbps} Mbps · {codec.toUpperCase()}
            </span>
          </div>

          {/* Core Toggles: Transport + Audio Output */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <span className="text-xs text-[#5A606E] dark:text-[#9499A6]">Connection Method</span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#EBEBE6] dark:bg-[#090A0D] border border-[#DCDCD4] dark:border-[#242834]">
                <button
                  type="button"
                  onClick={() => setConnectionMode('usb-cable')}
                  className={`h-9 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    connectionMode === 'usb-cable'
                      ? 'bg-[#E11D48] text-white'
                      : 'text-[#5A606E] dark:text-[#9499A6] hover:text-[#111318] dark:hover:text-white'
                  }`}
                >
                  USB-C Cable (Lowest Delay)
                </button>
                <button
                  type="button"
                  onClick={() => setConnectionMode('wifi-adb')}
                  className={`h-9 px-3 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    connectionMode === 'wifi-adb'
                      ? 'bg-[#E11D48] text-white'
                      : 'text-[#5A606E] dark:text-[#9499A6] hover:text-[#111318] dark:hover:text-white'
                  }`}
                >
                  Same Wi-Fi (ADB)
                </button>
              </div>
              {connectionMode === 'wifi-adb' && (
                <input
                  type="text"
                  value={phoneIp}
                  onChange={(e) => setPhoneIp(e.target.value)}
                  placeholder="Phone Wi-Fi IP (e.g. 192.168.1.42)"
                  className="h-9 px-3 rounded-lg bg-[#F5F5F2] dark:bg-[#090A0D] border border-[#DCDCD4] dark:border-[#2A2F3D] font-mono text-xs text-[#111318] dark:text-white focus:outline-none focus:border-[#E11D48]"
                />
              )}
            </div>

            <div className="flex flex-col gap-2">
              <span className="text-xs text-[#5A606E] dark:text-[#9499A6]">Audio Output Destination</span>
              <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#EBEBE6] dark:bg-[#090A0D] border border-[#DCDCD4] dark:border-[#242834]">
                <button
                  type="button"
                  onClick={() => onChangeAudioMode('phone')}
                  className={`h-9 px-3 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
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
                  onClick={() => onChangeAudioMode('pc')}
                  className={`h-9 px-3 rounded-md text-xs font-medium inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap ${
                    audioMode === 'pc'
                      ? 'bg-[#E11D48] text-white'
                      : 'text-[#5A606E] dark:text-[#9499A6] hover:text-[#111318] dark:hover:text-white'
                  }`}
                >
                  <Speaker className="w-3.5 h-3.5" />
                  PC Speakers
                </button>
              </div>
              <span className="text-[11px] text-[#6B7180] dark:text-[#7F8594]">
                {audioMode === 'phone'
                  ? 'Uses --no-audio so your Nothing Phone (3a) Pro plays sound out loud with zero delay.'
                  : 'Forwards low-latency Opus audio (20ms buffer) to your PC speakers/headphones.'}
              </span>
            </div>
          </div>

          {/* Video & Seek Parameters Grid */}
          <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-[#5A606E] dark:text-[#9499A6]">Resolution</span>
              <select
                value={maxSize}
                onChange={(e) => setMaxSize(Number(e.target.value) as 1080 | 1440 | 1920 | 0)}
                className="h-9 px-2.5 rounded-lg bg-[#F5F5F2] dark:bg-[#0D0F14] border border-[#DCDCD4] dark:border-[#262B38] text-xs text-[#111318] dark:text-white font-mono focus:outline-none focus:border-[#E11D48]"
              >
                <option value={1080}>1080p (Fastest)</option>
                <option value={1440}>1440p</option>
                <option value={1920}>1920p</option>
                <option value={0}>Native 2392p</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-[#5A606E] dark:text-[#9499A6]">Frame Rate</span>
              <select
                value={fps}
                onChange={(e) => setFps(Number(e.target.value) as 60 | 90 | 120)}
                className="h-9 px-2.5 rounded-lg bg-[#F5F5F2] dark:bg-[#0D0F14] border border-[#DCDCD4] dark:border-[#262B38] text-xs text-[#111318] dark:text-white font-mono focus:outline-none focus:border-[#E11D48]"
              >
                <option value={60}>60 fps (Video)</option>
                <option value={90}>90 fps</option>
                <option value={120}>120 fps (AMOLED)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-[#5A606E] dark:text-[#9499A6]">Bitrate</span>
              <select
                value={bitrateMbps}
                onChange={(e) => setBitrateMbps(Number(e.target.value) as 8 | 12 | 16 | 24)}
                className="h-9 px-2.5 rounded-lg bg-[#F5F5F2] dark:bg-[#0D0F14] border border-[#DCDCD4] dark:border-[#262B38] text-xs text-[#111318] dark:text-white font-mono focus:outline-none focus:border-[#E11D48]"
              >
                <option value={8}>8 Mbps</option>
                <option value={12}>12 Mbps (Ideal)</option>
                <option value={16}>16 Mbps</option>
                <option value={24}>24 Mbps (USB3)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-[#5A606E] dark:text-[#9499A6]">Hardware Codec</span>
              <select
                value={codec}
                onChange={(e) => setCodec(e.target.value as 'h265' | 'h264')}
                className="h-9 px-2.5 rounded-lg bg-[#F5F5F2] dark:bg-[#0D0F14] border border-[#DCDCD4] dark:border-[#262B38] text-xs text-[#111318] dark:text-white font-mono focus:outline-none focus:border-[#E11D48]"
              >
                <option value="h265">H.265 (HEVC)</option>
                <option value="h264">H.264 (AVC)</option>
              </select>
            </label>

            <label className="flex flex-col gap-1.5">
              <span className="text-xs text-[#5A606E] dark:text-[#9499A6]">1-Tap Seek Mode</span>
              <select
                value={seekMethod}
                onChange={(e) => onChangeSeekMethod(e.target.value as SeekMethod)}
                className="h-9 px-2.5 rounded-lg bg-[#F5F5F2] dark:bg-[#0D0F14] border border-[#DCDCD4] dark:border-[#262B38] text-xs text-[#111318] dark:text-white focus:outline-none focus:border-[#E11D48]"
              >
                <option value="double-tap">Double-Tap (All Apps)</option>
                <option value="media-keys">J / L Keys (YT/VLC)</option>
              </select>
            </label>
          </div>

          {/* Power & OLED Saving Checkboxes + Seek Seconds */}
          <div className="flex flex-wrap items-center justify-between gap-4 pt-1">
            <div className="flex flex-wrap items-center gap-5 text-xs text-[#373C47] dark:text-[#D4D7DF]">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={turnScreenOff}
                  onChange={(e) => setTurnScreenOff(e.target.checked)}
                  className="rounded accent-[#E11D48]"
                />
                Turn phone OLED off while mirroring
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={stayAwake}
                  onChange={(e) => setStayAwake(e.target.checked)}
                  className="rounded accent-[#E11D48]"
                />
                Keep phone awake on USB
              </label>
            </div>

            <div className="flex items-center gap-2 text-xs text-[#5A606E] dark:text-[#9499A6]">
              <Keyboard className="w-3.5 h-3.5 text-[#E11D48]" />
              <span>Seek step:</span>
              {[5, 10, 15].map((sec) => (
                <button
                  key={sec}
                  type="button"
                  onClick={() => onChangeSeekSeconds(sec)}
                  className={`px-2 py-1 rounded font-mono text-xs tabular-nums transition-colors ${
                    seekSeconds === sec
                      ? 'bg-[#E11D48] text-white'
                      : 'bg-[#EBEBE6] dark:bg-[#181B22] text-[#373C47] dark:text-[#9499A6] hover:text-[#111318] dark:hover:text-white'
                  }`}
                >
                  {sec}s
                </button>
              ))}
            </div>
          </div>

          {/* Generated Command Box */}
          <div className="rounded-lg bg-[#F5F5F2] dark:bg-[#090A0D] border border-[#DCDCD4] dark:border-[#242834] p-3.5 flex items-center justify-between gap-3">
            <code className="font-mono text-xs text-[#111318] dark:text-[#E2E4EA] overflow-x-auto whitespace-nowrap">
              {scrcpyCommand}
            </code>
            <button
              type="button"
              onClick={() => copyCommand('scrcpy', scrcpyCommand)}
              className="h-8 px-3 rounded-md bg-white dark:bg-[#181B22] hover:bg-[#ECECE6] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] text-xs font-medium text-[#111318] dark:text-white inline-flex items-center gap-1.5 shrink-0"
            >
              {copiedId === 'scrcpy' ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedId === 'scrcpy' ? 'Copied' : 'Copy'}
            </button>
          </div>

          {/* Downloadable One-Click Launchers */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={() => handleDownloadLauncher('windows')}
                className="h-10 px-4 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] text-white text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                Download Windows Launcher (.bat)
              </button>
              <button
                type="button"
                onClick={() => handleDownloadLauncher('unix')}
                className="h-10 px-4 rounded-lg bg-[#F5F5F2] dark:bg-[#181B22] hover:bg-[#EAEAE4] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] text-[#111318] dark:text-white text-xs font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Download className="w-4 h-4" />
                Download macOS / Linux (.sh)
              </button>
            </div>
            <span className="text-xs text-[#6B7180] dark:text-[#7F8594]">
              Exports {keyBindings.filter((b) => b.enabled).length} active custom key bindings
            </span>
          </div>
        </section>

        {/* Section 3: Real WebUSB Hardware Inspector & USB Video Input */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="studio-panel rounded-2xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#222633] p-6 flex flex-col gap-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-sm font-semibold text-[#111318] dark:text-[#F5F5F2]">
                USB Hardware Detection (WebUSB)
              </h2>
              <span className="text-xs text-[#5A606E] dark:text-[#9499A6]">
                {webUsbAvailable ? 'WebUSB Ready' : 'Use Chrome / Edge'}
              </span>
            </div>

            <p className="text-xs text-[#5A606E] dark:text-[#9499A6] leading-relaxed">
              Connect your Nothing Phone (3a) Pro with a USB-C data cable and verify USB / ADB interface visibility directly in your browser.
            </p>

            {usbError && (
              <div className="rounded-lg bg-[#FEF2F2] dark:bg-[#2A1418] border border-[#EF4444]/40 px-3 py-2 text-xs text-[#B91C1C] dark:text-[#FECACA]">
                {usbError}
              </div>
            )}

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => void handleRequestUsbDevice()}
                disabled={!webUsbAvailable}
                className="h-9 px-3.5 rounded-lg bg-[#F5F5F2] dark:bg-[#181B22] hover:bg-[#EAEAE4] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] disabled:opacity-40 text-xs font-medium text-[#111318] dark:text-white inline-flex items-center gap-2 transition-colors whitespace-nowrap"
              >
                <Usb className="w-3.5 h-3.5 text-[#E11D48]" />
                Connect Phone via WebUSB
              </button>

              {adbStatus.available && adbStatus.devices.length > 0 && (
                <button
                  type="button"
                  onClick={() => void handleEnableAdbReverse()}
                  className="h-9 px-3.5 rounded-lg bg-[#ECFDF5] dark:bg-[#0F291E] border border-[#10B981]/40 text-xs font-medium text-[#047857] dark:text-[#34D399] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
                >
                  <Cable className="w-3.5 h-3.5" />
                  Start ADB USB Tunnel
                </button>
              )}
            </div>

            {tunnelMessage && (
              <p className="text-xs text-[#111318] dark:text-[#F5F5F2] bg-[#F5F5F2] dark:bg-[#181B22] border border-[#E11D48]/30 rounded-lg px-3 py-2">
                {tunnelMessage}
              </p>
            )}

            {usbDevices.length > 0 || adbStatus.devices.length > 0 ? (
              <div className="divide-y divide-[#ECECE6] dark:divide-[#1C202A] border-t border-[#DCDCD4] dark:border-[#242834] pt-2">
                {usbDevices.map((dev) => (
                  <div key={dev.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#111318] dark:text-white truncate">
                        {dev.productName}
                      </div>
                      <div className="text-xs text-[#5A606E] dark:text-[#9499A6] font-mono tabular-nums mt-0.5">
                        {dev.vendorLabel} · USB {dev.usbVersion} · {dev.hasAdbInterface ? 'ADB Ready' : 'MTP / Charge'}
                      </div>
                    </div>
                    <span className="text-xs font-medium text-[#10B981] shrink-0">Detected</span>
                  </div>
                ))}
                {adbStatus.devices.map((d) => (
                  <div key={d.serial} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-sm font-medium text-[#111318] dark:text-white truncate">{d.model}</div>
                      <div className="text-xs text-[#5A606E] dark:text-[#9499A6] font-mono tabular-nums mt-0.5">
                        {d.serial} · {d.transport.toUpperCase()} · {d.state}
                      </div>
                    </div>
                    <span className="text-xs font-medium text-[#10B981] shrink-0">ADB Live</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="rounded-lg bg-[#F5F5F2] dark:bg-[#0D0F14] border border-[#DCDCD4] dark:border-[#1E222D] p-4 text-xs text-[#5A606E] dark:text-[#7F8594]">
                No USB phone authorized yet. Plug in your Nothing Phone (3a) Pro and click{' '}
                <strong className="text-[#111318] dark:text-[#E2E4EA]">Connect Phone via WebUSB</strong>.
              </div>
            )}
          </section>

          <section className="rounded-xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#242834] p-6 flex flex-col justify-between gap-5">
            <div className="flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#111318] dark:text-[#F5F5F2]">
                  Direct USB Video Input (Browser Stage)
                </h2>
                <span className="text-xs text-[#5A606E] dark:text-[#9499A6] font-mono tabular-nums">
                  {usbVideoInputs.length} inputs
                </span>
              </div>
              <p className="text-xs text-[#5A606E] dark:text-[#9499A6] leading-relaxed">
                If your Nothing Phone (3a) Pro is in Android 15 <strong>USB Webcam</strong> mode or connected via a USB-C HDMI capture dongle, stream it straight into the Mirror Stage.
              </p>

              <div className="flex items-center gap-2">
                <select
                  value={selectedVideoInput}
                  onChange={(e) => setSelectedVideoInput(e.target.value)}
                  className="flex-1 h-9 px-3 rounded-lg bg-[#F5F5F2] dark:bg-[#0D0F14] border border-[#DCDCD4] dark:border-[#262B38] text-xs text-[#111318] dark:text-white focus:outline-none focus:border-[#E11D48]"
                >
                  {usbVideoInputs.length === 0 ? (
                    <option value="">No USB video inputs detected</option>
                  ) : (
                    usbVideoInputs.map((input) => (
                      <option key={input.deviceId} value={input.deviceId}>
                        {input.label}
                      </option>
                    ))
                  )}
                </select>
                <button
                  type="button"
                  disabled={!selectedVideoInput}
                  onClick={() => {
                    const chosen = usbVideoInputs.find((v) => v.deviceId === selectedVideoInput);
                    if (chosen) {
                      void onStartUsbVideoStream(chosen.deviceId, chosen.label);
                    }
                  }}
                  className="h-9 px-3.5 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] disabled:bg-[#E2E2DC] dark:disabled:bg-[#1B1E28] disabled:text-[#8A8F9B] text-white text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
                >
                  <Video className="w-3.5 h-3.5" />
                  Open in Stage
                </button>
              </div>
            </div>

            <div className="border-t border-[#DCDCD4] dark:border-[#242834] pt-4 flex flex-col gap-3">
              <div className="flex items-center gap-2 text-xs font-semibold text-[#111318] dark:text-[#F5F5F2]">
                <Terminal className="w-3.5 h-3.5 text-[#E11D48]" />
                Nothing Phone (3a) Pro — 30-Second USB Setup
              </div>
              <ol className="text-xs text-[#5A606E] dark:text-[#9499A6] space-y-1.5 list-decimal list-inside">
                <li>
                  On phone: <span className="text-[#111318] dark:text-[#E2E4EA]">Settings → About phone → tap Build number 7 times</span>.
                </li>
                <li>
                  Open <span className="text-[#111318] dark:text-[#E2E4EA]">Settings → System → Developer options → enable USB debugging</span>.
                </li>
                <li>
                  Plug in USB-C cable, tap <span className="text-[#111318] dark:text-[#E2E4EA]">Allow USB debugging</span>, and run the downloaded launcher (or <code className="font-mono text-[#E11D48]">{reverseCommand}</code>).
                </li>
              </ol>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
