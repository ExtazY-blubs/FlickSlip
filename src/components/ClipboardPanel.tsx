import { useState } from 'react';
import { Check, ClipboardCopy, Send, Trash2 } from 'lucide-react';
import type { ClipboardItem } from '../types';

interface ClipboardPanelProps {
  items: ClipboardItem[];
  peerConnected: boolean;
  onPushClipboard: (text: string) => void;
  onClearClipboard: () => void;
}

export function ClipboardPanel({
  items,
  peerConnected,
  onPushClipboard,
  onClearClipboard,
}: ClipboardPanelProps) {
  const [draft, setDraft] = useState('');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const handleSend = () => {
    const trimmed = draft.trim();
    if (!trimmed) return;
    onPushClipboard(trimmed);
    setDraft('');
  };

  const handleCopy = async (item: ClipboardItem) => {
    try {
      await navigator.clipboard.writeText(item.text);
      setCopiedId(item.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Ignore
    }
  };

  return (
    <div className="flex-1 overflow-y-auto p-6 bg-[#F5F5F2] dark:bg-[#090A0D]">
      <div className="max-w-4xl mx-auto flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DCDCD4] dark:border-[#242834] pb-5">
          <div>
            <h1 className="text-xl font-semibold text-[#111318] dark:text-[#F5F5F2] tracking-tight">
              Two-Way Clipboard Sync
            </h1>
            <p className="text-sm text-[#5A606E] dark:text-[#9499A6] mt-1">
              Send YouTube links, streaming URLs, or text instantly between your PC and Nothing Phone (3a) Pro.
            </p>
          </div>
          {items.length > 0 && (
            <button
              type="button"
              onClick={onClearClipboard}
              className="h-8 px-3 rounded-lg bg-white dark:bg-[#181B22] hover:text-[#E11D48] border border-[#DCDCD4] dark:border-[#2A2F3D] text-xs text-[#5A606E] dark:text-[#9499A6] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Trash2 className="w-3.5 h-3.5" />
              Clear History
            </button>
          )}
        </div>

        <section className="rounded-xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#242834] p-5 flex flex-col gap-3">
          <div className="flex items-center justify-between text-xs text-[#5A606E] dark:text-[#9499A6]">
            <span>Push to paired phone</span>
            <span>{peerConnected ? 'Phone connected' : 'Ready — syncs as soon as phone pairs'}</span>
          </div>
          <div className="flex gap-2.5">
            <input
              type="text"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleSend();
              }}
              placeholder="Paste a video URL or note to send to your phone..."
              className="flex-1 h-10 px-3.5 rounded-lg bg-[#F5F5F2] dark:bg-[#090A0D] border border-[#DCDCD4] dark:border-[#2A2F3D] text-sm text-[#111318] dark:text-white placeholder:text-[#8A8F9B] focus:outline-none focus:border-[#E11D48]"
            />
            <button
              type="button"
              onClick={handleSend}
              disabled={!draft.trim()}
              className="h-10 px-4 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] disabled:bg-[#E2E2DC] dark:disabled:bg-[#1B1E28] disabled:text-[#8A8F9B] text-white text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0"
            >
              <Send className="w-3.5 h-3.5" />
              Send to Phone
            </button>
          </div>
        </section>

        {items.length === 0 ? (
          <div className="rounded-xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#242834] p-10 text-center">
            <h2 className="text-sm font-semibold text-[#111318] dark:text-[#F5F5F2]">Shared clipboard is empty</h2>
            <p className="text-xs text-[#5A606E] dark:text-[#9499A6] mt-1">
              Anything you send from your PC or your paired phone appears here in real time.
            </p>
          </div>
        ) : (
          <div className="rounded-xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#242834] divide-y divide-[#ECECE6] dark:divide-[#1C202A]">
            {items.map((item) => {
              const isUrl = /^https?:\/\//i.test(item.text);
              return (
                <div key={item.id} className="p-4 flex items-center justify-between gap-4">
                  <div className="min-w-0 flex-1">
                    {isUrl ? (
                      <a
                        href={item.text}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="text-sm text-[#E11D48] hover:underline break-all"
                      >
                        {item.text}
                      </a>
                    ) : (
                      <p className="text-sm text-[#111318] dark:text-[#E2E4EA] break-words">{item.text}</p>
                    )}
                    <div className="text-xs text-[#6B7180] dark:text-[#7F8594] mt-1 font-mono tabular-nums">
                      {item.deviceName} · {new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleCopy(item)}
                    className="h-8 px-3 rounded-md bg-[#F5F5F2] dark:bg-[#181B22] hover:bg-[#EAEAE4] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] text-xs font-medium text-[#111318] dark:text-white inline-flex items-center gap-1.5 shrink-0"
                  >
                    {copiedId === item.id ? (
                      <Check className="w-3.5 h-3.5 text-[#10B981]" />
                    ) : (
                      <ClipboardCopy className="w-3.5 h-3.5" />
                    )}
                    {copiedId === item.id ? 'Copied' : 'Copy'}
                  </button>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
