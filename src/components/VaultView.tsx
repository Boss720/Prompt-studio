import { useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  CopyPlus,
  Download,
  FileJson,
  FileText,
  Folder,
  FolderPlus,
  Plus,
  Search,
  Star,
  Trash2,
  Upload,
} from 'lucide-react';
import type { FolderItem, PromptItem } from '../types/prompt';
import { estimateTokens } from '../utils/templateEngine';
import {
  createVaultExportJson,
  createVaultExportMarkdown,
  parseImportedVaultJson,
} from '../utils/storage';

interface VaultViewProps {
  prompts: PromptItem[];
  folders: FolderItem[];
  selectedFolderId: string | null;
  onSelectFolder: (folderId: string | null) => void;
  onOpenPrompt: (prompt: PromptItem) => void;
  onCreateNewPrompt: (folderId?: string | null) => void;
  onDuplicatePrompt: (prompt: PromptItem) => void;
  onDeletePrompt: (id: string) => void;
  onToggleFavorite: (id: string) => void;
  onCreateFolder: (name: string) => void;
  onDeleteFolder: (id: string) => void;
  onImportPack: (prompts: PromptItem[], folders: FolderItem[]) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

export function VaultView({
  prompts,
  folders,
  selectedFolderId,
  onSelectFolder,
  onOpenPrompt,
  onCreateNewPrompt,
  onDuplicatePrompt,
  onDeletePrompt,
  onToggleFavorite,
  onCreateFolder,
  onDeleteFolder,
  onImportPack,
  onNotify,
}: VaultViewProps) {
  const [search, setSearch] = useState('');
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [creatingFolder, setCreatingFolder] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const folderMap = useMemo(
    () => new Map(folders.map((f) => [f.id, f.name])),
    [folders]
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return prompts.filter((p) => {
      if (selectedFolderId !== null && p.folderId !== selectedFolderId) return false;
      if (onlyFavorites && !p.isFavorite) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.description.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q)) ||
        p.userPrompt.toLowerCase().includes(q)
      );
    });
  }, [prompts, selectedFolderId, onlyFavorites, search]);

  const handleDownload = (content: string, filename: string, mime: string) => {
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleExportJson = () => {
    const scopePrompts =
      selectedFolderId !== null
        ? prompts.filter((p) => p.folderId === selectedFolderId)
        : prompts;
    const scopeFolders =
      selectedFolderId !== null
        ? folders.filter((f) => f.id === selectedFolderId)
        : folders;
    const slug = selectedFolderId
      ? (folderMap.get(selectedFolderId) ?? 'folder').toLowerCase().replace(/\s+/g, '-')
      : 'prompt-studio-vault';
    const json = createVaultExportJson(scopePrompts, scopeFolders);
    handleDownload(json, `${slug}.json`, 'application/json');
    onNotify('success', 'Exported JSON pack', `${scopePrompts.length} prompts exported.`);
  };

  const handleExportMarkdown = () => {
    const scopePrompts =
      selectedFolderId !== null
        ? prompts.filter((p) => p.folderId === selectedFolderId)
        : prompts;
    const md = createVaultExportMarkdown(scopePrompts, folders);
    const slug = selectedFolderId
      ? (folderMap.get(selectedFolderId) ?? 'folder').toLowerCase().replace(/\s+/g, '-')
      : 'prompt-studio-vault';
    handleDownload(md, `${slug}.md`, 'text/markdown');
    onNotify('success', 'Exported Markdown', `${scopePrompts.length} prompts exported.`);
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
        'Imported prompt pack',
        `Added ${importedPrompts.length} prompt${importedPrompts.length === 1 ? '' : 's'} to your vault.`
      );
    } catch (err: unknown) {
      onNotify(
        'error',
        'Import failed',
        err instanceof Error ? err.message : 'Could not parse JSON file.'
      );
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleCreateFolderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newFolderName.trim();
    if (!cleaned) return;
    onCreateFolder(cleaned);
    setNewFolderName('');
    setCreatingFolder(false);
  };

  const activeFolderLabel = selectedFolderId
    ? folderMap.get(selectedFolderId) ?? 'Folder'
    : 'All Prompts';

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 studio-canvas">
      {/* Header */}
      <div className="px-6 py-4 border-b border-zinc-200/80 dark:border-white/[0.06] bg-white/80 dark:bg-white/[0.015] backdrop-blur-md space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h1 className="text-[16px] font-semibold tracking-[-0.02em] text-zinc-950 dark:text-white">
              My Vault · {activeFolderLabel}
            </h1>
            <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
              Stored locally in your browser with automatic version history and JSON/Markdown backup.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,application/json"
              onChange={handleImportFile}
              className="hidden"
              aria-label="Import JSON prompt pack"
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg btn-glass text-xs font-medium text-zinc-800 dark:text-zinc-200 whitespace-nowrap shrink-0"
            >
              <Upload className="w-3.5 h-3.5 text-zinc-400" />
              <span>Import JSON</span>
            </button>
            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg btn-glass text-xs font-medium text-zinc-800 dark:text-zinc-200 whitespace-nowrap shrink-0"
            >
              <FileJson className="w-3.5 h-3.5 text-zinc-400" />
              <span>Export JSON</span>
            </button>
            <button
              type="button"
              onClick={handleExportMarkdown}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg btn-glass text-xs font-medium text-zinc-800 dark:text-zinc-200 whitespace-nowrap shrink-0"
            >
              <FileText className="w-3.5 h-3.5 text-zinc-400" />
              <span>Export MD</span>
            </button>
            <button
              type="button"
              onClick={() => onCreateNewPrompt(selectedFolderId)}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg btn-primary-platinum text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>New Prompt</span>
            </button>
          </div>
        </div>

        {/* Search + Folder Filter Row */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 overflow-x-auto">
            <button
              type="button"
              onClick={() => onSelectFolder(null)}
              className={`px-2.5 py-1 rounded-lg text-xs font-medium transition-all duration-150 whitespace-nowrap shrink-0 ${
                selectedFolderId === null
                  ? 'btn-primary-platinum font-semibold'
                  : 'bg-zinc-100/85 dark:bg-white/[0.035] text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-white/[0.08]'
              }`}
            >
              All ({prompts.length})
            </button>

            {folders.map((folder) => {
              const count = prompts.filter((p) => p.folderId === folder.id).length;
              const active = selectedFolderId === folder.id;
              return (
                <div key={folder.id} className="inline-flex items-center shrink-0">
                  <button
                    type="button"
                    onClick={() => onSelectFolder(folder.id)}
                    className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-medium transition-all duration-150 whitespace-nowrap ${
                      active
                        ? 'btn-primary-platinum font-semibold'
                        : 'bg-zinc-100/85 dark:bg-white/[0.035] text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-white/[0.08]'
                    }`}
                  >
                    <Folder className="w-3 h-3" />
                    <span>{folder.name}</span>
                    <span className="font-mono tabular-nums opacity-75">({count})</span>
                  </button>
                  {active && (
                    <button
                      type="button"
                      onClick={() => onDeleteFolder(folder.id)}
                      aria-label={`Delete folder ${folder.name}`}
                      title="Delete folder"
                      className="ml-1 p-1 rounded text-zinc-400 hover:text-rose-500 transition-colors"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  )}
                </div>
              );
            })}

            {creatingFolder ? (
              <form onSubmit={handleCreateFolderSubmit} className="inline-flex items-center gap-1">
                <input
                  type="text"
                  autoFocus
                  aria-label="New folder name"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="Folder name…"
                  className="w-32 px-2.5 py-1 rounded-lg border border-violet-500 bg-white dark:bg-[#14141C] text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1 rounded-lg btn-primary-platinum text-xs font-semibold"
                >
                  Add
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setCreatingFolder(false);
                    setNewFolderName('');
                  }}
                  className="px-1.5 py-1 text-xs text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                >
                  Cancel
                </button>
              </form>
            ) : (
              <button
                type="button"
                onClick={() => setCreatingFolder(true)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-dashed border-zinc-300 dark:border-white/[0.14] text-xs text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:border-zinc-400 dark:hover:border-white/[0.25] transition-colors whitespace-nowrap shrink-0"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>New Folder</span>
              </button>
            )}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setOnlyFavorites((v) => !v)}
              aria-pressed={onlyFavorites}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                onlyFavorites
                  ? 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300'
                  : 'border-zinc-200 dark:border-white/[0.08] text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${onlyFavorites ? 'fill-amber-500 text-amber-500' : ''}`} />
              <span>Starred</span>
            </button>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                aria-label="Search my vault"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Filter vault…"
                className="w-48 pl-8 pr-3 py-1.5 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-50/90 dark:bg-white/[0.03] text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-violet-500 transition-colors"
              />
            </div>
          </div>
        </div>
      </div>

      {/* Vault Prompt List */}
      <div className="flex-1 overflow-y-auto p-6">
        {filtered.length === 0 ? (
          <div className="max-w-sm mx-auto text-center py-16 space-y-2.5">
            <Download className="w-6 h-6 text-zinc-400 mx-auto" />
            <p className="text-sm font-medium text-zinc-800 dark:text-zinc-200">
              No prompts in this view
            </p>
            <p className="text-xs text-zinc-500 dark:text-zinc-400">
              Create a new prompt, clone a starter from the Library, or import a JSON prompt pack.
            </p>
            <button
              type="button"
              onClick={() => onCreateNewPrompt(selectedFolderId)}
              className="mt-2 inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg btn-primary-platinum text-xs font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create First Prompt</span>
            </button>
          </div>
        ) : (
          <div className="max-w-6xl mx-auto rounded-xl border border-zinc-200/85 dark:border-white/[0.075] bg-white dark:bg-[#0F0F15] divide-y divide-zinc-200/70 dark:divide-white/[0.06] overflow-hidden surface-specular">
            {filtered.map((item) => {
              const tokens = estimateTokens(`${item.systemPrompt}\n${item.userPrompt}`);
              const folderLabel = item.folderId ? folderMap.get(item.folderId) : null;
              return (
                <div
                  key={item.id}
                  className="group px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 hover:bg-zinc-50/90 dark:hover:bg-white/[0.025] transition-colors"
                >
                  <div className="min-w-0 flex-1 flex items-start gap-3">
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(item.id)}
                      aria-label={
                        item.isFavorite
                          ? `Unstar ${item.title}`
                          : `Star ${item.title}`
                      }
                      className="mt-0.5 p-1 rounded-md hover:bg-zinc-200/60 dark:hover:bg-white/[0.08] shrink-0 transition-colors"
                    >
                      <Star
                        className={`w-3.5 h-3.5 ${
                          item.isFavorite
                            ? 'text-amber-500 fill-amber-500'
                            : 'text-zinc-400 dark:text-zinc-600'
                        }`}
                      />
                    </button>

                    <div className="min-w-0 flex-1">
                      <button
                        type="button"
                        onClick={() => onOpenPrompt(item)}
                        className="text-left block w-full focus-visible:outline-none"
                      >
                        <div className="text-[13.5px] font-medium text-zinc-950 dark:text-zinc-50 group-hover:text-violet-700 dark:group-hover:text-white truncate transition-colors">
                          {item.title || 'Untitled Prompt'}
                        </div>
                        <div className="mt-0.5 text-xs text-zinc-500 dark:text-zinc-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          <span>{item.category}</span>
                          {folderLabel && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span>{folderLabel}</span>
                            </>
                          )}
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-violet-600 dark:text-violet-400">
                            v{item.versions[item.versions.length - 1]?.versionNumber ?? 1}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">~{tokens} tok</span>
                          {item.tags.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="truncate">
                                {item.tags.slice(0, 3).map((t) => `#${t}`).join(' ')}
                              </span>
                            </>
                          )}
                        </div>
                      </button>
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0 pl-8 sm:pl-0">
                    <button
                      type="button"
                      onClick={() => onDuplicatePrompt(item)}
                      aria-label={`Duplicate ${item.title}`}
                      title="Duplicate"
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] transition-colors"
                    >
                      <CopyPlus className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeletePrompt(item.id)}
                      aria-label={`Delete ${item.title}`}
                      title="Delete"
                      className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => onOpenPrompt(item)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg btn-glass text-zinc-800 dark:text-zinc-100 group-hover:bg-zinc-950 group-hover:text-white group-hover:border-zinc-950 dark:group-hover:bg-white dark:group-hover:text-zinc-950 dark:group-hover:border-white text-xs font-medium transition-all whitespace-nowrap shrink-0"
                    >
                      <span>Open</span>
                      <ArrowUpRight className="w-3 h-3" />
                    </button>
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
