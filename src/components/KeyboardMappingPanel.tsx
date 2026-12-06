import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, ArrowLeftRight, Check, Keyboard, Play, RotateCcw } from 'lucide-react';
import type { ActionCategory, AndroidActionId, KeyBinding, SeekMethod } from '../types';
import {
  formatKeycapLabel,
  getAdbCommandPreview,
  KEYMAP_PRESETS,
  MANUAL_KEY_OPTIONS,
  normalizeCapturedKey,
} from '../lib/keymap';

interface KeyboardMappingPanelProps {
  bindings: KeyBinding[];
  onChangeBindings: (next: KeyBinding[]) => void;
  onResetDefaults: () => void;
  seekSeconds: number;
  seekMethod: SeekMethod;
  onTestAction: (action: AndroidActionId) => Promise<string>;
}

const KEY_GROUPS: Array<'Control' | 'Arrows' | 'Letters' | 'Numbers' | 'Function'> = [
  'Control',
  'Arrows',
  'Letters',
  'Numbers',
  'Function',
];

export function KeyboardMappingPanel({
  bindings,
  onChangeBindings,
  onResetDefaults,
  seekSeconds,
  seekMethod,
  onTestAction,
}: KeyboardMappingPanelProps) {
  const [filter, setFilter] = useState<'all' | ActionCategory>('all');
  const [capturingAction, setCapturingAction] = useState<AndroidActionId | null>(null);
  const [conflict, setConflict] = useState<{
    targetAction: AndroidActionId;
    existingAction: AndroidActionId;
    key: string;
  } | null>(null);
  const [testFeedback, setTestFeedback] = useState<Record<string, string>>({});

  const visibleBindings = useMemo(() => {
    if (filter === 'all') return bindings;
    return bindings.filter((b) => b.category === filter);
  }, [bindings, filter]);

  const applyKeyBinding = (targetAction: AndroidActionId, rawKey: string) => {
    const normalized = normalizeCapturedKey(rawKey);
    if (!normalized) return;

    const existing = bindings.find(
      (b) => b.action !== targetAction && b.enabled && normalizeCapturedKey(b.key) === normalized
    );

    if (existing) {
      setConflict({ targetAction, existingAction: existing.action, key: normalized });
    } else {
      setConflict(null);
    }

    onChangeBindings(
      bindings.map((b) => (b.action === targetAction ? { ...b, key: normalized, enabled: true } : b))
    );
    setCapturingAction(null);
  };

  // Live press-to-capture keyboard listener
  useEffect(() => {
    if (!capturingAction) return;

    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();

      // Ignore lone modifier keys
      if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) {
        return;
      }

      if (e.key === 'Escape') {
        setCapturingAction(null);
        return;
      }

      applyKeyBinding(capturingAction, e.key);
    };

    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [capturingAction, bindings]);

  const handleSwapConflict = () => {
    if (!conflict) return;
    const targetPrev = bindings.find((b) => b.action === conflict.targetAction);
    const existingBinding = bindings.find((b) => b.action === conflict.existingAction);
    if (!targetPrev || !existingBinding) {
      setConflict(null);
      return;
    }

    // Pick a clean unassigned fallback or swap with secondary key
    const usedKeys = new Set(bindings.map((b) => normalizeCapturedKey(b.key)));
    const fallbackCandidate =
      MANUAL_KEY_OPTIONS.find((opt) => !usedKeys.has(normalizeCapturedKey(opt.value)))?.value || 'f12';

    onChangeBindings(
      bindings.map((b) => {
        if (b.action === conflict.existingAction) {
          return { ...b, key: fallbackCandidate };
        }
        return b;
      })
    );
    setConflict(null);
  };

  const handleDisableConflicting = () => {
    if (!conflict) return;
    onChangeBindings(
      bindings.map((b) => (b.action === conflict.existingAction ? { ...b, enabled: false } : b))
    );
    setConflict(null);
  };

  const handleToggleEnabled = (action: AndroidActionId) => {
    onChangeBindings(
      bindings.map((b) => (b.action === action ? { ...b, enabled: !b.enabled } : b))
    );
  };

  const handleTest = async (action: AndroidActionId) => {
    const result = await onTestAction(action);
    setTestFeedback((prev) => ({ ...prev, [action]: result }));
    window.setTimeout(() => {
      setTestFeedback((prev) => {
        const next = { ...prev };
        delete next[action];
        return next;
      });
    }, 1800);
  };

  const existingConflictLabel = conflict
    ? bindings.find((b) => b.action === conflict.existingAction)?.label || conflict.existingAction
    : '';
  const targetConflictLabel = conflict
    ? bindings.find((b) => b.action === conflict.targetAction)?.label || conflict.targetAction
    : '';

  return (
    <section className="studio-panel rounded-2xl bg-white dark:bg-[#111318] border border-[#DCDCD4] dark:border-[#222633] p-6 flex flex-col gap-5">
      {/* Header & Controls */}
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <Keyboard className="w-4 h-4 text-[#E11D48]" />
            <h2 className="text-base font-semibold text-[#111318] dark:text-[#F5F5F2]">
              Keyboard Mapping (ADB Shell Input)
            </h2>
          </div>
          <p className="text-xs text-[#5A606E] dark:text-[#9499A6] mt-1">
            Bind PC keys to Android playback and system actions via live key capture or dropdown. Changes sync instantly to Mirror Stage, local ADB, and downloaded USB scripts.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Segmented Category Filter */}
          <div className="flex items-center gap-0.5 p-0.5 rounded-lg bg-[#EBEBE6] dark:bg-[#090A0D] border border-[#DCDCD4] dark:border-[#242834]">
            {(['all', 'video', 'navigation'] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setFilter(tab)}
                className={`h-8 px-3 rounded-md text-xs font-medium capitalize transition-colors whitespace-nowrap ${
                  filter === tab
                    ? 'bg-white dark:bg-[#1D202A] text-[#111318] dark:text-[#F5F5F2] shadow-xs'
                    : 'text-[#5A606E] dark:text-[#9499A6] hover:text-[#111318] dark:hover:text-white'
                }`}
              >
                {tab === 'all' ? 'All' : tab === 'video' ? 'Video' : 'Navigation'}
              </button>
            ))}
          </div>

          <select
            aria-label="Apply keymap preset"
            defaultValue=""
            onChange={(e) => {
              const presetKey = e.target.value as 'cinema' | 'navigation' | '';
              if (presetKey && KEYMAP_PRESETS[presetKey]) {
                onChangeBindings(KEYMAP_PRESETS[presetKey].bindings);
                setConflict(null);
              }
              e.target.value = '';
            }}
            className="h-9 px-3 rounded-lg bg-[#F5F5F2] dark:bg-[#181B22] border border-[#DCDCD4] dark:border-[#2A2F3D] text-xs font-medium text-[#111318] dark:text-[#F5F5F2] focus:outline-none focus:border-[#E11D48]"
          >
            <option value="" disabled>
              Load Preset…
            </option>
            <option value="cinema">{KEYMAP_PRESETS.cinema.name}</option>
            <option value="navigation">{KEYMAP_PRESETS.navigation.name}</option>
          </select>

          <button
            type="button"
            onClick={() => {
              onResetDefaults();
              setConflict(null);
              setCapturingAction(null);
            }}
            className="h-9 px-3 rounded-lg bg-[#F5F5F2] dark:bg-[#181B22] hover:bg-[#E7E7E1] dark:hover:bg-[#222631] border border-[#DCDCD4] dark:border-[#2A2F3D] text-xs font-medium text-[#373C47] dark:text-[#D4D7DF] inline-flex items-center gap-1.5 transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset
          </button>
        </div>
      </div>

      {/* Key Conflict Notice */}
      {conflict && (
        <div className="rounded-lg bg-[#FEF3C7] dark:bg-[#281E0B] border border-[#F59E0B]/50 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-xs text-[#92400E] dark:text-[#FDE68A]">
            <AlertTriangle className="w-4 h-4 text-[#F59E0B] shrink-0" />
            <span>
              Key <strong className="font-mono">{formatKeycapLabel(conflict.key)}</strong> is assigned to both{' '}
              <strong>{targetConflictLabel}</strong> and <strong>{existingConflictLabel}</strong>.
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSwapConflict}
              className="h-7 px-2.5 rounded-md bg-[#F59E0B] hover:bg-[#D97706] text-[#111318] text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap"
            >
              <ArrowLeftRight className="w-3 h-3" />
              Reassign Other
            </button>
            <button
              type="button"
              onClick={handleDisableConflicting}
              className="h-7 px-2.5 rounded-md bg-white/80 dark:bg-[#181B22] border border-[#F59E0B]/40 text-xs font-medium text-[#92400E] dark:text-[#FDE68A] whitespace-nowrap"
            >
              Disable {existingConflictLabel}
            </button>
          </div>
        </div>
      )}

      {/* High-Density Keymap Table */}
      <div className="overflow-x-auto -mx-6 px-6">
        <table className="w-full text-left border-collapse min-w-[700px]">
          <thead>
            <tr className="border-b border-[#DCDCD4] dark:border-[#242834] text-[11px] font-semibold text-[#5A606E] dark:text-[#7F8594]">
              <th className="py-2.5 pr-3 font-medium">Android Action</th>
              <th className="py-2.5 px-3 font-medium">PC Key Binding (Capture &amp; Select)</th>
              <th className="py-2.5 px-3 font-medium">ADB Shell Event</th>
              <th className="py-2.5 pl-3 text-right font-medium">Verify &amp; Active</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#ECECE6] dark:divide-[#1C202A]">
            {visibleBindings.map((binding) => {
              const isCapturing = capturingAction === binding.action;
              const adbCmd = getAdbCommandPreview(binding.action, seekMethod);
              const feedback = testFeedback[binding.action];
              const displayLabel =
                binding.action === 'seek_back'
                  ? `Rewind ${seekSeconds}s`
                  : binding.action === 'seek_forward'
                    ? `Forward ${seekSeconds}s`
                    : binding.label;

              const isDuplicate =
                binding.enabled &&
                bindings.some(
                  (other) =>
                    other.action !== binding.action &&
                    other.enabled &&
                    normalizeCapturedKey(other.key) === normalizeCapturedKey(binding.key)
                );

              return (
                <tr
                  key={binding.action}
                  className={`transition-colors ${
                    !binding.enabled ? 'opacity-50' : 'hover:bg-[#F8F8F5] dark:hover:bg-[#161922]'
                  }`}
                >
                  {/* Column 1: Action Name & Category */}
                  <td className="py-3 pr-3 align-middle">
                    <div className="text-sm font-medium text-[#111318] dark:text-[#F5F5F2]">
                      {displayLabel}
                    </div>
                    <div className="text-xs text-[#6B7180] dark:text-[#7F8594] mt-0.5">
                      {binding.category === 'video' ? 'Video' : 'Android Nav'} · {binding.description}
                    </div>
                  </td>

                  {/* Column 2: Sculpted 3D Keycap Live Capture + Manual Dropdown */}
                  <td className="py-3 px-3 align-middle">
                    <div className="flex items-center gap-2">
                      {isCapturing ? (
                        <div className="flex items-center gap-1.5">
                          <span className="h-8 px-3 rounded-md bg-[#E11D48] text-white font-mono text-xs font-medium inline-flex items-center whitespace-nowrap">
                            Press any key…
                          </span>
                          <button
                            type="button"
                            onClick={() => applyKeyBinding(binding.action, 'Escape')}
                            className="h-8 px-2 rounded-md bg-[#F5F5F2] dark:bg-[#1D202A] border border-[#DCDCD4] dark:border-[#2D3342] font-mono text-[11px] font-medium text-[#111318] dark:text-[#F5F5F2] hover:border-[#E11D48] whitespace-nowrap"
                            title="Assign Escape key to this action"
                          >
                            Bind Esc
                          </button>
                          <button
                            type="button"
                            onClick={() => setCapturingAction(null)}
                            className="h-8 px-2 rounded-md text-xs text-[#6B7180] dark:text-[#9499A6] hover:text-[#111318] dark:hover:text-white whitespace-nowrap"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => setCapturingAction(binding.action)}
                            className={`keycap h-8 min-w-[66px] px-2.5 rounded-md font-mono text-xs font-semibold inline-flex items-center justify-center border transition-colors whitespace-nowrap ${
                              isDuplicate
                                ? 'bg-[#FEF3C7] dark:bg-[#2B200B] border-[#F59E0B] text-[#92400E] dark:text-[#FDE68A]'
                                : 'bg-[#F3F3EE] dark:bg-[#1C2029] border-[#CECEC6] dark:border-[#323847] text-[#111318] dark:text-[#F5F5F2] hover:border-[#E11D48]'
                            }`}
                            title="Click to capture a new PC key live"
                          >
                            {formatKeycapLabel(binding.key)}
                          </button>

                          <select
                            aria-label={`Select PC key for ${displayLabel}`}
                            value={binding.key}
                            onChange={(e) => applyKeyBinding(binding.action, e.target.value)}
                            className="h-8 px-2 rounded-md bg-[#F5F5F2] dark:bg-[#0D0F14] border border-[#DCDCD4] dark:border-[#262B38] text-xs text-[#373C47] dark:text-[#CBD5E1] font-mono focus:outline-none focus:border-[#E11D48]"
                          >
                            {!MANUAL_KEY_OPTIONS.some((opt) => opt.value === binding.key) && (
                              <option value={binding.key}>{formatKeycapLabel(binding.key)}</option>
                            )}
                            {KEY_GROUPS.map((group) => (
                              <optgroup key={group} label={group}>
                                {MANUAL_KEY_OPTIONS.filter((opt) => opt.group === group).map((opt) => (
                                  <option key={opt.value} value={opt.value}>
                                    {opt.label}
                                  </option>
                                ))}
                              </optgroup>
                            ))}
                          </select>
                        </>
                      )}
                    </div>
                  </td>

                  {/* Column 3: Exact ADB Shell Event */}
                  <td className="py-3 px-3 align-middle">
                    <code className="font-mono text-[11px] text-[#4B5160] dark:text-[#9499A6] block max-w-[290px] truncate" title={adbCmd}>
                      {adbCmd}
                    </code>
                  </td>

                  {/* Column 4: Live Test & Enable Toggle */}
                  <td className="py-3 pl-3 align-middle text-right">
                    <div className="inline-flex items-center justify-end gap-2.5">
                      <button
                        type="button"
                        onClick={() => void handleTest(binding.action)}
                        className={`h-8 px-2.5 rounded-md border text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
                          feedback
                            ? 'bg-[#ECFDF5] dark:bg-[#0F291E] border-[#10B981]/50 text-[#047857] dark:text-[#34D399]'
                            : 'bg-[#F5F5F2] dark:bg-[#181B22] hover:bg-[#EAEAE4] dark:hover:bg-[#222631] border-[#DCDCD4] dark:border-[#2A2F3D] text-[#111318] dark:text-[#E2E4EA]'
                        }`}
                        title={`Send ${displayLabel} via ADB immediately`}
                      >
                        {feedback ? (
                          <>
                            <Check className="w-3 h-3" />
                            {feedback}
                          </>
                        ) : (
                          <>
                            <Play className="w-3 h-3 fill-current" />
                            Test
                          </>
                        )}
                      </button>

                      <label className="inline-flex items-center cursor-pointer" title={binding.enabled ? 'Enabled' : 'Disabled'}>
                        <input
                          type="checkbox"
                          checked={binding.enabled}
                          onChange={() => handleToggleEnabled(binding.action)}
                          className="w-4 h-4 rounded accent-[#E11D48] cursor-pointer"
                        />
                      </label>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
