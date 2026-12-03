import { useMemo, useState } from 'react';
import {
  BookmarkPlus,
  BookOpen,
  Braces,
  Copy,
  LayoutGrid,
  List,
  Search,
  Wand2,
  X,
} from 'lucide-react';
import {
  PROMPT_CATEGORIES,
  type LibraryViewMode,
  type PromptCategory,
  type PromptItem,
  type UiMode,
} from '../types/prompt';
import { fuzzyFilterPrompts } from '../utils/fuzzySearch';
import {
  estimateTokens,
  extractPromptVariables,
  formatVariableLabel,
} from '../utils/templateEngine';

interface TemplateCatalogViewProps {
  uiMode: UiMode;
  templates: PromptItem[];
  viewMode: LibraryViewMode;
  onChangeViewMode: (mode: LibraryViewMode) => void;
  onOpenAndEnhance: (template: PromptItem) => void;
  onCloneToLibrary: (template: PromptItem) => void;
  onCopyTemplate: (template: PromptItem) => void;
}

const PAGE_SIZE = 36;

export function TemplateCatalogView({
  uiMode,
  templates,
  viewMode,
  onChangeViewMode,
  onOpenAndEnhance,
  onCloneToLibrary,
  onCopyTemplate,
}: TemplateCatalogViewProps) {
  const [search, setSearch] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<PromptCategory | 'All'>('All');
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);
  const [previewItem, setPreviewItem] = useState<PromptItem | null>(null);

  const isAdvanced = uiMode === 'advanced';

  const filtered = useMemo(() => {
    const byCat =
      selectedCategory === 'All'
        ? templates
        : templates.filter((t) => t.category === selectedCategory);
    return search.trim() ? fuzzyFilterPrompts(byCat, search) : byCat;
  }, [templates, selectedCategory, search]);

  const previewVars = useMemo(() => {
    if (!previewItem) return [];
    return extractPromptVariables(
      previewItem.systemPrompt,
      previewItem.userPrompt,
      previewItem.isSplitMode
    );
  }, [previewItem]);

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 bg-white dark:bg-[#0D0F14]">
      {/* Header */}
      <div className="px-6 sm:px-8 py-6 border-b border-zinc-100 dark:border-white/[0.07] shrink-0">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-baseline gap-2.5">
              <h1 className="text-xl font-semibold tracking-[-0.02em] text-zinc-950 dark:text-zinc-50">
                Templates
              </h1>
              <span className="text-xs tabular-nums text-zinc-400 dark:text-zinc-500">
                {filtered.length} ready to use
              </span>
            </div>
            <p className="text-[13px] text-zinc-500 dark:text-zinc-400">
              Pick a proven starter prompt, fill in your details, and make it your own.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Search templates"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setVisibleCount(PAGE_SIZE);
                }}
                placeholder="Search templates…"
                className="w-56 pl-9 pr-3.5 py-2 rounded-xl border border-zinc-200/90 dark:border-white/[0.1] bg-[#F7F8FA] dark:bg-[#141720] text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:bg-white dark:focus:bg-[#161922] focus:border-indigo-500 transition-colors"
              />
            </div>

            <select
              aria-label="Filter templates by topic"
              value={selectedCategory}
              onChange={(e) => {
                setSelectedCategory(e.target.value as PromptCategory | 'All');
                setVisibleCount(PAGE_SIZE);
              }}
              className="px-3 py-2 rounded-xl border border-zinc-200/90 dark:border-white/[0.1] bg-[#F7F8FA] dark:bg-[#141720] text-xs text-zinc-700 dark:text-zinc-200 focus:outline-none focus:border-indigo-500"
            >
              <option value="All">All Topics</option>
              {PROMPT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <div
              role="group"
              aria-label="Template view layout"
              className="inline-flex items-center p-0.5 rounded-xl border border-zinc-200/90 dark:border-white/[0.1] bg-[#F7F8FA] dark:bg-[#141720]"
            >
              <button
                type="button"
                onClick={() => onChangeViewMode('grid')}
                aria-label="Card view"
                className={`p-1.5 rounded-[10px] transition-colors ${
                  viewMode === 'grid'
                    ? 'bg-white dark:bg-[#242938] text-zinc-950 dark:text-white shadow-xs'
                    : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => onChangeViewMode('list')}
                aria-label="List view"
                className={`p-1.5 rounded-[10px] transition-colors ${
                  viewMode === 'list'
                    ? 'bg-white dark:bg-[#242938] text-zinc-950 dark:text-white shadow-xs'
                    : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 overflow-y-auto px-6 sm:px-8 py-7 bg-[#FAFBFD] dark:bg-[#0D0F14]">
        {filtered.length === 0 ? (
          <div className="max-w-md mx-auto text-center py-20 space-y-3.5">
            <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
              <BookOpen className="w-5 h-5" />
            </div>
            <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
              No templates match that search
            </h2>
            <p className="text-[13px] text-zinc-500 dark:text-zinc-400">
              Try a simpler keyword or browse across all topics.
            </p>
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setSelectedCategory('All');
              }}
              className="mt-1 px-4 py-2 rounded-xl btn-secondary text-xs font-medium"
            >
              Show All Templates
            </button>
          </div>
        ) : (
          <div className="max-w-7xl mx-auto space-y-7">
            {viewMode === 'grid' ? (
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
                {filtered.slice(0, visibleCount).map((item) => {
                  const vars = extractPromptVariables(
                    item.systemPrompt,
                    item.userPrompt,
                    item.isSplitMode
                  );
                  const tokens = estimateTokens(`${item.systemPrompt}\n${item.userPrompt}`);
                  const visibleTags = isAdvanced ? item.tags.slice(0, 3) : item.tags.slice(0, 2);

                  return (
                    <article
                      key={item.id}
                      className="group flex flex-col justify-between rounded-2xl surface-card hover:border-zinc-300/90 dark:hover:border-white/[0.16] hover:shadow-[0_4px_16px_rgba(15,23,42,0.05)] dark:hover:shadow-none transition-all duration-150 p-6"
                    >
                      <div>
                        <button
                          type="button"
                          onClick={() => setPreviewItem(item)}
                          className="text-left block w-full focus-visible:outline-none"
                        >
                          <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-zinc-900 dark:text-zinc-50 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors line-clamp-1">
                            {item.title}
                          </h2>
                          <div className="mt-1 text-xs text-zinc-400 dark:text-zinc-500 flex items-center gap-1.5">
                            <span className="truncate">{item.category}</span>
                            {isAdvanced && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-mono tabular-nums shrink-0">
                                  ~{tokens} tok
                                </span>
                              </>
                            )}
                          </div>
                          <p className="mt-3 text-[13.5px] text-zinc-600 dark:text-zinc-400 leading-relaxed line-clamp-2">
                            {item.description}
                          </p>
                        </button>

                        {(visibleTags.length > 0 || (isAdvanced && vars.length > 0)) && (
                          <div className="mt-3.5 text-xs text-zinc-400 dark:text-zinc-500 flex items-center gap-2 truncate">
                            {isAdvanced && vars.length > 0 && (
                              <span className="font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                                {vars.length} {vars.length === 1 ? 'field' : 'fields'}
                              </span>
                            )}
                            {isAdvanced && vars.length > 0 && visibleTags.length > 0 && (
                              <span aria-hidden="true">·</span>
                            )}
                            <span className="truncate">
                              {visibleTags.map((t) => `#${t}`).join('  ')}
                            </span>
                          </div>
                        )}
                      </div>

                      <div className="mt-5 pt-3.5 border-t border-zinc-100 dark:border-white/[0.06] flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setPreviewItem(item)}
                          className="text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-white transition-colors"
                        >
                          Preview
                        </button>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => onCopyTemplate(item)}
                            aria-label={`Copy ${item.title}`}
                            title="Copy"
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.08] sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100 transition-all"
                          >
                            <Copy className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onCloneToLibrary(item)}
                            aria-label={`Save ${item.title} to My Prompts`}
                            title="Save to My Prompts"
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.08] sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100 transition-all"
                          >
                            <BookmarkPlus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onOpenAndEnhance(item)}
                            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-500/10 hover:bg-indigo-600 text-indigo-700 dark:text-indigo-300 hover:text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                          >
                            <Wand2 className="w-3 h-3" />
                            <span>Use Template</span>
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            ) : (
              <div className="surface-card rounded-2xl divide-y divide-zinc-100 dark:divide-white/[0.06] overflow-hidden">
                {filtered.slice(0, visibleCount).map((item) => {
                  const tokens = estimateTokens(`${item.systemPrompt}\n${item.userPrompt}`);
                  return (
                    <div
                      key={item.id}
                      className="group px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 hover:bg-[#F7F8FA] dark:hover:bg-white/[0.03] transition-colors"
                    >
                      <button
                        type="button"
                        onClick={() => setPreviewItem(item)}
                        className="min-w-0 flex-1 text-left focus-visible:outline-none"
                      >
                        <div className="text-[14px] font-medium text-zinc-900 dark:text-zinc-50 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 truncate">
                          {item.title}
                        </div>
                        <div className="text-xs text-zinc-500 dark:text-zinc-400 flex items-center gap-1.5 mt-0.5 truncate">
                          <span>{item.category}</span>
                          {isAdvanced && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono tabular-nums">~{tokens} tok</span>
                            </>
                          )}
                          {item.tags.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">
                                {item.tags
                                  .slice(0, isAdvanced ? 3 : 2)
                                  .map((t) => `#${t}`)
                                  .join(' ')}
                              </span>
                            </>
                          )}
                        </div>
                      </button>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => onCopyTemplate(item)}
                          aria-label={`Copy ${item.title}`}
                          title="Copy"
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/[0.08]"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onCloneToLibrary(item)}
                          aria-label={`Save ${item.title} to My Prompts`}
                          title="Save to My Prompts"
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/[0.08]"
                        >
                          <BookmarkPlus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenAndEnhance(item)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-500/10 hover:bg-indigo-600 text-indigo-700 dark:text-indigo-300 hover:text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                        >
                          <Wand2 className="w-3 h-3" />
                          <span>Use</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {visibleCount < filtered.length && (
              <div className="flex items-center justify-center gap-3 pt-2 pb-4">
                <button
                  type="button"
                  onClick={() => setVisibleCount((c) => c + PAGE_SIZE)}
                  className="px-4 py-2 rounded-xl btn-secondary text-xs font-medium"
                >
                  Load more ({Math.min(visibleCount, filtered.length)} of {filtered.length})
                </button>
                <button
                  type="button"
                  onClick={() => setVisibleCount(filtered.length)}
                  className="px-3 py-2 text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-white"
                >
                  Show all
                </button>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Preview Modal */}
      {previewItem && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Preview ${previewItem.title}`}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs"
          onClick={() => setPreviewItem(null)}
        >
          <div
            className="w-full max-w-2xl max-h-[85vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-white/[0.12] bg-white dark:bg-[#141720] shadow-2xl overflow-hidden animate-modal-in"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-5 border-b border-zinc-100 dark:border-white/[0.08] flex items-start justify-between gap-4">
              <div>
                <div className="text-xs text-zinc-400 dark:text-zinc-500">
                  {previewItem.category}
                </div>
                <h2 className="text-lg font-semibold text-zinc-950 dark:text-white mt-0.5">
                  {previewItem.title}
                </h2>
                <p className="text-[13px] text-zinc-600 dark:text-zinc-400 mt-1">
                  {previewItem.description}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewItem(null)}
                aria-label="Close preview"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.07]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-5">
              {previewVars.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-700 dark:text-zinc-300">
                    <Braces className="w-3.5 h-3.5 text-indigo-500" />
                    <span>
                      {isAdvanced
                        ? `Detected Variables (${previewVars.length})`
                        : `Fill-in-the-blanks (${previewVars.length})`}
                    </span>
                  </div>
                  <div className="text-xs text-indigo-600 dark:text-indigo-400 flex flex-wrap gap-x-3 gap-y-1">
                    {previewVars.map((v) => (
                      <span key={v} className={isAdvanced ? 'font-mono' : 'font-medium'}>
                        {isAdvanced ? `{{${v}}}` : formatVariableLabel(v)}
                      </span>
                    ))}
                  </div>
                </div>
              )}

              {previewItem.isSplitMode && previewItem.systemPrompt && (
                <div className="space-y-1.5">
                  <div className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    AI Instructions
                  </div>
                  <pre
                    className={`p-4 rounded-xl border border-zinc-200/80 dark:border-white/[0.08] bg-[#F7F8FA] dark:bg-[#0D0F14] whitespace-pre-wrap break-words text-zinc-800 dark:text-zinc-200 ${
                      isAdvanced
                        ? 'font-mono text-xs leading-relaxed'
                        : 'font-sans text-[13.5px] leading-relaxed'
                    }`}
                  >
                    {previewItem.systemPrompt}
                  </pre>
                </div>
              )}

              <div className="space-y-1.5">
                <div className="text-xs font-semibold text-indigo-700 dark:text-indigo-400">
                  {previewItem.isSplitMode ? 'Prompt Text' : 'Prompt'}
                </div>
                <pre
                  className={`p-4 rounded-xl border border-zinc-200/80 dark:border-white/[0.08] bg-[#F7F8FA] dark:bg-[#0D0F14] whitespace-pre-wrap break-words text-zinc-800 dark:text-zinc-200 ${
                    isAdvanced
                      ? 'font-mono text-xs leading-relaxed'
                      : 'font-sans text-[13.5px] leading-relaxed'
                  }`}
                >
                  {previewItem.userPrompt}
                </pre>
              </div>
            </div>

            <div className="px-6 py-4 border-t border-zinc-100 dark:border-white/[0.08] bg-[#F7F8FA] dark:bg-[#11131B] flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={() => onCopyTemplate(previewItem)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl btn-secondary text-xs font-medium"
              >
                <Copy className="w-3.5 h-3.5" />
                <span>Copy</span>
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    onCloneToLibrary(previewItem);
                    setPreviewItem(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl btn-secondary text-xs font-medium"
                >
                  <BookmarkPlus className="w-3.5 h-3.5" />
                  <span>Save to My Prompts</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onOpenAndEnhance(previewItem);
                    setPreviewItem(null);
                  }}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl btn-accent text-xs font-semibold"
                >
                  <Wand2 className="w-3.5 h-3.5" />
                  <span>Use Template</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
