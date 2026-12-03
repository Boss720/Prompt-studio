import { useState } from 'react';
import {
  BookOpen,
  Folder,
  FolderPlus,
  Hash,
  LayoutGrid,
  Loader2,
  LogOut,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  SlidersHorizontal,
  Star,
  Sun,
  Trash2,
  Wand2,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import type {
  ActiveView,
  FolderItem,
  KadoConfig,
  PromptItem,
  UiMode,
} from '../types/prompt';
import { resolveKadoModel } from '../services/kadoService';

interface SidebarProps {
  uiMode: UiMode;
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  prompts: PromptItem[];
  folders: FolderItem[];
  templateCount: number;
  selectedFolderId: string | null;
  onlyFavorites: boolean;
  selectedTags: string[];
  onSelectAllPrompts: () => void;
  onSelectFavorites: () => void;
  onSelectFolder: (folderId: string) => void;
  onCreateFolder: (name: string) => void;
  onDeleteFolder: (id: string) => void;
  onToggleTag: (tag: string) => void;
  onClearTags: () => void;
  onCreateNewPrompt: () => void;
  onOpenSettings: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  kadoConfig: KadoConfig;
  hasServerKadoKey: boolean;
  authUser: User | null;
  authReady: boolean;
  authBusy: boolean;
  cloudSyncing: boolean;
  onSignInWithGoogle: () => void;
  onSignOut: () => void;
}

export function Sidebar({
  uiMode,
  activeView,
  onSelectView,
  collapsed,
  onToggleCollapsed,
  prompts,
  folders,
  templateCount,
  selectedFolderId,
  onlyFavorites,
  selectedTags,
  onSelectAllPrompts,
  onSelectFavorites,
  onSelectFolder,
  onCreateFolder,
  onDeleteFolder,
  onToggleTag,
  onClearTags,
  onCreateNewPrompt,
  onOpenSettings,
  theme,
  onToggleTheme,
  kadoConfig,
  hasServerKadoKey,
  authUser,
  authReady,
  authBusy,
  cloudSyncing,
  onSignInWithGoogle,
  onSignOut,
}: SidebarProps) {
  const [creatingFolder, setCreatingFolder] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const isAdvanced = uiMode === 'advanced';
  const favoritesCount = prompts.filter((p) => p.isFavorite).length;
  const activeModel = resolveKadoModel(kadoConfig);

  const tagCounts = new Map<string, number>();
  for (const prompt of prompts) {
    for (const tag of prompt.tags) {
      const normalized = tag.trim().toLowerCase();
      if (normalized) {
        tagCounts.set(normalized, (tagCounts.get(normalized) ?? 0) + 1);
      }
    }
  }
  const sortedTags = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 18);

  const handleFolderSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = newFolderName.trim();
    if (!cleaned) return;
    onCreateFolder(cleaned);
    setNewFolderName('');
    setCreatingFolder(false);
  };

  const primaryNav: Array<{
    id: ActiveView;
    label: string;
    icon: typeof LayoutGrid;
    count?: number;
  }> = [
    { id: 'library', label: 'My Prompts', icon: LayoutGrid, count: prompts.length },
    { id: 'enhance', label: 'Improve Prompt', icon: Wand2 },
    { id: 'templates', label: 'Templates', icon: BookOpen, count: templateCount },
  ];

  const isAllFilterActive =
    activeView === 'library' &&
    !onlyFavorites &&
    selectedFolderId === null &&
    selectedTags.length === 0;
  const isFavoritesFilterActive =
    activeView === 'library' && onlyFavorites && selectedFolderId === null;

  return (
    <aside
      aria-label="Sidebar navigation"
      className={`flex flex-col shrink-0 h-full bg-[#F7F8FA] dark:bg-[#11131B] border-r border-zinc-200/80 dark:border-white/[0.07] transition-[width] duration-150 ${
        collapsed ? 'w-[64px]' : 'w-[252px]'
      }`}
    >
      {/* Brand Row */}
      <div className="h-16 px-4 flex items-center justify-between shrink-0">
        {!collapsed && (
          <button
            type="button"
            onClick={() => onSelectAllPrompts()}
            className="flex items-center gap-2.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 rounded-lg"
          >
            <span className="w-7 h-7 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0 shadow-xs">
              <svg viewBox="0 0 16 16" fill="none" aria-hidden="true" className="w-3.5 h-3.5">
                <path
                  d="M3.5 4.25L7.25 8L3.5 11.75"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M8.5 11.75H12.5"
                  stroke="currentColor"
                  strokeWidth="1.8"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <span className="text-[15px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-zinc-50 whitespace-nowrap">
              Prompt Studio
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className={`p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-white/[0.07] transition-colors ${
            collapsed ? 'mx-auto' : ''
          }`}
        >
          {collapsed ? (
            <PanelLeftOpen className="w-4 h-4" />
          ) : (
            <PanelLeftClose className="w-4 h-4" />
          )}
        </button>
      </div>

      {/* Primary Action */}
      <div className="px-3.5 pb-3 shrink-0">
        <button
          type="button"
          onClick={onCreateNewPrompt}
          aria-label="New Prompt"
          title={collapsed ? 'New Prompt' : undefined}
          className={`w-full flex items-center justify-center gap-2 rounded-xl btn-primary text-xs font-semibold py-2.5 ${
            collapsed ? 'px-0' : 'px-3.5'
          }`}
        >
          <Plus className="w-3.5 h-3.5 shrink-0" />
          {!collapsed && <span className="whitespace-nowrap">New Prompt</span>}
        </button>
      </div>

      {/* Primary Workspace Views */}
      <nav aria-label="Main navigation" className="px-3 space-y-1 shrink-0">
        {primaryNav.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              aria-current={active ? 'page' : undefined}
              title={collapsed ? item.label : undefined}
              className={`w-full flex items-center rounded-xl text-[13px] font-medium transition-colors py-2.5 ${
                collapsed ? 'justify-center px-0' : 'justify-between px-3'
              } ${
                active
                  ? 'bg-white dark:bg-white/[0.09] text-zinc-950 dark:text-white shadow-[0_1px_2px_rgba(15,23,42,0.05)] dark:shadow-none'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/50 dark:hover:bg-white/[0.05] hover:text-zinc-950 dark:hover:text-zinc-100'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 ${
                    active ? 'text-indigo-600 dark:text-indigo-400' : 'text-zinc-400 dark:text-zinc-500'
                  }`}
                />
                {!collapsed && <span className="truncate whitespace-nowrap">{item.label}</span>}
              </span>
              {!collapsed && item.count !== undefined && (
                <span className="text-[11px] tabular-nums text-zinc-400 dark:text-zinc-500">
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Scrollable Collections (Folders, Favorites, and Tags in Advanced Mode) */}
      {!collapsed ? (
        <div className="flex-1 overflow-y-auto px-3 py-5 space-y-6">
          {/* Quick Views */}
          <div>
            <div className="px-3 mb-1.5 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
              Collections
            </div>
            <div className="space-y-0.5">
              <button
                type="button"
                onClick={onSelectAllPrompts}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13px] transition-colors ${
                  isAllFilterActive
                    ? 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 font-medium'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/50 dark:hover:bg-white/[0.05] hover:text-zinc-950 dark:hover:text-zinc-100'
                }`}
              >
                <span className="truncate">All Prompts</span>
                <span className="text-[11px] tabular-nums opacity-70">{prompts.length}</span>
              </button>
              <button
                type="button"
                onClick={onSelectFavorites}
                className={`w-full flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13px] transition-colors ${
                  isFavoritesFilterActive
                    ? 'bg-amber-500/12 text-amber-800 dark:text-amber-300 font-medium'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/50 dark:hover:bg-white/[0.05] hover:text-zinc-950 dark:hover:text-zinc-100'
                }`}
              >
                <span className="flex items-center gap-2 truncate">
                  <Star
                    className={`w-3.5 h-3.5 shrink-0 ${
                      isFavoritesFilterActive
                        ? 'text-amber-500 fill-amber-500'
                        : 'text-zinc-400 dark:text-zinc-500'
                    }`}
                  />
                  <span>Favorites</span>
                </span>
                <span className="text-[11px] tabular-nums opacity-70">{favoritesCount}</span>
              </button>
            </div>
          </div>

          {/* Folders */}
          <div>
            <div className="px-3 mb-1.5 flex items-center justify-between">
              <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                Folders
              </span>
              <button
                type="button"
                onClick={() => setCreatingFolder((v) => !v)}
                aria-label="New folder"
                title="New folder"
                className="p-1 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-white/[0.07] transition-colors"
              >
                <FolderPlus className="w-3.5 h-3.5" />
              </button>
            </div>

            {creatingFolder && (
              <form onSubmit={handleFolderSubmit} className="px-1.5 mb-2 flex items-center gap-1.5">
                <input
                  type="text"
                  autoFocus
                  aria-label="New folder name"
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  placeholder="Folder name…"
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-indigo-500 bg-white dark:bg-[#0D0F14] text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-2.5 py-1.5 rounded-lg btn-primary text-xs font-medium shrink-0"
                >
                  Add
                </button>
              </form>
            )}

            <div className="space-y-0.5">
              {folders.map((folder) => {
                const count = prompts.filter((p) => p.folderId === folder.id).length;
                const active = activeView === 'library' && selectedFolderId === folder.id;
                return (
                  <div key={folder.id} className="group flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => onSelectFolder(folder.id)}
                      className={`flex-1 min-w-0 flex items-center justify-between gap-2 px-3 py-2 rounded-xl text-[13px] transition-colors ${
                        active
                          ? 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 font-medium'
                          : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/50 dark:hover:bg-white/[0.05] hover:text-zinc-950 dark:hover:text-zinc-100'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Folder
                          className={`w-3.5 h-3.5 shrink-0 ${
                            active
                              ? 'text-indigo-600 dark:text-indigo-400'
                              : 'text-zinc-400 dark:text-zinc-500'
                          }`}
                        />
                        <span className="truncate">{folder.name}</span>
                      </span>
                      <span className="text-[11px] tabular-nums opacity-70 shrink-0">{count}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onDeleteFolder(folder.id)}
                      aria-label={`Delete folder ${folder.name}`}
                      title="Delete folder"
                      className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity shrink-0"
                    >
                      <Trash2 className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Tags (Progressive disclosure: shown in Advanced Mode or when tags are actively filtered) */}
          {(isAdvanced || selectedTags.length > 0) && (
            <div>
              <div className="px-3 mb-1.5 flex items-center justify-between">
                <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                  Tags
                </span>
                {selectedTags.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearTags}
                    className="text-[11px] font-medium text-indigo-600 dark:text-indigo-400 hover:underline"
                  >
                    Clear ({selectedTags.length})
                  </button>
                )}
              </div>

              {sortedTags.length === 0 ? (
                <p className="px-3 text-xs text-zinc-400 dark:text-zinc-500">
                  Tags you add to prompts appear here.
                </p>
              ) : (
                <div className="space-y-0.5">
                  {sortedTags.map(([tag, count]) => {
                    const active = selectedTags.includes(tag);
                    return (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => onToggleTag(tag)}
                        aria-pressed={active}
                        className={`w-full flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl text-xs transition-colors ${
                          active
                            ? 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300 font-medium'
                            : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/50 dark:hover:bg-white/[0.05] hover:text-zinc-950 dark:hover:text-zinc-100'
                        }`}
                      >
                        <span className="flex items-center gap-1.5 min-w-0">
                          <Hash className="w-3 h-3 shrink-0 opacity-60" />
                          <span className="truncate">{tag}</span>
                        </span>
                        <span className="text-[11px] tabular-nums opacity-70 shrink-0">
                          {count}
                        </span>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1" />
      )}

      {/* Footer Controls */}
      <div className="p-3 border-t border-zinc-200/70 dark:border-white/[0.06] space-y-2 shrink-0">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          title={theme === 'dark' ? 'Light Mode' : 'Dark Mode'}
          className={`w-full flex items-center rounded-xl text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:bg-zinc-200/60 dark:hover:bg-white/[0.06] hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors py-2 ${
            collapsed ? 'justify-center px-0' : 'gap-2.5 px-3'
          }`}
        >
          {theme === 'dark' ? (
            <Sun className="w-3.5 h-3.5 shrink-0 text-amber-400" />
          ) : (
            <Moon className="w-3.5 h-3.5 shrink-0 text-zinc-500" />
          )}
          {!collapsed && <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>}
        </button>

        {/* Cloud Sync / Google Account */}
        {authUser ? (
          <div
            className={`w-full flex items-center rounded-xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#161922] py-2 ${
              collapsed ? 'justify-center px-0' : 'justify-between gap-2 px-2.5'
            }`}
          >
            <div className="flex items-center gap-2.5 min-w-0">
              {authUser.photoURL ? (
                <img
                  src={authUser.photoURL}
                  alt={authUser.displayName || authUser.email || 'Account avatar'}
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 rounded-full object-cover shrink-0"
                />
              ) : (
                <span className="w-6 h-6 rounded-full bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 text-[11px] font-semibold flex items-center justify-center shrink-0">
                  {(authUser.displayName || authUser.email || 'U').slice(0, 1).toUpperCase()}
                </span>
              )}
              {!collapsed && (
                <div className="min-w-0">
                  <div className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100 leading-tight">
                    {authUser.displayName || authUser.email || 'Signed in'}
                  </div>
                  <div className="truncate text-[11px] text-zinc-500 dark:text-zinc-400 leading-tight">
                    {cloudSyncing ? 'Saving to cloud…' : 'Saved to cloud'}
                  </div>
                </div>
              )}
            </div>
            {!collapsed && (
              <button
                type="button"
                onClick={onSignOut}
                disabled={authBusy}
                aria-label="Sign out"
                title="Sign out"
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.07] transition-colors shrink-0 disabled:opacity-50"
              >
                {authBusy ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <LogOut className="w-3.5 h-3.5" />
                )}
              </button>
            )}
          </div>
        ) : (
          <button
            type="button"
            onClick={onSignInWithGoogle}
            disabled={!authReady || authBusy}
            aria-label="Sign in with Google to save prompts across devices"
            title="Sign in with Google"
            className={`w-full flex items-center rounded-xl btn-secondary text-xs font-medium py-2 disabled:opacity-60 ${
              collapsed ? 'justify-center px-0' : 'justify-center gap-2 px-3'
            }`}
          >
            {authBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-indigo-500" />
            ) : (
              <svg viewBox="0 0 24 24" className="w-3.5 h-3.5 shrink-0" aria-hidden="true">
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.79-.07-1.54-.2-2.27H12v4.3h6.44a5.5 5.5 0 0 1-2.39 3.61v3h3.87c2.26-2.08 3.57-5.15 3.57-8.64Z"
                />
                <path
                  fill="#34A853"
                  d="M12 24c3.24 0 5.95-1.07 7.93-2.91l-3.87-3c-1.07.72-2.45 1.15-4.06 1.15-3.12 0-5.77-2.11-6.72-4.95H1.28v3.1A12 12 0 0 0 12 24Z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.28 14.29A7.22 7.22 0 0 1 4.9 12c0-.8.14-1.57.38-2.29V6.61H1.28A12 12 0 0 0 0 12c0 1.94.46 3.77 1.28 5.39l4-3.1Z"
                />
                <path
                  fill="#EA4335"
                  d="M12 4.76c1.76 0 3.34.61 4.58 1.8l3.44-3.44C17.95 1.19 15.24 0 12 0A12 12 0 0 0 1.28 6.61l4 3.1c.95-2.84 3.6-4.95 6.72-4.95Z"
                />
              </svg>
            )}
            {!collapsed && <span className="whitespace-nowrap">Sign in to Sync</span>}
          </button>
        )}

        {/* Model Settings Trigger (Advanced Mode only) */}
        {isAdvanced && (
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Open Model & AI Settings"
            title="Model & AI Settings"
            className={`w-full flex items-center rounded-xl border border-zinc-200/80 dark:border-white/[0.08] bg-white dark:bg-[#161922] hover:border-zinc-300 dark:hover:border-white/[0.18] transition-colors py-2 ${
              collapsed ? 'justify-center px-0' : 'justify-between px-3'
            }`}
          >
            <span className="flex items-center gap-2 min-w-0">
              <SlidersHorizontal className="w-3.5 h-3.5 shrink-0 text-indigo-600 dark:text-indigo-400" />
              {!collapsed && (
                <span className="min-w-0 text-left">
                  <span className="block truncate text-xs font-medium text-zinc-900 dark:text-zinc-100 leading-tight">
                    AI Model
                  </span>
                  <span className="block truncate text-[11px] font-mono text-zinc-500 dark:text-zinc-400 leading-tight">
                    {activeModel}
                  </span>
                </span>
              )}
            </span>
            {!collapsed && (
              <span className="text-[11px] font-medium text-zinc-400 dark:text-zinc-500 shrink-0">
                {hasServerKadoKey ? 'Auto' : 'Tune'}
              </span>
            )}
          </button>
        )}
      </div>
    </aside>
  );
}
