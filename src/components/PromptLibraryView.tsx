import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpDown,
  BookOpen,
  Copy,
  CopyPlus,
  FileJson,
  LayoutGrid,
  List,
  MoreHorizontal,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  Upload,
  Wand2,
  X,
} from 'lucide-react';
import {
  PROMPT_CATEGORIES,
  type FolderItem,
  type LibrarySortBy,
  type LibraryViewMode,
  type PromptCategory,
  type PromptItem,
  type UiMode,
} from '../types/prompt';
import { fuzzyFilterPrompts } from '../utils/fuzzySearch';
import { estimateTokens, extractPromptVariables } from '../utils/templateEngine';
import {
  createVaultExportJson,
  parseImportedVaultJson,
  type UsageCountsMap,
} from '../utils/storage';

interface PromptLibraryViewProps {
  uiMode: UiMode;
  prompts: PromptItem[];
  folders: FolderItem[];
  usageCounts: UsageCountsMap;
  isLoading: boolean;
  viewMode: LibraryViewMode;
  onChangeViewMode: (mode: LibraryViewMode) => void;
  selectedFolderId: string | null;
  onlyFavorites: boolean;
  selectedTags: string[];
  onToggleOnlyFavorites: () => void;
  onToggleTag: (tag: string) => void;
  onClearFilters: () => void;
  onOpenEnhance: (prompt: PromptItem) => void;
  onCopyPrompt: (prompt: PromptItem) => void;
  onToggleFavorite: (id: string) => void;
  onDuplicatePrompt: (prompt: PromptItem) => void;
  onDeletePrompt: (id: string) => void;
  onCreateNewPrompt: (folderId?: string | null) => void;
  onBrowseTemplates: () => void;
  onImportPack: (prompts: PromptItem[], folders: FolderItem[]) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
}

export function PromptLibraryView({
  uiMode,
  prompts,
  folders,
  usageCounts,
  isLoading,
  viewMode,
  onChangeViewMode,
  selectedFolderId,
  onlyFavorites,
  selectedTags,
  onToggleOnlyFavorites,
  onToggleTag,
  onClearFilters,
  onOpenEnhance,
  onCopyPrompt,
  onToggleFavorite,
  onDuplicatePrompt,
  onDeletePrompt,
  onCreateNewPrompt,
  onBrowseTemplates,
  onImportPack,
  onNotify,
}: PromptLibraryViewProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<PromptCategory | 'All'>('All');
  const [sortBy, setSortBy] = useState<LibrarySortBy>('recent');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const isAdvanced = uiMode === 'advanced';

  useEffect(() => {
    if (!openMenuId) return;
    const handleOutside = () => setOpenMenuId(null);
    document.addEventListener('click', handleOutside);
    return () => document.removeEventListener('click', handleOutside);
  }, [openMenuId]);

  const folderMap = useMemo(
    () => new Map(folders.map((f) => [f.id, f.name])),
    [folders]
  );

  const filteredPrompts = useMemo(() => {
    const baseFiltered = prompts.filter((p) => {
      if (selectedFolderId !== null && p.folderId !== selectedFolderId) return false;
      if (onlyFavorites && !p.isFavorite) return false;
      if (categoryFilter !== 'All' && p.category !== categoryFilter) return false;
      if (selectedTags.length > 0) {
        const promptTagsLower = p.tags.map((t) => t.toLowerCase());
        const matchesAll = selectedTags.every((t) => promptTagsLower.includes(t));
        if (!matchesAll) return false;
      }
      return true;
    });

    const fuzzyMatched = search.trim()
      ? fuzzyFilterPrompts(baseFiltered, search)
      : [...baseFiltered];

    if (search.trim() && sortBy === 'recent') {
      return fuzzyMatched;
    }

    fuzzyMatched.sort((a, b) => {
      if (isAdvanced && sortBy === 'alphabetical') {
        return a.title.localeCompare(b.title);
      }
      if (isAdvanced && sortBy === 'most_used') {
        const diff = (usageCounts[b.id] ?? 0) - (usageCounts[a.id] ?? 0);
        if (diff !== 0) return diff;
      }
      return b.updatedAt.localeCompare(a.updatedAt);
    });

    return fuzzyMatched;
  }, [
    prompts,
    selectedFolderId,
    onlyFavorites,
    categoryFilter,
    selectedTags,
    search,
    sortBy,
    usageCounts,
    isAdvanced,
  ]);

  const activeScopeTitle = selectedFolderId
    ? folderMap.get(selectedFolderId) ?? 'Folder'
    : onlyFavorites
      ? 'Favorite Prompts'
      : 'My Prompts';

  const hasActiveFilters =
    Boolean(search.trim()) ||
    categoryFilter !== 'All' ||
    selectedTags.length > 0 ||
    onlyFavorites ||
    selectedFolderId !== null;

  const handleExportJson = () => {
    const scopePrompts =
      selectedFolderId !== null
        ? prompts.filter((p) => p.folderId === selectedFolderId)
        : prompts;
    const scopeFolders =
      selectedFolderId !== null
        ? folders.filter((f) => f.id === selectedFolderId)
        : folders;
    const json = createVaultExportJson(scopePrompts, scopeFolders);
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    const slug = selectedFolderId
      ? (folderMap.get(selectedFolderId) ?? 'folder').toLowerCase().replace(/\s+/g, '-')
      : 'prompt-studio-library';
    a.download = `${slug}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    onNotify('success', 'Prompts exported', `Saved ${scopePrompts.length} prompts to a JSON file.`);
  };

  const handleImportFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const { prompts: importedPrompts, folders: importedFolders } = parseImportedVaultJson(text);
      onImportPack(importedPrompts, importedFolders);
      onNotify(
        'success',
        'Prompts imported',
        `Added ${importedPrompts.length} prompt${importedPrompts.length === 1 ? '' : 's'} to your library.`
      );
    } catch (err: unknown) {
      onNotify(
        'error',
        'Could not import file',
        err instanceof Error
          ? err.message
          : 'Please choose a valid Prompt Studio JSON backup file.'
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 bg-white dark:bg-[#0D0F14]">
      {/* Calm Header & Controls */}
      <div className="px-6 sm:px-8 py-6 border-b border-zinc-100 dark:border-white/[0.07] space-y-5 shrink-0">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-baseline gap-2.5">
              <h1 className="text-xl font-semibold tracking-[-0.02em] text-zinc-950 dark:text-zinc-50">
                {activeScopeTitle}
              </h1>
              <span className="text-xs tabular-nums text-zinc-400 dark:text-zinc-500">
                {filteredPrompts.length}
                {filteredPrompts.length !== prompts.length ? ` of ${prompts.length}` : ''}
              </span>
            </div>
            <p className="text-[13px] text-zinc-500 dark:text-zinc-400">
              {selectedFolderId
                ? 'Prompts saved in this folder. Click any card to edit or polish it.'
                : onlyFavorites
                  ? 'Your starred prompts for quick access.'
                  : 'Click any prompt to fill in details, copy it, or polish it in seconds.'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {isAdvanced && (
              <>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".json,application/json"
                  onChange={handleImportFile}
                  className="hidden"
                  aria-label="Import prompt library JSON"
                />
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl btn-secondary text-xs font-medium whitespace-nowrap shrink-0"
                >
                  <Upload className="w-3.5 h-3.5 text-zinc-500" />
                  <span>Import JSON</span>
                </button>
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl btn-secondary text-xs font-medium whitespace-nowrap shrink-0"
                >
                  <FileJson className="w-3.5 h-3.5 text-zinc-500" />
                  <span>Export JSON</span>
                </button>
              </>
            )}
            <button
              type="button"
              onClick={() => onCreateNewPrompt(selectedFolderId)}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl btn-primary text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Prompt</span>
            </button>
          </div>
        </div>

        {/* Search, Category, Favorites, View Mode (and Sort in Advanced Mode) */}
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2.5 flex-1 min-w-[240px]">
            <div className="relative flex-1 min-w-[200px] max-w-sm">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Search prompts"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search your prompts…"
                className="w-full pl-9 pr-3.5 py-2 rounded-xl border border-zinc-200/90 dark:border-white/[0.1] bg-[#F7F8FA] dark:bg-[#141720] text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none focus:bg-white dark:focus:bg-[#161922] focus:border-indigo-500 transition-colors"
              />
            </div>

            <select
              aria-label="Filter by topic"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as PromptCategory | 'All')}
              className="px-3 py-2 rounded-xl border border-zinc-200/90 dark:border-white/[0.1] bg-[#F7F8FA] dark:bg-[#141720] text-xs text-zinc-700 dark:text-zinc-200 focus:outline-none focus:border-indigo-500"
            >
              <option value="All">All Topics</option>
              {PROMPT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={onToggleOnlyFavorites}
              aria-pressed={onlyFavorites}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                onlyFavorites
                  ? 'border-amber-400/50 bg-amber-50 dark:bg-amber-500/12 text-amber-800 dark:text-amber-300'
                  : 'border-zinc-200/90 dark:border-white/[0.1] bg-[#F7F8FA] dark:bg-[#141720] text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white'
              }`}
            >
              <Star
                className={`w-3.5 h-3.5 ${onlyFavorites ? 'fill-amber-500 text-amber-500' : ''}`}
              />
              <span>Favorites</span>
            </button>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {isAdvanced && (
              <div className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-zinc-200/90 dark:border-white/[0.1] bg-[#F7F8FA] dark:bg-[#141720]">
                <ArrowUpDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                <select
                  aria-label="Sort prompts"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as LibrarySortBy)}
                  className="bg-transparent text-xs text-zinc-700 dark:text-zinc-200 focus:outline-none"
                >
                  <option value="recent" className="bg-white dark:bg-[#141720]">
                    Recent
                  </option>
                  <option value="alphabetical" className="bg-white dark:bg-[#141720]">
                    Alphabetical
                  </option>
                  <option value="most_used" className="bg-white dark:bg-[#141720]">
                    Most Used
                  </option>
                </select>
              </div>
            )}

            <div
              role="group"
              aria-label="Layout view"
              className="inline-flex items-center p-0.5 rounded-xl border border-zinc-200/90 dark:border-white/[0.1] bg-[#F7F8FA] dark:bg-[#141720]"
            >
              <button
                type="button"
                onClick={() => onChangeViewMode('grid')}
                aria-label="Card view"
                aria-pressed={viewMode === 'grid'}
                title="Cards"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[10px] text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'grid'
                    ? 'bg-white dark:bg-[#242938] text-zinc-900 dark:text-white shadow-xs'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <LayoutGrid className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Cards</span>
              </button>
              <button
                type="button"
                onClick={() => onChangeViewMode('list')}
                aria-label="List view"
                aria-pressed={viewMode === 'list'}
                title="List"
                className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-[10px] text-xs font-medium transition-colors whitespace-nowrap ${
                  viewMode === 'list'
                    ? 'bg-white dark:bg-[#242938] text-zinc-900 dark:text-white shadow-xs'
                    : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <List className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">List</span>
              </button>
            </div>
          </div>
        </div>

        {/* Active Tag Filter Strip */}
        {selectedTags.length > 0 && (
          <div className="max-w-7xl mx-auto flex flex-wrap items-center gap-2 text-xs">
            <span className="text-zinc-500 dark:text-zinc-400">Filtered by:</span>
            {selectedTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => onToggleTag(tag)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 font-medium hover:bg-indigo-500/18 transition-colors"
              >
                <span>#{tag}</span>
                <X className="w-3 h-3" />
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                setSearch('');
                setCategoryFilter('All');
                onClearFilters();
              }}
              className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 underline ml-1"
            >
              Clear filters
            </button>
          </div>
        )}
      </div>

      {/* Main Content Area */}
      <div className="flex-1 overflow-y-auto px-6 sm:px-8 py-7 bg-[#FAFBFD] dark:bg-[#0D0F14]">
        {isLoading ? (
          viewMode === 'grid' ? (
            <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="surface-card rounded-2xl p-6 space-y-3.5">
                  <div className="h-4 w-2/3 rounded skeleton-shimmer" />
                  <div className="h-12 w-full rounded-lg skeleton-shimmer" />
                  <div className="h-3 w-1/3 rounded skeleton-shimmer" />
                </div>
              ))}
            </div>
          ) : (
            <div className="max-w-6xl mx-auto surface-card rounded-2xl divide-y divide-zinc-100 dark:divide-white/[0.06]">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div key={idx} className="px-5 py-4 flex items-center justify-between gap-4">
                  <div className="h-4 w-1/3 rounded skeleton-shimmer" />
                  <div className="h-3 w-1/5 rounded skeleton-shimmer" />
                </div>
              ))}
            </div>
          )
        ) : filteredPrompts.length === 0 ? (
          /* Warm, Friendly Empty State */
          <div className="max-w-md mx-auto text-center py-20 space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center mx-auto">
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="space-y-1.5">
              <h2 className="text-base font-semibold text-zinc-900 dark:text-zinc-100">
                {hasActiveFilters
                  ? 'No prompts found here'
                  : selectedFolderId
                    ? 'This folder is empty'
                    : 'Start your prompt collection'}
              </h2>
              <p className="text-[13px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
                {hasActiveFilters
                  ? 'Try clearing your search or choosing a different topic to see your saved prompts.'
                  : 'Write your first prompt from scratch or pick a ready-made template to customize.'}
              </p>
            </div>
            <div className="pt-2 flex flex-wrap items-center justify-center gap-2.5">
              {hasActiveFilters ? (
                <button
                  type="button"
                  onClick={() => {
                    setSearch('');
                    setCategoryFilter('All');
                    onClearFilters();
                  }}
                  className="px-4 py-2 rounded-xl btn-secondary text-xs font-medium"
                >
                  Show All Prompts
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onBrowseTemplates}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl btn-secondary text-xs font-medium"
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>Browse Templates</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => onCreateNewPrompt(selectedFolderId)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl btn-accent text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{hasActiveFilters ? 'New Prompt' : 'Create First Prompt'}</span>
              </button>
            </div>
          </div>
        ) : viewMode === 'grid' ? (
          /* Scannable Card Grid */
          <div className="max-w-7xl mx-auto grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-5">
            {filteredPrompts.map((item) => {
              const tokens = estimateTokens(`${item.systemPrompt}\n${item.userPrompt}`);
              const vars = extractPromptVariables(
                item.systemPrompt,
                item.userPrompt,
                item.isSplitMode
              );
              const folderLabel = item.folderId ? folderMap.get(item.folderId) : null;
              const latestVersion = item.versions[item.versions.length - 1]?.versionNumber ?? 1;
              const uses = usageCounts[item.id] ?? 0;
              const previewText = (
                item.description ||
                (item.isSplitMode && item.systemPrompt.trim()
                  ? item.systemPrompt
                  : item.userPrompt)
              )
                .replace(/\s+/g, ' ')
                .trim();
              const visibleTags = isAdvanced ? item.tags.slice(0, 4) : item.tags.slice(0, 2);
              const menuOpen = openMenuId === item.id;

              return (
                <article
                  key={item.id}
                  className="group relative flex flex-col justify-between rounded-2xl surface-card hover:border-zinc-300/90 dark:hover:border-white/[0.16] hover:shadow-[0_4px_16px_rgba(15,23,42,0.05)] dark:hover:shadow-none transition-all duration-150 p-6"
                >
                  <div>
                    {/* Title & Star */}
                    <div className="flex items-start justify-between gap-2.5">
                      <button
                        type="button"
                        onClick={() => onOpenEnhance(item)}
                        className="text-left flex-1 min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-md"
                      >
                        <h2 className="text-[15px] font-semibold tracking-[-0.015em] text-zinc-900 dark:text-zinc-50 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 transition-colors line-clamp-1">
                          {item.title || 'Untitled Prompt'}
                        </h2>
                      </button>
                      <button
                        type="button"
                        onClick={() => onToggleFavorite(item.id)}
                        aria-label={
                          item.isFavorite
                            ? `Remove ${item.title} from favorites`
                            : `Add ${item.title} to favorites`
                        }
                        className={`p-1 -mr-1 rounded-lg transition-all shrink-0 ${
                          item.isFavorite
                            ? 'text-amber-500 opacity-100'
                            : 'text-zinc-400 hover:text-amber-500 sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100'
                        }`}
                      >
                        <Star className={`w-4 h-4 ${item.isFavorite ? 'fill-amber-500' : ''}`} />
                      </button>
                    </div>

                    {/* Advanced Metadata Line (Hidden in Simple Mode for calm scannability) */}
                    {isAdvanced && (
                      <div className="mt-1.5 text-xs text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                        <span className="truncate">{item.category}</span>
                        {folderLabel && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate">{folderLabel}</span>
                          </>
                        )}
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">v{latestVersion}</span>
                        <span aria-hidden="true">·</span>
                        <span className="font-mono tabular-nums">~{tokens} tok</span>
                      </div>
                    )}

                    {/* Clean 2-Line Preview */}
                    <button
                      type="button"
                      onClick={() => onOpenEnhance(item)}
                      className="mt-2.5 text-left block w-full focus-visible:outline-none"
                    >
                      <p className="text-[13.5px] text-zinc-600 dark:text-zinc-400 leading-relaxed line-clamp-2">
                        {previewText || 'Empty prompt — click to start writing.'}
                      </p>
                    </button>

                    {/* 1–2 Subtle Unboxed Tags */}
                    {(visibleTags.length > 0 || (isAdvanced && vars.length > 0)) && (
                      <div className="mt-4 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-zinc-400 dark:text-zinc-500">
                        {isAdvanced && vars.length > 0 && (
                          <span className="font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                            {vars.length} {vars.length === 1 ? 'field' : 'fields'}
                          </span>
                        )}
                        {visibleTags.map((tag) => (
                          <button
                            key={tag}
                            type="button"
                            onClick={() => onToggleTag(tag.toLowerCase())}
                            className="hover:text-indigo-600 dark:hover:text-indigo-400 transition-colors"
                          >
                            #{tag}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* Card Footer */}
                  <div className="mt-5 pt-3.5 border-t border-zinc-100 dark:border-white/[0.06] flex items-center justify-between gap-2">
                    <span className="text-xs text-zinc-400 dark:text-zinc-500 tabular-nums truncate">
                      {isAdvanced ? (
                        <>
                          {formatShortDate(item.updatedAt)}
                          {uses > 0 ? ` · ${uses} ${uses === 1 ? 'use' : 'uses'}` : ''}
                        </>
                      ) : (
                        folderLabel || item.category
                      )}
                    </span>

                    {isAdvanced ? (
                      <div className="flex items-center gap-1 sm:opacity-80 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100 transition-opacity">
                        <button
                          type="button"
                          onClick={() => onCopyPrompt(item)}
                          aria-label={`Copy ${item.title}`}
                          title="Copy"
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.08] transition-colors"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDuplicatePrompt(item)}
                          aria-label={`Duplicate ${item.title}`}
                          title="Duplicate"
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.08] transition-colors"
                        >
                          <CopyPlus className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onDeletePrompt(item.id)}
                          aria-label={`Delete ${item.title}`}
                          title="Delete"
                          className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-zinc-100 dark:hover:bg-white/[0.08] transition-colors"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenEnhance(item)}
                          className="ml-1 inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-indigo-500/10 hover:bg-indigo-600 text-indigo-700 dark:text-indigo-300 hover:text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                        >
                          <Wand2 className="w-3 h-3" />
                          <span>Improve</span>
                        </button>
                      </div>
                    ) : (
                      /* Simple Mode: Calm Primary Action + Clean "..." Menu */
                      <div className="flex items-center gap-1.5 relative">
                        <button
                          type="button"
                          onClick={() => onCopyPrompt(item)}
                          aria-label={`Copy ${item.title}`}
                          title="Copy prompt"
                          className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.08] sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100 transition-all"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setOpenMenuId(menuOpen ? null : item.id);
                          }}
                          aria-label={`More actions for ${item.title}`}
                          aria-expanded={menuOpen}
                          className={`p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-white hover:bg-zinc-100 dark:hover:bg-white/[0.08] transition-all ${
                            menuOpen
                              ? 'opacity-100 bg-zinc-100 dark:bg-white/[0.08] text-zinc-900 dark:text-white'
                              : 'sm:opacity-0 sm:group-hover:opacity-100 sm:focus:opacity-100'
                          }`}
                        >
                          <MoreHorizontal className="w-4 h-4" />
                        </button>

                        {menuOpen && (
                          <div
                            role="menu"
                            onClick={(e) => e.stopPropagation()}
                            className="absolute right-0 bottom-full mb-1.5 z-30 w-40 rounded-xl border border-zinc-200 dark:border-white/[0.12] bg-white dark:bg-[#191D28] shadow-xl py-1 animate-modal-in"
                          >
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                onCopyPrompt(item);
                                setOpenMenuId(null);
                              }}
                              className="w-full px-3 py-2 text-left text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center gap-2"
                            >
                              <Copy className="w-3.5 h-3.5 text-zinc-400" />
                              <span>Copy</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                onDuplicatePrompt(item);
                                setOpenMenuId(null);
                              }}
                              className="w-full px-3 py-2 text-left text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center gap-2"
                            >
                              <CopyPlus className="w-3.5 h-3.5 text-zinc-400" />
                              <span>Make a Copy</span>
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                onDeletePrompt(item.id);
                                setOpenMenuId(null);
                              }}
                              className="w-full px-3 py-2 text-left text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 flex items-center gap-2"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              <span>Delete</span>
                            </button>
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={() => onOpenEnhance(item)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-500/10 hover:bg-indigo-600 text-indigo-700 dark:text-indigo-300 hover:text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                        >
                          <Wand2 className="w-3 h-3" />
                          <span>Open</span>
                        </button>
                      </div>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          /* Clean List View */
          <div className="max-w-6xl mx-auto surface-card rounded-2xl divide-y divide-zinc-100 dark:divide-white/[0.06]">
            {filteredPrompts.map((item) => {
              const tokens = estimateTokens(`${item.systemPrompt}\n${item.userPrompt}`);
              const folderLabel = item.folderId ? folderMap.get(item.folderId) : null;
              const latestVersion = item.versions[item.versions.length - 1]?.versionNumber ?? 1;
              const uses = usageCounts[item.id] ?? 0;
              const menuOpen = openMenuId === item.id;

              return (
                <div
                  key={item.id}
                  className="group relative px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-[#F7F8FA] dark:hover:bg-white/[0.03] transition-colors first:rounded-t-2xl last:rounded-b-2xl"
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(item.id)}
                      aria-label={
                        item.isFavorite ? `Unfavorite ${item.title}` : `Favorite ${item.title}`
                      }
                      className="p-1 rounded-lg hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] shrink-0 transition-colors"
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${
                          item.isFavorite
                            ? 'text-amber-500 fill-amber-500'
                            : 'text-zinc-300 dark:text-zinc-600'
                        }`}
                      />
                    </button>

                    <button
                      type="button"
                      onClick={() => onOpenEnhance(item)}
                      className="min-w-0 flex-1 text-left focus-visible:outline-none"
                    >
                      <div className="flex items-baseline gap-2 min-w-0">
                        <span className="text-[14px] font-medium text-zinc-900 dark:text-zinc-50 group-hover:text-indigo-600 dark:group-hover:text-indigo-400 truncate transition-colors">
                          {item.title || 'Untitled Prompt'}
                        </span>
                        {isAdvanced && (
                          <span className="text-[11px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500 shrink-0">
                            v{latestVersion}
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-x-1.5 mt-0.5">
                        <span>{item.category}</span>
                        {folderLabel && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span>{folderLabel}</span>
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
                  </div>

                  <div className="flex items-center justify-between sm:justify-end gap-4 pl-8 sm:pl-0 shrink-0">
                    {isAdvanced && (
                      <div className="text-[11px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500 flex items-center gap-2.5">
                        <span>~{tokens} tok</span>
                        <span>{uses} uses</span>
                        <span className="hidden md:inline">{formatShortDate(item.updatedAt)}</span>
                      </div>
                    )}

                    <div className="flex items-center gap-1.5 relative">
                      <button
                        type="button"
                        onClick={() => onCopyPrompt(item)}
                        aria-label={`Copy ${item.title}`}
                        title="Copy"
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] transition-colors"
                      >
                        <Copy className="w-3.5 h-3.5" />
                      </button>

                      {isAdvanced ? (
                        <>
                          <button
                            type="button"
                            onClick={() => onDuplicatePrompt(item)}
                            aria-label={`Duplicate ${item.title}`}
                            title="Duplicate"
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] transition-colors"
                          >
                            <CopyPlus className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeletePrompt(item.id)}
                            aria-label={`Delete ${item.title}`}
                            title="Delete"
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] transition-colors"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setOpenMenuId(menuOpen ? null : item.id);
                            }}
                            aria-label={`More actions for ${item.title}`}
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-950 dark:hover:text-white hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] transition-colors"
                          >
                            <MoreHorizontal className="w-4 h-4" />
                          </button>
                          {menuOpen && (
                            <div
                              role="menu"
                              onClick={(e) => e.stopPropagation()}
                              className="absolute right-0 top-full mt-1 z-30 w-40 rounded-xl border border-zinc-200 dark:border-white/[0.12] bg-white dark:bg-[#191D28] shadow-xl py-1 animate-modal-in"
                            >
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  onDuplicatePrompt(item);
                                  setOpenMenuId(null);
                                }}
                                className="w-full px-3 py-2 text-left text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] flex items-center gap-2"
                              >
                                <CopyPlus className="w-3.5 h-3.5 text-zinc-400" />
                                <span>Make a Copy</span>
                              </button>
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  onDeletePrompt(item.id);
                                  setOpenMenuId(null);
                                }}
                                className="w-full px-3 py-2 text-left text-xs text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-500/10 flex items-center gap-2"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                <span>Delete</span>
                              </button>
                            </div>
                          )}
                        </>
                      )}

                      <button
                        type="button"
                        onClick={() => onOpenEnhance(item)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-indigo-500/10 hover:bg-indigo-600 text-indigo-700 dark:text-indigo-300 hover:text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
                      >
                        <Wand2 className="w-3 h-3" />
                        <span>{isAdvanced ? 'Improve' : 'Open'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
