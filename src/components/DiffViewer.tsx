import { useMemo, useState } from 'react';
import {
  Check,
  Columns2,
  CopyPlus,
  RefreshCw,
  Rows3,
  Undo2,
  X,
} from 'lucide-react';
import { computeLineDiff } from '../utils/diff';
import { estimateTokens } from '../utils/templateEngine';

interface DiffViewerProps {
  title: string;
  subtitle?: string;
  originalLabel?: string;
  modifiedLabel?: string;
  originalText: string;
  modifiedText: string;
  mode: 'improvement' | 'version_compare';
  isIterating?: boolean;
  onAccept?: () => void;
  onSaveAsVariation?: () => void;
  onIterateFurther?: () => void;
  onRestoreVersion?: () => void;
  onDiscard: () => void;
}

export function DiffViewer({
  title,
  subtitle,
  originalLabel = 'Original',
  modifiedLabel = 'Improved',
  originalText,
  modifiedText,
  mode,
  isIterating = false,
  onAccept,
  onSaveAsVariation,
  onIterateFurther,
  onRestoreVersion,
  onDiscard,
}: DiffViewerProps) {
  const [viewMode, setViewMode] = useState<'side_by_side' | 'unified'>('side_by_side');

  const diff = useMemo(() => computeLineDiff(originalText, modifiedText), [originalText, modifiedText]);
  const origTokens = useMemo(() => estimateTokens(originalText), [originalText]);
  const modTokens = useMemo(() => estimateTokens(modifiedText), [modifiedText]);
  const tokenDelta = modTokens - origTokens;
  const tokenPct = origTokens > 0 ? Math.round((tokenDelta / origTokens) * 100) : 0;

  return (
    <div
      role="region"
      aria-label="Prompt visual diff viewer"
      className="flex flex-col h-full studio-canvas"
    >
      {/* Top Diff Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-zinc-200/80 dark:border-white/[0.06] bg-white/80 dark:bg-white/[0.015] backdrop-blur-md">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="text-sm font-semibold tracking-[-0.015em] text-zinc-950 dark:text-white truncate">
              {title}
            </h2>
            <span className="text-xs font-mono tabular-nums font-medium text-emerald-700 dark:text-emerald-400">
              +{diff.addedCount}
            </span>
            <span className="text-xs font-mono tabular-nums font-medium text-rose-700 dark:text-rose-400">
              −{diff.removedCount}
            </span>
            <span className="text-xs text-zinc-500 dark:text-zinc-400 font-mono tabular-nums">
              {origTokens} → {modTokens} tok ({tokenDelta >= 0 ? `+${tokenPct}%` : `${tokenPct}%`})
            </span>
          </div>
          {subtitle && (
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 truncate">{subtitle}</p>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* View Toggle */}
          <div
            role="group"
            aria-label="Diff view layout"
            className="inline-flex items-center p-0.5 rounded-lg border border-zinc-200/90 dark:border-white/[0.07] bg-zinc-100/90 dark:bg-white/[0.03]"
          >
            <button
              type="button"
              onClick={() => setViewMode('side_by_side')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-xs font-medium transition-all whitespace-nowrap shrink-0 ${
                viewMode === 'side_by_side'
                  ? 'bg-white dark:bg-white/[0.11] text-zinc-950 dark:text-white shadow-xs dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
              }`}
            >
              <Columns2 className="w-3.5 h-3.5" />
              <span>Side-by-Side</span>
            </button>
            <button
              type="button"
              onClick={() => setViewMode('unified')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-xs font-medium transition-all whitespace-nowrap shrink-0 ${
                viewMode === 'unified'
                  ? 'bg-white dark:bg-white/[0.11] text-zinc-950 dark:text-white shadow-xs dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
              }`}
            >
              <Rows3 className="w-3.5 h-3.5" />
              <span>Unified</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onDiscard}
            aria-label="Close diff viewer"
            className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Diff Canvas */}
      <div className="flex-1 overflow-auto font-mono text-xs leading-6">
        {viewMode === 'side_by_side' ? (
          <div className="min-w-[640px]">
            <div className="grid grid-cols-2 border-b border-zinc-200/80 dark:border-white/[0.06] bg-zinc-50/95 dark:bg-[#0D0D13]/95 sticky top-0 z-10 text-[11px] font-sans font-medium text-zinc-500 dark:text-zinc-400">
              <div className="px-4 py-2 border-r border-zinc-200/80 dark:border-white/[0.06]">
                {originalLabel}
              </div>
              <div className="px-4 py-2">{modifiedLabel}</div>
            </div>
            <div>
              {diff.sideBySide.map((row, idx) => (
                <div
                  key={idx}
                  className="grid grid-cols-2 border-b border-zinc-100/80 dark:border-white/[0.03]"
                >
                  {/* Left cell */}
                  <div
                    className={`flex border-r border-zinc-200/80 dark:border-white/[0.06] ${
                      row.left.type === 'removed'
                        ? 'bg-rose-500/10 dark:bg-rose-500/[0.14] text-rose-900 dark:text-rose-200'
                        : row.left.type === 'empty'
                          ? 'bg-zinc-100/60 dark:bg-white/[0.015]'
                          : 'text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <span className="w-10 shrink-0 select-none text-right pr-2.5 text-zinc-400 dark:text-zinc-600 tabular-nums">
                      {row.left.lineNumber ?? ''}
                    </span>
                    <span className="w-4 shrink-0 select-none text-center font-semibold">
                      {row.left.type === 'removed' ? '−' : ''}
                    </span>
                    <span className="flex-1 pr-3 whitespace-pre-wrap break-words">
                      {row.left.content || ' '}
                    </span>
                  </div>

                  {/* Right cell */}
                  <div
                    className={`flex ${
                      row.right.type === 'added'
                        ? 'bg-emerald-500/10 dark:bg-emerald-500/[0.14] text-emerald-900 dark:text-emerald-200'
                        : row.right.type === 'empty'
                          ? 'bg-zinc-100/60 dark:bg-white/[0.015]'
                          : 'text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <span className="w-10 shrink-0 select-none text-right pr-2.5 text-zinc-400 dark:text-zinc-600 tabular-nums">
                      {row.right.lineNumber ?? ''}
                    </span>
                    <span className="w-4 shrink-0 select-none text-center font-semibold">
                      {row.right.type === 'added' ? '+' : ''}
                    </span>
                    <span className="flex-1 pr-3 whitespace-pre-wrap break-words">
                      {row.right.content || ' '}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <div>
            {diff.lines.map((line, idx) => (
              <div
                key={idx}
                className={`flex border-b border-zinc-100/60 dark:border-white/[0.03] ${
                  line.type === 'added'
                    ? 'bg-emerald-500/10 dark:bg-emerald-500/[0.14] text-emerald-900 dark:text-emerald-200'
                    : line.type === 'removed'
                      ? 'bg-rose-500/10 dark:bg-rose-500/[0.14] text-rose-900 dark:text-rose-200'
                      : 'text-zinc-700 dark:text-zinc-300'
                }`}
              >
                <span className="w-10 shrink-0 select-none text-right pr-2 text-zinc-400 dark:text-zinc-600 tabular-nums">
                  {line.oldLineNumber ?? ''}
                </span>
                <span className="w-10 shrink-0 select-none text-right pr-2 text-zinc-400 dark:text-zinc-600 tabular-nums border-r border-zinc-200/70 dark:border-white/[0.06]">
                  {line.newLineNumber ?? ''}
                </span>
                <span className="w-6 shrink-0 select-none text-center font-semibold">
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

      {/* Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 px-5 py-3 border-t border-zinc-200/80 dark:border-white/[0.06] bg-white/90 dark:bg-[#09090D]">
        {mode === 'improvement' ? (
          <>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onDiscard}
                className="px-3 py-1.5 rounded-lg btn-glass text-xs font-medium text-zinc-700 dark:text-zinc-300 whitespace-nowrap shrink-0"
              >
                Discard
              </button>
              {onIterateFurther && (
                <button
                  type="button"
                  onClick={onIterateFurther}
                  disabled={isIterating}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg btn-glass text-xs font-medium text-zinc-700 dark:text-zinc-300 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${isIterating ? 'animate-spin' : ''}`} />
                  <span>{isIterating ? 'Iterating…' : 'Iterate Further'}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-2">
              {onSaveAsVariation && (
                <button
                  type="button"
                  onClick={onSaveAsVariation}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg btn-glass text-xs font-medium text-zinc-800 dark:text-zinc-200 whitespace-nowrap shrink-0"
                >
                  <CopyPlus className="w-3.5 h-3.5" />
                  <span>Save as New Variation</span>
                </button>
              )}
              {onAccept && (
                <button
                  type="button"
                  onClick={onAccept}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg btn-primary-platinum text-xs font-semibold whitespace-nowrap shrink-0"
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>Accept & Replace</span>
                </button>
              )}
            </div>
          </>
        ) : (
          <>
            <button
              type="button"
              onClick={onDiscard}
              className="px-3 py-1.5 rounded-lg btn-glass text-xs font-medium text-zinc-700 dark:text-zinc-300 whitespace-nowrap shrink-0"
            >
              Back to Editor
            </button>
            {onRestoreVersion && (
              <button
                type="button"
                onClick={onRestoreVersion}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg btn-primary-platinum text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Undo2 className="w-3.5 h-3.5" />
                <span>Restore {originalLabel}</span>
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
