import { useMemo, useState } from 'react';
import { Clock, GitCompare, RotateCcw, X } from 'lucide-react';
import type { PromptItem, PromptVersion } from '../types/prompt';
import { computeLineDiff } from '../utils/diff';

interface VersionHistoryDrawerProps {
  isOpen: boolean;
  prompt: PromptItem;
  onRestoreVersion: (version: PromptVersion) => void;
  onClose: () => void;
}

function formatTimestamp(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

function composeVersionText(v: Pick<PromptVersion, 'isSplitMode' | 'systemPrompt' | 'userPrompt'>): string {
  if (v.isSplitMode && v.systemPrompt.trim()) {
    return `AI Instructions:\n${v.systemPrompt.trim()}\n\nPrompt:\n${v.userPrompt.trim()}`;
  }
  return v.userPrompt;
}

export function VersionHistoryDrawer({
  isOpen,
  prompt,
  onRestoreVersion,
  onClose,
}: VersionHistoryDrawerProps) {
  const reversedVersions = useMemo(
    () => [...prompt.versions].reverse(),
    [prompt.versions]
  );

  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selectedVersion = useMemo(() => {
    if (selectedId) {
      const found = reversedVersions.find((v) => v.id === selectedId);
      if (found) return found;
    }
    return reversedVersions[0] ?? null;
  }, [reversedVersions, selectedId]);

  const currentText = useMemo(
    () =>
      composeVersionText({
        isSplitMode: prompt.isSplitMode,
        systemPrompt: prompt.systemPrompt,
        userPrompt: prompt.userPrompt,
      }),
    [prompt.isSplitMode, prompt.systemPrompt, prompt.userPrompt]
  );

  const diff = useMemo(() => {
    if (!selectedVersion) return null;
    const selectedText = composeVersionText(selectedVersion);
    return computeLineDiff(selectedText, currentText);
  }, [selectedVersion, currentText]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Saved Versions"
      className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl h-full flex flex-col bg-white dark:bg-[#141720] border-l border-zinc-200 dark:border-white/[0.1] shadow-2xl animate-modal-in"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-200/80 dark:border-white/[0.08] flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <Clock className="w-4 h-4 text-indigo-600 dark:text-indigo-400 shrink-0" />
            <div className="min-w-0">
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-white truncate">
                Saved Versions · {prompt.title || 'Untitled Prompt'}
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                {prompt.versions.length} saved {prompt.versions.length === 1 ? 'version' : 'versions'} · Compare with your current draft or restore in one click.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close saved versions"
            className="p-1.5 rounded-xl text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.07] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Two-column Drawer Body: Saved Versions List + Comparison */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Versions List */}
          <div className="w-full md:w-64 shrink-0 border-b md:border-b-0 md:border-r border-zinc-200/80 dark:border-white/[0.08] overflow-y-auto max-h-48 md:max-h-none p-3 space-y-1.5 bg-[#F9FAFB] dark:bg-[#10121A]">
            {reversedVersions.length === 0 ? (
              <p className="p-3 text-xs text-zinc-500">No versions saved yet.</p>
            ) : (
              reversedVersions.map((ver, idx) => {
                const active = selectedVersion?.id === ver.id;
                return (
                  <button
                    key={ver.id}
                    type="button"
                    onClick={() => setSelectedId(ver.id)}
                    className={`w-full text-left px-3 py-2.5 rounded-xl transition-colors ${
                      active
                        ? 'bg-white dark:bg-[#1C202E] border border-zinc-200 dark:border-white/[0.12] text-zinc-950 dark:text-white shadow-2xs'
                        : 'border border-transparent text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-white/[0.05]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                        v{ver.versionNumber}
                      </span>
                      {idx === 0 && (
                        <span className="text-[11px] font-medium text-emerald-600 dark:text-emerald-400">
                          Latest
                        </span>
                      )}
                    </div>
                    <div className="text-xs font-medium mt-0.5 truncate">{ver.label}</div>
                    <div className="text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500 mt-0.5">
                      {formatTimestamp(ver.createdAt)}
                    </div>
                  </button>
                );
              })
            )}
          </div>

          {/* Comparison Preview */}
          <div className="flex-1 min-w-0 flex flex-col overflow-hidden">
            {selectedVersion && diff ? (
              <>
                <div className="px-5 py-3.5 border-b border-zinc-200/80 dark:border-white/[0.08] flex flex-wrap items-center justify-between gap-2 shrink-0">
                  <div className="flex items-center gap-2 text-xs min-w-0">
                    <GitCompare className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    <span className="font-medium text-zinc-900 dark:text-zinc-100 truncate">
                      Version {selectedVersion.versionNumber} vs Current Draft
                    </span>
                    <span className="font-mono tabular-nums text-emerald-600 dark:text-emerald-400">
                      +{diff.addedCount}
                    </span>
                    <span className="font-mono tabular-nums text-rose-600 dark:text-rose-400">
                      −{diff.removedCount}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      onRestoreVersion(selectedVersion);
                      onClose();
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl btn-primary text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>Restore v{selectedVersion.versionNumber}</span>
                  </button>
                </div>

                <div className="flex-1 overflow-auto font-mono text-xs leading-6">
                  {diff.addedCount === 0 && diff.removedCount === 0 ? (
                    <div className="p-6 space-y-3">
                      <p className="font-sans text-xs text-zinc-500 dark:text-zinc-400">
                        This version matches your current draft.
                      </p>
                      <pre className="p-4 rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-[#F9FAFB] dark:bg-[#10121A] whitespace-pre-wrap break-words text-zinc-800 dark:text-zinc-200">
                        {composeVersionText(selectedVersion) || '(Empty prompt)'}
                      </pre>
                    </div>
                  ) : (
                    <div>
                      {diff.lines.map((line, i) => (
                        <div
                          key={i}
                          className={`flex border-b border-zinc-100 dark:border-white/[0.04] ${
                            line.type === 'added'
                              ? 'bg-emerald-500/10 text-emerald-900 dark:text-emerald-200'
                              : line.type === 'removed'
                                ? 'bg-rose-500/10 text-rose-900 dark:text-rose-200'
                                : 'text-zinc-700 dark:text-zinc-300'
                          }`}
                        >
                          <span className="w-9 shrink-0 select-none text-right pr-2 text-zinc-400 dark:text-zinc-600 tabular-nums">
                            {line.oldLineNumber ?? ''}
                          </span>
                          <span className="w-9 shrink-0 select-none text-right pr-2 text-zinc-400 dark:text-zinc-600 tabular-nums border-r border-zinc-200/70 dark:border-white/[0.06]">
                            {line.newLineNumber ?? ''}
                          </span>
                          <span className="w-5 shrink-0 select-none text-center font-semibold">
                            {line.type === 'added' ? '+' : line.type === 'removed' ? '−' : ' '}
                          </span>
                          <span className="flex-1 pr-4 whitespace-pre-wrap break-words">
                            {line.content || ' '}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            ) : (
              <div className="flex-1 flex items-center justify-center text-xs text-zinc-500">
                Select a version on the left to preview it.
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
