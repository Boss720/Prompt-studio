import { useEffect, useMemo, useState } from 'react';
import {
  ArrowUpRight,
  BookmarkPlus,
  Braces,
  Copy,
  Search,
  X,
} from 'lucide-react';
import type { PromptCategory, PromptItem } from '../types/prompt';
import { PROMPT_CATEGORIES } from '../types/prompt';
import { extractPromptVariables, estimateTokens } from '../utils/templateEngine';

interface PromptLibraryProps {
  curatedPrompts: PromptItem[];
  selectedCategory: PromptCategory | 'All';
  onSelectCategory: (category: PromptCategory | 'All') => void;
  onOpenInStudio: (prompt: PromptItem) => void;
  onCloneToVault: (prompt: PromptItem) => void;
  onCopyPrompt: (prompt: PromptItem) => void;
}

type TypeFilter = 'all' | 'template' | 'system';

const PAGE_SIZE = 48;

export function PromptLibrary({
  curatedPrompts,
  selectedCategory,
  onSelectCategory,
  onOpenInStudio,
  onCloneToVault,
  onCopyPrompt,
}: PromptLibraryProps) {
  const [search, setSearch] = useState('');
  const [typeFilter, setTypeFilter] = useState<TypeFilter>('all');
  const [visibleCount, setVisibleCount] = useState<number>(PAGE_SIZE);
  const [previewPrompt, setPreviewPrompt] = useState<PromptItem | null>(null);

  useEffect(() => {
    setVisibleCount(PAGE_SIZE);
  }, [selectedCategory]);

  const categoryCounts = useMemo(() => {
    const counts = new Map<PromptCategory, number>();
    for (const p of curatedPrompts) {
      counts.set(p.category, (counts.get(p.category) ?? 0) + 1);
    }
    return counts;
  }, [curatedPrompts]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return curatedPrompts.filter((p) => {
      if (selectedCategory !== 'All' && p.category !== selectedCategory) return false;
      if (typeFilter === 'template' && p.type !== 'template') return false;
      if (typeFilter === 'system' && !p.isSplitMode && p.type !== 'system') return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [curatedPrompts, search, selectedCategory, typeFilter]);

  const previewVariables = useMemo(() => {
    if (!previewPrompt) return [];
    return extractPromptVariables(
      previewPrompt.systemPrompt,
      previewPrompt.userPrompt,
      previewPrompt.isSplitMode
    );
  }, [previewPrompt]);

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 studio-canvas">
      {/* Header */}
      <div className="px-6 py-4 border-b border-zinc-200/80 dark:border-white/[0.06] bg-white/80 dark:bg-white/[0.015] backdrop-blur-md space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-[16px] font-semibold tracking-[-0.02em] text-zinc-950 dark:text-white">
              Curated Prompt Library
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              {curatedPrompts.length} production-tested prompts and {'{{variable}}'} templates across {PROMPT_CATEGORIES.length} disciplines.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Search Input */}
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Search curated prompt library"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setVisibleCount(PAGE_SIZE);
                }}
                placeholder="Search prompts, tags…"
                className="w-56 sm:w-64 pl-8.5 pr-3 py-1.5 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-50/90 dark:bg-white/[0.03] text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-violet-500 focus:bg-white dark:focus:bg-[#12121A] transition-colors"
              />
            </div>

            {/* Type Filter Segmented Control */}
            <div
              role="group"
              aria-label="Filter by prompt type"
              className="inline-flex items-center p-0.5 rounded-lg border border-zinc-200/90 dark:border-white/[0.07] bg-zinc-100/90 dark:bg-white/[0.03]"
            >
              {(
                [
                  ['all', 'All'],
                  ['template', 'Templates'],
                  ['system', 'System Prompts'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => {
                    setTypeFilter(id);
                    setVisibleCount(PAGE_SIZE);
                  }}
                  className={`px-2.5 py-1 rounded-[6px] text-xs font-medium transition-all duration-150 whitespace-nowrap shrink-0 ${
                    typeFilter === id
                      ? 'bg-white dark:bg-white/[0.11] text-zinc-950 dark:text-white shadow-xs dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                      : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Category Interactive Filter Bar */}
        <div
          role="group"
          aria-label="Filter by category"
          className="flex items-center gap-1.5 overflow-x-auto md:flex-wrap pb-0.5"
        >
          {(['All', ...PROMPT_CATEGORIES] as const).map((cat) => {
            const active = selectedCategory === cat;
            const count =
              cat === 'All'
                ? curatedPrompts.length
                : (categoryCounts.get(cat) ?? 0);
            return (
              <button
                key={cat}
                type="button"
                onClick={() => {
                  onSelectCategory(cat);
                  setVisibleCount(PAGE_SIZE);
                }}
                className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all duration-150 whitespace-nowrap shrink-0 ${
                  active
                    ? 'btn-primary-platinum font-semibold'
                    : 'bg-zinc-100/85 dark:bg-white/[0.035] text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-white/[0.08]'
                }`}
              >
                <span>{cat}</span>
                <span
                  className={`font-mono tabular-nums text-[10px] ${
                    active ? 'opacity-75' : 'text-zinc-400 dark:text-zinc-500'
                  }`}
                >
                  {count}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Prompt Cards Grid */}
      <div className="flex-1 overflow-y-auto p-6">
        {filtered.length === 0 ? (
          <div className="max-w-sm mx-auto text-center py-16 space-y-2.5">
            <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              No matching prompts found
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Try clearing your search query or switching to All categories.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                onSelectCategory('All');
                setTypeFilter('all');
              }}
              className="mt-2 px-3.5 py-1.5 rounded-lg btn-glass text-xs font-medium text-zinc-800 dark:text-zinc-100"
            >
              Reset Filters
            </button>
          </div>
        ) : (
          <div className="max-w-7xl mx-auto space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filtered.slice(0, visibleCount).map((item) => {
                const vars = extractPromptVariables(
                  item.systemPrompt,
                  item.userPrompt,
                  item.isSplitMode
                );
                const tokens = estimateTokens(`${item.systemPrompt}\n${item.userPrompt}`);
                const snippet = (item.isSplitMode && item.systemPrompt
                  ? item.systemPrompt
                  : item.userPrompt
                )
                  .replace(/\s+/g, ' ')
                  .trim()
                  .slice(0, 110);

                return (
                  <article
                    key={item.id}
                    className="group flex flex-col justify-between rounded-xl border border-zinc-200/85 dark:border-white/[0.075] bg-white dark:bg-[#0F0F15] hover:border-zinc-300 dark:hover:border-white/[0.16] hover:-translate-y-0.5 hover:shadow-[0_18px_38px_-18px_rgba(0,0,0,0.45)] transition-all duration-150 p-4 surface-specular"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2 text-[11px] text-zinc-500 dark:text-zinc-400">
                        <span className="truncate">{item.category}</span>
                        <span className="font-mono tabular-nums shrink-0 text-zinc-400 dark:text-zinc-500">
                          {item.isSplitMode ? 'System' : 'Template'} · ~{tokens} tok
                        </span>
                      </div>

                      <button
                        type="button"
                        onClick={() => setPreviewPrompt(item)}
                        className="mt-2.5 text-left block w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 rounded"
                      >
                        <h2 className="text-[14px] font-semibold tracking-[-0.015em] text-zinc-950 dark:text-zinc-50 group-hover:text-violet-700 dark:group-hover:text-white transition-colors">
                          {item.title}
                        </h2>
                        <p className="mt-1.5 text-xs text-zinc-600 dark:text-zinc-400 leading-relaxed line-clamp-2">
                          {item.description}
                        </p>
                        <p className="mt-2.5 px-2.5 py-1.5 rounded-lg bg-zinc-50 dark:bg-[#09090D] border border-zinc-200/70 dark:border-white/[0.05] font-mono text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          {snippet}
                        </p>
                      </button>

                      <div className="mt-3 text-[11px] text-zinc-400 dark:text-zinc-500 flex items-center gap-2 truncate">
                        {vars.length > 0 && (
                          <span className="font-mono text-violet-600 dark:text-violet-400">
                            {vars.length} {vars.length === 1 ? 'var' : 'vars'}
                          </span>
                        )}
                        {vars.length > 0 && item.tags.length > 0 && <span aria-hidden="true">·</span>}
                        <span className="truncate">
                          {item.tags.map((t) => `#${t}`).join('  ')}
                        </span>
                      </div>
                    </div>

                    <div className="mt-4 pt-3 border-t border-zinc-100 dark:border-white/[0.06] flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setPreviewPrompt(item)}
                        className="text-xs font-medium text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white transition-colors"
                      >
                        Preview
                      </button>

                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => onCopyPrompt(item)}
                          aria-label={`Copy ${item.title}`}
                          title="Copy prompt"
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onCloneToVault(item)}
                          aria-label={`Clone ${item.title} to Vault`}
                          title="Clone to Vault"
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenInStudio(item)}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg btn-glass text-zinc-800 dark:text-zinc-100 group-hover:bg-zinc-950 group-hover:text-white group-hover:border-zinc-950 dark:group-hover:bg-white dark:group-hover:text-zinc-950 dark:group-hover:border-white text-xs font-medium whitespace-nowrap shrink-0 transition-all duration-150"
                        >
                          <span>Open in Studio</span>
                          <ArrowUpRight className="w-3 h-3" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {visibleCount < filtered.length && (
              <div className="flex items-center justify-center gap-3 pt-2 pb-4">
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                  className="px-4 py-2 rounded-lg btn-glass text-xs font-medium text-zinc-800 dark:text-zinc-100"
                >
                  Load more ({Math.min(visibleCount, filtered.length)} of {filtered.length})
                </button>
                <button
                  type="button"
                  onClick={() => setVisibleCount(filtered.length)}
                  className="px-3 py-2 rounded-lg text-xs font-medium text-zinc-500 hover:text-zinc-950 dark:text-zinc-400 dark:hover:text-zinc-100 transition-colors"
                >
                  Show all
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Preview Modal */}
      {previewPrompt && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewPrompt.title}`}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
          onClick={() => setPreviewPrompt(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-[#101016] shadow-2xl shadow-black/60 overflow-hidden animate-modal-in surface-specular"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 border-b border-zinc-200/85 dark:border-white/[0.07] flex items-start justify-between gap-4">
              <div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400">
                  {previewPrompt.category} · {previewPrompt.isSplitMode ? 'System + User Prompt' : 'Template'}
                </div>
                <h2 className="text-base font-semibold tracking-[-0.015em] text-zinc-950 dark:text-white mt-0.5">
                  {previewPrompt.title}
                </h2>
                <p className="text-xs text-zinc-600 dark:text-zinc-400 mt-1 leading-relaxed">
                  {previewPrompt.description}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewPrompt(null)}
                aria-label="Close preview modal"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-4">
              {previewVariables.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    <Braces className="w-3.5 h-3.5 text-violet-500" />
                    <span>Detected Variables ({previewVariables.length})</span>
                  </div>
                  <div className="text-xs font-mono text-violet-700 dark:text-violet-300 flex flex-wrap gap-x-3 gap-y-1">
                    {previewVariables.map((v) => (
                      <span key={v}>{`{{${v}}}`}</span>
                    ))}
                  </div>
                </div>
              )}

              {previewPrompt.isSplitMode && previewPrompt.systemPrompt && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    System Prompt
                  </div>
                  <pre className="p-4 rounded-xl border border-zinc-200/85 dark:border-white/[0.07] bg-zinc-50 dark:bg-[#09090D] font-mono text-xs leading-relaxed whitespace-pre-wrap break-words text-zinc-800 dark:text-zinc-200">
                    {previewPrompt.systemPrompt}
                  </pre>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-violet-700 dark:text-violet-400">
                  {previewPrompt.isSplitMode ? 'User Prompt' : 'Prompt Template'}
                </div>
                <pre className="p-4 rounded-xl border border-zinc-200/85 dark:border-white/[0.07] bg-zinc-50 dark:bg-[#09090D] font-mono text-xs leading-relaxed whitespace-pre-wrap break-words text-zinc-800 dark:text-zinc-200">
                  {previewPrompt.userPrompt}
                </pre>
              </div>
            </div>

            <div className="px-6 py-3.5 border-t border-zinc-200/85 dark:border-white/[0.07] bg-zinc-50/90 dark:bg-[#0B0B10] flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onCopyPrompt(previewPrompt)}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg btn-glass text-xs font-medium text-zinc-800 dark:text-zinc-200"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </button>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onCloneToVault(previewPrompt);
                    setPreviewPrompt(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg btn-glass text-xs font-medium text-zinc-800 dark:text-zinc-200"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span>Clone to Vault</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenInStudio(previewPrompt);
                    setPreviewPrompt(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg btn-primary-platinum text-xs font-semibold"
                >
                  <span>Open in Studio</span>
                  <ArrowUpRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
