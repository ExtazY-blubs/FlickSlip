import { useState } from 'react';
import { Check, Copy, Download, RefreshCw, Smartphone, Speaker, Wifi } from 'lucide-react';
import {
  QUALITY_PRESETS,
  type AudioOutputMode,
  type NetworkInfo,
  type PeerMeta,
  type QualityPreset,
} from '../types';
import { QrCodeBox } from './QrCodeBox';

interface WifiPairingPanelProps {
  roomCode: string;
  networkInfo: NetworkInfo | null;
  peerConnected: boolean;
  peerMeta: PeerMeta | null;
  audioMode: AudioOutputMode;
  onChangeAudioMode: (mode: AudioOutputMode) => void;
  selectedPreset: QualityPreset;
  onSelectPreset: (preset: QualityPreset) => void;
  onRegenerateCode: () => void;
  onOpenSenderHere: () => void;
}

export function WifiPairingPanel({
  roomCode,
  networkInfo,
  peerConnected,
  peerMeta,
  audioMode,
  onChangeAudioMode,
  selectedPreset,
  onSelectPreset,
  onRegenerateCode,
  onOpenSenderHere,
}: WifiPairingPanelProps) {
  const [useLanIp, setUseLanIp] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const primaryLan = networkInfo?.lanAddresses?.[0]?.address;
  const baseOrigin =
    useLanIp && primaryLan
      ? `http://${primaryLan}:${networkInfo?.port || 3000}`
      : window.location.origin;

  const senderUrl = `${baseOrigin}/?mode=sender&code=${roomCode}`;
  const formattedCode = roomCode ? `${roomCode.slice(0, 3)}-${roomCode.slice(3)}` : '------';

  const copyValue = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1500);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 bg-[#F4F4F0] dark:bg-[#08090C]">
      <div className="max-w-5xl mx-auto flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DCDCD4] dark:border-[#202430] pb-5">
          <div>
            <h1 className="text-xl font-semibold text-[#111318] dark:text-[#F5F5F2] tracking-tight">
              Same Wi-Fi Mirroring &amp; Android APK
            </h1>
            <p className="text-sm text-[#5A606E] dark:text-[#9499A6] mt-1">
              Pair over your local 5 GHz Wi-Fi network or build the installable Nothing Phone (3a) Pro Android APK via GitHub Actions.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenSenderHere}
            className="h-9 px-3.5 rounded-lg bg-white dark:bg-[#171A22] hover:bg-[#EAEAE4] dark:hover:bg-[#202430] border border-[#DCDCD4] dark:border-[#292E3C] text-xs font-medium text-[#111318] dark:text-[#E2E4EA] transition-colors whitespace-nowrap shrink-0"
          >
            Preview Phone APK UI
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* QR & Pairing Card */}
          <section className="lg:col-span-5 studio-panel rounded-2xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#222633] p-6 flex flex-col gap-5">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#111318] dark:text-[#F5F5F2]">Pair Your Phone</h2>
              <button
                type="button"
                onClick={onRegenerateCode}
                className="inline-flex items-center gap-1.5 text-xs text-[#5A606E] dark:text-[#9499A6] hover:text-[#111318] dark:hover:text-white transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                New Code
              </button>
            </div>

            <div className="flex justify-center py-2">
              <QrCodeBox value={senderUrl} size={196} />
            </div>

            <div className="text-center">
              <div className="text-xs text-[#5A606E] dark:text-[#9499A6]">6-Digit Pairing Code</div>
              <div className="text-3xl font-semibold font-mono tracking-widest text-[#111318] dark:text-[#F5F5F2] tabular-nums mt-1">
                {formattedCode}
              </div>
              <p className="text-xs text-[#6B7180] dark:text-[#7F8594] mt-2">
                {peerConnected
                  ? `Connected to ${peerMeta?.deviceName || 'Mobile Device'} (${peerMeta?.platform || 'Android'})`
                  : 'Scan QR or enter the code inside the DeskCast Android APK'}
              </p>
            </div>

            {primaryLan && (
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EAEAE4] dark:bg-[#08090C] border border-[#DCDCD4] dark:border-[#222633]">
                <button
                  type="button"
                  onClick={() => setUseLanIp(false)}
                  className={`flex-1 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    !useLanIp
                      ? 'bg-white dark:bg-[#1D202A] text-[#111318] dark:text-white'
                      : 'text-[#5A606E] dark:text-[#9499A6]'
                  }`}
                >
                  Current URL
                </button>
                <button
                  type="button"
                  onClick={() => setUseLanIp(true)}
                  className={`flex-1 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    useLanIp
                      ? 'bg-white dark:bg-[#1D202A] text-[#111318] dark:text-white'
                      : 'text-[#5A606E] dark:text-[#9499A6]'
                  }`}
                >
                  Local LAN IP ({primaryLan})
                </button>
              </div>
            )}

            <div className="flex items-center gap-2">
              <input
                type="text"
                readOnly
                value={senderUrl}
                className="flex-1 h-9 px-3 rounded-lg bg-[#F4F4F0] dark:bg-[#08090C] border border-[#DCDCD4] dark:border-[#262B38] font-mono text-xs text-[#5A606E] dark:text-[#9499A6] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => void copyValue('url', senderUrl)}
                className="h-9 px-3 rounded-lg bg-[#F4F4F0] dark:bg-[#171A22] hover:bg-[#E7E7E0] dark:hover:bg-[#202430] border border-[#DCDCD4] dark:border-[#292E3C] text-xs font-medium text-[#111318] dark:text-white inline-flex items-center gap-1.5 shrink-0"
              >
                {copiedKey === 'url' ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'url' ? 'Copied' : 'Copy'}
              </button>
            </div>
          </section>

          <div className="lg:col-span-7 flex flex-col gap-6">
            {/* Android APK Automated Build Guide */}
            <section className="studio-panel rounded-2xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#222633] p-6 flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Download className="w-4 h-4 text-[#E11D48]" />
                  <h2 className="text-sm font-semibold text-[#111318] dark:text-[#F5F5F2]">
                    Installable Android APK (GitHub Actions Ready)
                  </h2>
                </div>
                <span className="text-xs font-mono text-[#5A606E] dark:text-[#8E94A3]">
                  DeskCast-Nothing3aPro.apk
                </span>
              </div>

              <ol className="text-xs text-[#5A606E] dark:text-[#9499A6] space-y-1.5 list-decimal list-inside leading-relaxed">
                <li>
                  Click <strong className="text-[#111318] dark:text-[#F5F5F2]">Save to GitHub</strong> in the top toolbar to push this repo.
                </li>
                <li>
                  Open your repository’s <strong className="text-[#111318] dark:text-[#F5F5F2]">Actions</strong> tab → <strong className="text-[#111318] dark:text-[#F5F5F2]">Build DeskCast Android APK</strong> → download the compiled <code className="font-mono text-[#E11D48]">DeskCast-Nothing3aPro.apk</code> artifact.
                </li>
                <li>
                  Install on your Nothing Phone (3a) Pro, open the app’s <strong className="text-[#111318] dark:text-[#F5F5F2]">PC Server</strong> tab, and paste your server address below:
                </li>
              </ol>

              <div className="flex items-center gap-2">
                <input
                  type="text"
                  readOnly
                  value={baseOrigin}
                  className="flex-1 h-9 px-3 rounded-lg bg-[#F4F4F0] dark:bg-[#08090C] border border-[#DCDCD4] dark:border-[#262B38] font-mono text-xs text-[#111318] dark:text-[#E2E4EA] focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => void copyValue('server', baseOrigin)}
                  className="h-9 px-3.5 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] text-white text-xs font-medium inline-flex items-center gap-1.5 shrink-0"
                >
                  {copiedKey === 'server' ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === 'server' ? 'Copied Server URL' : 'Copy Server URL'}
                </button>
              </div>
            </section>

            {/* Audio Playback Output */}
            <section className="studio-panel rounded-2xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#222633] p-6 flex flex-col gap-4">
              <div>
                <h2 className="text-sm font-semibold text-[#111318] dark:text-[#F5F5F2]">Audio Playback Output</h2>
                <p className="text-xs text-[#5A606E] dark:text-[#9499A6] mt-1">
                  Switch any time with <kbd className="font-mono text-[#111318] dark:text-white px-1.5 py-0.5 bg-[#EAEAE4] dark:bg-[#1C2029] rounded">M</kbd>. Phone Speakers is default when your PC has no speakers.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => onChangeAudioMode('phone')}
                  className={`p-4 rounded-xl border text-left transition-colors ${
                    audioMode === 'phone'
                      ? 'bg-[#FFF1F2] dark:bg-[#231017] border-[#E11D48]'
                      : 'bg-[#F4F4F0] dark:bg-[#0C0E13] border-[#DCDCD4] dark:border-[#242834]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#111318] dark:text-[#F5F5F2]">
                    <Smartphone className="w-4 h-4 text-[#E11D48]" />
                    Phone Speakers (Default)
                  </div>
                  <p className="text-xs text-[#5A606E] dark:text-[#9499A6] mt-1.5 leading-relaxed">
                    Streams video only to your PC so sound plays directly from your Nothing Phone stereo speakers with zero lag.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => onChangeAudioMode('pc')}
                  className={`p-4 rounded-xl border text-left transition-colors ${
                    audioMode === 'pc'
                      ? 'bg-[#FFF1F2] dark:bg-[#231017] border-[#E11D48]'
                      : 'bg-[#F4F4F0] dark:bg-[#0C0E13] border-[#DCDCD4] dark:border-[#242834]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#111318] dark:text-[#F5F5F2]">
                    <Speaker className="w-4 h-4 text-[#E11D48]" />
                    PC Speakers / Headphones
                  </div>
                  <p className="text-xs text-[#5A606E] dark:text-[#9499A6] mt-1.5 leading-relaxed">
                    Forwards live media audio alongside video to your computer whenever you connect speakers or headphones.
                  </p>
                </button>
              </div>
            </section>

            {/* Video Latency Presets */}
            <section className="studio-panel rounded-2xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#222633] p-6 flex flex-col gap-4">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-sm font-semibold text-[#111318] dark:text-[#F5F5F2]">Wi-Fi Video Latency Preset</h2>
                <span className="text-xs text-[#5A606E] dark:text-[#9499A6] font-mono">Hardware H.264 priority</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {QUALITY_PRESETS.map((preset) => {
                  const active = preset.id === selectedPreset.id;
                  return (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => onSelectPreset(preset)}
                      className={`p-3.5 rounded-xl border text-left transition-colors ${
                        active
                          ? 'bg-[#FFF1F2] dark:bg-[#231017] border-[#E11D48]'
                          : 'bg-[#F4F4F0] dark:bg-[#0C0E13] border-[#DCDCD4] dark:border-[#242834]'
                      }`}
                    >
                      <div className="text-xs font-semibold text-[#111318] dark:text-[#F5F5F2] font-mono tabular-nums">
                        {preset.label}
                      </div>
                      <p className="text-xs text-[#5A606E] dark:text-[#9499A6] mt-1">{preset.summary}</p>
                    </button>
                  );
                })}
              </div>

              <div className="pt-3 border-t border-[#DCDCD4] dark:border-[#222633] flex items-center gap-2 text-xs text-[#5A606E] dark:text-[#9499A6]">
                <Wifi className="w-3.5 h-3.5 text-[#E11D48] shrink-0" />
                <span>Connect both devices to 5 GHz Wi-Fi for lowest wireless delay, or use USB Cable mode for 120 fps zero-buffer streaming.</span>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
