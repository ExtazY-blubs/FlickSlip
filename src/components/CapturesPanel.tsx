import { Camera, Download, Trash2, Video } from 'lucide-react';
import type { CaptureAsset } from '../types';

interface CapturesPanelProps {
  captures: CaptureAsset[];
  onDeleteCapture: (id: string) => void;
  onGoToStage: () => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function CapturesPanel({ captures, onDeleteCapture, onGoToStage }: CapturesPanelProps) {
  return (
    <div className="flex-1 overflow-y-auto p-6 bg-[#F5F5F2] dark:bg-[#090A0D]">
      <div className="max-w-5xl mx-auto flex flex-col gap-6">
        <div className="flex flex-wrap items-end justify-between gap-4 border-b border-[#DCDCD4] dark:border-[#242834] pb-5">
          <div>
            <h1 className="text-xl font-semibold text-[#111318] dark:text-[#F5F5F2] tracking-tight">
              Session Captures
            </h1>
            <p className="text-sm text-[#5A606E] dark:text-[#9499A6] mt-1">
              PNG snapshots and WebM screen recordings saved from your active mirrored stream.
            </p>
          </div>
          <span className="text-xs text-[#5A606E] dark:text-[#9499A6] font-mono tabular-nums">
            {captures.length} {captures.length === 1 ? 'item' : 'items'}
          </span>
        </div>

        {captures.length === 0 ? (
          <div className="rounded-xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#242834] p-10 text-center flex flex-col items-center gap-3">
            <Camera className="w-8 h-8 text-[#8A8F9B]" />
            <h2 className="text-base font-semibold text-[#111318] dark:text-[#F5F5F2]">
              No snapshots or recordings yet
            </h2>
            <p className="text-sm text-[#5A606E] dark:text-[#9499A6] max-w-md">
              Start mirroring your phone (or test with a local window) and click Snapshot or Record in the Mirror Stage toolbar.
            </p>
            <button
              type="button"
              onClick={onGoToStage}
              className="mt-2 h-9 px-4 rounded-lg bg-[#E11D48] hover:bg-[#BE123C] text-white text-xs font-medium transition-colors"
            >
              Return to Mirror Stage
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
            {captures.map((item) => (
              <article
                key={item.id}
                className="rounded-xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#242834] overflow-hidden flex flex-col"
              >
                <div className="aspect-video bg-black flex items-center justify-center overflow-hidden">
                  {item.kind === 'screenshot' ? (
                    <img src={item.url} alt={item.filename} className="w-full h-full object-contain" />
                  ) : (
                    <video src={item.url} controls className="w-full h-full object-contain" />
                  )}
                </div>

                <div className="p-4 flex flex-col gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-1.5 text-sm font-medium text-[#111318] dark:text-[#F5F5F2] truncate">
                      {item.kind === 'screenshot' ? (
                        <Camera className="w-3.5 h-3.5 text-[#E11D48] shrink-0" />
                      ) : (
                        <Video className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" />
                      )}
                      <span className="truncate">{item.filename}</span>
                    </div>
                    <div className="text-xs text-[#5A606E] dark:text-[#9499A6] font-mono tabular-nums mt-1">
                      {item.width}×{item.height} · {formatBytes(item.sizeBytes)}
                      {item.durationSec ? ` · ${item.durationSec}s` : ''}
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#ECECE6] dark:border-[#1C202A]">
                    <a
                      href={item.url}
                      download={item.filename}
                      className="h-8 px-3 rounded-md bg-[#F5F5F2] dark:bg-[#181B22] hover:bg-[#EAEAE4] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] text-xs font-medium text-[#111318] dark:text-white inline-flex items-center gap-1.5 transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </a>
                    <button
                      type="button"
                      onClick={() => onDeleteCapture(item.id)}
                      className="h-8 px-2.5 rounded-md text-xs text-[#5A606E] dark:text-[#9499A6] hover:text-[#E11D48] inline-flex items-center gap-1 transition-colors"
                      aria-label={`Delete ${item.filename}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      Remove
                    </button>
                  </div>
                </div>
              </article>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
