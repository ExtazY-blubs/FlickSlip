import { useState } from 'react';
import { Check, Copy, RefreshCw, Smartphone, Speaker, Wifi } from 'lucide-react';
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
    <div className="flex-1 overflow-y-auto p-6 bg-[#F5F5F2] dark:bg-[#090A0D]">
      <div className="max-w-5xl mx-auto flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DCDCD4] dark:border-[#242834] pb-5">
          <div>
            <h1 className="text-xl font-semibold text-[#111318] dark:text-[#F5F5F2] tracking-tight">
              Same Wi-Fi Network Mirroring
            </h1>
            <p className="text-sm text-[#5A606E] dark:text-[#9499A6] mt-1">
              Peer-to-peer WebRTC streaming over your local Wi-Fi router with zero playout buffering.
            </p>
          </div>

          <button
            type="button"
            onClick={onOpenSenderHere}
            className="h-9 px-3.5 rounded-lg bg-white dark:bg-[#181B22] hover:bg-[#ECECE6] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] text-xs font-medium text-[#111318] dark:text-[#E2E4EA] transition-colors whitespace-nowrap shrink-0"
          >
            Preview Phone Sender View
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <section className="lg:col-span-5 rounded-xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#242834] p-6 flex flex-col gap-5">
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
              <QrCodeBox value={senderUrl} size={204} />
            </div>

            <div className="text-center">
              <div className="text-xs text-[#5A606E] dark:text-[#9499A6]">6-Digit Pairing Code</div>
              <div className="text-3xl font-semibold font-mono tracking-widest text-[#111318] dark:text-[#F5F5F2] tabular-nums mt-1">
                {formattedCode}
              </div>
              <p className="text-xs text-[#6B7180] dark:text-[#7F8594] mt-2">
                {peerConnected
                  ? `Connected to ${peerMeta?.deviceName || 'Mobile Device'} (${peerMeta?.platform || 'Android'})`
                  : 'Scan QR or open the URL below in Chrome on your Nothing Phone (3a) Pro'}
              </p>
            </div>

            {primaryLan && (
              <div className="flex items-center gap-1 p-1 rounded-lg bg-[#EBEBE6] dark:bg-[#090A0D] border border-[#DCDCD4] dark:border-[#242834]">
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
                className="flex-1 h-9 px-3 rounded-lg bg-[#F5F5F2] dark:bg-[#090A0D] border border-[#DCDCD4] dark:border-[#262B38] font-mono text-xs text-[#5A606E] dark:text-[#9499A6] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => copyValue('url', senderUrl)}
                className="h-9 px-3 rounded-lg bg-[#F5F5F2] dark:bg-[#181B22] hover:bg-[#EAEAE4] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] text-xs font-medium text-[#111318] dark:text-white flex items-center gap-1.5 shrink-0"
              >
                {copiedKey === 'url' ? <Check className="w-3.5 h-3.5 text-[#10B981]" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedKey === 'url' ? 'Copied' : 'Copy'}
              </button>
            </div>
          </section>

          <div className="lg:col-span-7 flex flex-col gap-6">
            <section className="rounded-xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#242834] p-6 flex flex-col gap-4">
              <div>
                <h2 className="text-sm font-semibold text-[#111318] dark:text-[#F5F5F2]">Audio Playback Output</h2>
                <p className="text-xs text-[#5A606E] dark:text-[#9499A6] mt-1">
                  Switch any time with <kbd className="font-mono text-[#111318] dark:text-white px-1.5 py-0.5 bg-[#EBEBE6] dark:bg-[#1C2029] rounded">M</kbd>. Phone Speakers is selected by default when your PC has no speakers.
                </p>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => onChangeAudioMode('phone')}
                  className={`p-4 rounded-lg border text-left transition-colors ${
                    audioMode === 'phone'
                      ? 'bg-[#FFF1F2] dark:bg-[#231017] border-[#E11D48]'
                      : 'bg-[#F5F5F2] dark:bg-[#0D0F14] border-[#DCDCD4] dark:border-[#242834] hover:border-[#B5B5AC] dark:hover:border-[#363B4B]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#111318] dark:text-[#F5F5F2]">
                    <Smartphone className="w-4 h-4 text-[#E11D48]" />
                    Phone Speakers (Default)
                  </div>
                  <p className="text-xs text-[#5A606E] dark:text-[#9499A6] mt-1.5 leading-relaxed">
                    Streams video only to your PC. Sound plays directly from your Nothing Phone (3a) Pro stereo speakers with zero audio encoding lag.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => onChangeAudioMode('pc')}
                  className={`p-4 rounded-lg border text-left transition-colors ${
                    audioMode === 'pc'
                      ? 'bg-[#FFF1F2] dark:bg-[#231017] border-[#E11D48]'
                      : 'bg-[#F5F5F2] dark:bg-[#0D0F14] border-[#DCDCD4] dark:border-[#242834] hover:border-[#B5B5AC] dark:hover:border-[#363B4B]'
                  }`}
                >
                  <div className="flex items-center gap-2 text-sm font-semibold text-[#111318] dark:text-[#F5F5F2]">
                    <Speaker className="w-4 h-4 text-[#E11D48]" />
                    PC Speakers / Headphones
                  </div>
                  <p className="text-xs text-[#5A606E] dark:text-[#9499A6] mt-1.5 leading-relaxed">
                    Forwards live media audio alongside video to your computer whenever you connect PC speakers or headphones.
                  </p>
                </button>
              </div>
            </section>

            <section className="rounded-xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#242834] p-6 flex flex-col gap-4">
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
                      className={`p-3.5 rounded-lg border text-left transition-colors ${
                        active
                          ? 'bg-[#FFF1F2] dark:bg-[#231017] border-[#E11D48]'
                          : 'bg-[#F5F5F2] dark:bg-[#0D0F14] border-[#DCDCD4] dark:border-[#242834] hover:border-[#B5B5AC] dark:hover:border-[#363B4B]'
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

              <div className="pt-3 border-t border-[#DCDCD4] dark:border-[#242834] flex flex-col gap-1.5 text-xs text-[#5A606E] dark:text-[#9499A6]">
                <div className="flex items-center gap-2 text-[#111318] dark:text-[#E2E4EA] font-medium">
                  <Wifi className="w-3.5 h-3.5 text-[#E11D48]" />
                  Tips for zero-delay video over Wi-Fi on Nothing Phone (3a) Pro
                </div>
                <p>1. Connect both your PC and Nothing Phone to the same 5 GHz Wi-Fi band.</p>
                <p>2. Keep Audio set to Phone Speakers so WebRTC skips audio jitter buffering.</p>
                <p>3. For DRM apps or 120 fps zero-lag playback with full custom keyboard mapping, use USB Cable mode.</p>
              </div>
            </section>
          </div>
        </div>
      </div>
    </div>
  );
}
