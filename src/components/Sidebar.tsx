import {
  Activity,
  Archive,
  Award,
  BarChart3,
  BookMarked,
  BookOpen,
  Bot,
  Briefcase,
  CheckCircle2,
  Code2,
  Command,
  Gamepad2,
  GraduationCap,
  Image,
  KeyRound,
  Loader2,
  LogOut,
  Megaphone,
  Moon,
  PanelLeftClose,
  PanelLeftOpen,
  PenLine,
  Play,
  Plus,
  Scale,
  Star,
  Sun,
  Terminal,
  TerminalSquare,
  Users,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  PROMPT_CATEGORIES,
  type ActiveView,
  type AIConfig,
  type PromptCategory,
  type PromptItem,
} from '../types/prompt';

interface SidebarProps {
  activeView: ActiveView;
  onSelectView: (view: ActiveView) => void;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  prompts: PromptItem[];
  libraryCount: number;
  categoryCounts: ReadonlyMap<PromptCategory, number>;
  activePromptId: string;
  selectedLibraryCategory: PromptCategory | 'All';
  onSelectPrompt: (prompt: PromptItem) => void;
  onSelectCategory: (category: PromptCategory | 'All') => void;
  onCreateNewPrompt: () => void;
  onOpenCommandPalette: () => void;
  onOpenApiSettings: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  aiConfig: AIConfig;
  hasDefaultGeminiKey: boolean;
  authUser: User | null;
  authReady: boolean;
  authBusy: boolean;
  cloudSyncing: boolean;
  onSignInWithGoogle: () => void;
  onSignOut: () => void;
}

const PROVIDER_SHORT_LABELS: Record<AIConfig['provider'], string> = {
  default_gemini: 'Gemini Default',
  gemini: 'Gemini BYOK',
  openai: 'OpenAI BYOK',
  anthropic: 'Claude BYOK',
  custom_openai: 'Custom API',
};

const CATEGORY_ICONS: Record<PromptCategory, typeof Code2> = {
  'Coding & Engineering': Code2,
  'DevOps & SysAdmin': Terminal,
  'System Prompts & Personas': Bot,
  'Writing & Fiction': PenLine,
  'Copywriting & Marketing': Megaphone,
  'Business & Strategy': Briefcase,
  'Data & Analysis': BarChart3,
  'Research & Academic': BookMarked,
  'Education & Tutoring': GraduationCap,
  'Productivity & Personal': CheckCircle2,
  'Career & Interview': Award,
  'Roleplay & Characters': Users,
  'Image & Video Generation': Image,
  'Gaming & Worldbuilding': Gamepad2,
  'Legal & Finance': Scale,
  'Health & Fitness': Activity,
};

export function Sidebar({
  activeView,
  onSelectView,
  collapsed,
  onToggleCollapsed,
  prompts,
  libraryCount,
  categoryCounts,
  activePromptId,
  selectedLibraryCategory,
  onSelectPrompt,
  onSelectCategory,
  onCreateNewPrompt,
  onOpenCommandPalette,
  onOpenApiSettings,
  theme,
  onToggleTheme,
  aiConfig,
  hasDefaultGeminiKey,
  authUser,
  authReady,
  authBusy,
  cloudSyncing,
  onSignInWithGoogle,
  onSignOut,
}: SidebarProps) {
  const favorites = prompts.filter((p) => p.isFavorite).slice(0, 6);
  const isApiReady =
    aiConfig.provider === 'default_gemini'
      ? hasDefaultGeminiKey
      : Boolean(aiConfig.apiKey.trim());

  const navItems: Array<{ id: ActiveView; label: string; icon: typeof TerminalSquare; count?: number }> = [
    { id: 'studio', label: 'Studio Editor', icon: TerminalSquare },
    { id: 'library', label: 'Prompt Library', icon: BookOpen, count: libraryCount },
    { id: 'vault', label: 'My Vault', icon: Archive, count: prompts.length },
    { id: 'playground', label: 'Playground', icon: Play },
  ];

  return (
    <aside
      aria-label="Primary workspace navigation"
      className={`flex flex-col shrink-0 h-full bg-[#ECEEF2] dark:bg-[#050507] md:bg-transparent md:dark:bg-transparent border-r border-zinc-200/80 dark:border-white/[0.06] md:border-r-0 transition-[width] duration-150 ${
        collapsed ? 'w-14' : 'w-[238px]'
      }`}
    >
      {/* Brand Row */}
      <div className="h-13 px-3.5 flex items-center justify-between">
        {!collapsed && (
          <button
            type="button"
            onClick={() => onSelectView('studio')}
            className="flex items-center gap-2.5 text-left group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-violet-500 rounded-md"
          >
            <span className="w-6 h-6 rounded-[7px] btn-accent-violet text-white flex items-center justify-center shrink-0">
              <svg
                viewBox="0 0 16 16"
                fill="none"
                aria-hidden="true"
                className="w-3.5 h-3.5"
              >
                <path
                  d="M3.5 4.25L7.25 8L3.5 11.75"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
                <path
                  d="M8.5 11.75H12.5"
                  stroke="currentColor"
                  strokeWidth="1.75"
                  strokeLinecap="round"
                />
              </svg>
            </span>
            <span className="text-[13.5px] font-semibold tracking-[-0.02em] text-zinc-950 dark:text-white whitespace-nowrap group-hover:text-violet-600 dark:group-hover:text-violet-300 transition-colors">
              Prompt Studio
            </span>
          </button>
        )}
        <button
          type="button"
          onClick={onToggleCollapsed}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className={`p-1.5 rounded-lg text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-black/[0.05] dark:hover:bg-white/[0.06] transition-colors ${
            collapsed ? 'mx-auto' : ''
          }`}
        >
          {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
        </button>
      </div>

      {/* Primary Action + Quick Command */}
      <div className="px-2.5 pb-2.5 space-y-1.5">
        <button
          type="button"
          onClick={onCreateNewPrompt}
          aria-label="New Prompt"
          className={`w-full flex items-center justify-center gap-1.5 rounded-lg btn-glass text-zinc-900 dark:text-zinc-100 text-xs font-medium py-2 ${
            collapsed ? 'px-0' : 'px-3'
          }`}
        >
          <Plus className="w-3.5 h-3.5 shrink-0 text-violet-600 dark:text-violet-400" />
          {!collapsed && <span className="whitespace-nowrap">New Prompt</span>}
        </button>

        <button
          type="button"
          onClick={onOpenCommandPalette}
          aria-label="Open Command Palette"
          className={`w-full flex items-center rounded-lg border border-zinc-200/80 dark:border-white/[0.06] bg-white/60 dark:bg-white/[0.02] hover:border-zinc-300 dark:hover:border-white/[0.12] hover:bg-white dark:hover:bg-white/[0.04] text-zinc-500 dark:text-zinc-400 text-xs transition-all duration-150 py-1.5 ${
            collapsed ? 'justify-center px-0' : 'justify-between px-2.5'
          }`}
        >
          <span className="inline-flex items-center gap-1.5 truncate">
            <Command className="w-3.5 h-3.5 shrink-0 text-zinc-400 dark:text-zinc-500" />
            {!collapsed && <span>Quick jump…</span>}
          </span>
          {!collapsed && (
            <kbd className="font-mono text-[10px] leading-none px-1.5 py-0.5 rounded border border-zinc-200/90 dark:border-white/[0.08] bg-zinc-100/80 dark:bg-white/[0.04] text-zinc-500 dark:text-zinc-400">
              ⌘K
            </kbd>
          )}
        </button>
      </div>

      {/* Main Nav */}
      <nav aria-label="Workspace views" className="px-2.5 space-y-0.5 mt-0.5">
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeView === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectView(item.id)}
              aria-current={active ? 'page' : undefined}
              title={collapsed ? item.label : undefined}
              className={`w-full flex items-center rounded-lg text-xs font-medium transition-all duration-150 py-2 ${
                collapsed ? 'justify-center px-0' : 'justify-between px-2.5'
              } ${
                active
                  ? 'bg-white dark:bg-white/[0.085] text-zinc-950 dark:text-white shadow-xs dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] ring-1 ring-zinc-200/90 dark:ring-white/[0.07]'
                  : 'text-zinc-600 dark:text-zinc-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.04] hover:text-zinc-950 dark:hover:text-zinc-100'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Icon
                  className={`w-4 h-4 shrink-0 transition-colors ${
                    active
                      ? 'text-zinc-950 dark:text-white'
                      : 'text-zinc-400 dark:text-zinc-500'
                  }`}
                />
                {!collapsed && <span className="truncate whitespace-nowrap">{item.label}</span>}
              </span>
              {!collapsed && item.count !== undefined && (
                <span
                  className={`text-[11px] font-mono tabular-nums ${
                    active ? 'text-zinc-700 dark:text-zinc-300' : 'text-zinc-400 dark:text-zinc-600'
                  }`}
                >
                  {item.count}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      {/* Scrollable Favorites & Categories */}
      {!collapsed && (
        <div className="flex-1 overflow-y-auto px-2.5 mt-5 pb-3 space-y-5">
          {/* Pinned / Favorites */}
          <div>
            <div className="px-2.5 mb-1.5 flex items-center justify-between text-[11px] font-medium text-zinc-500 dark:text-zinc-500">
              <span>Pinned</span>
              <span className="font-mono tabular-nums text-zinc-400 dark:text-zinc-600">
                {favorites.length}
              </span>
            </div>
            {favorites.length === 0 ? (
              <p className="px-2.5 text-xs text-zinc-400 dark:text-zinc-600">
                Star a prompt to pin it here.
              </p>
            ) : (
              <div className="space-y-0.5">
                {favorites.map((p) => {
                  const isCurrent = activeView === 'studio' && activePromptId === p.id;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => onSelectPrompt(p)}
                      className={`w-full flex items-center gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-all duration-150 text-left ${
                        isCurrent
                          ? 'bg-violet-500/[0.09] dark:bg-violet-500/[0.14] text-violet-900 dark:text-violet-200 font-medium ring-1 ring-inset ring-violet-500/20'
                          : 'text-zinc-600 dark:text-zinc-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.04] hover:text-zinc-950 dark:hover:text-zinc-200'
                      }`}
                    >
                      <Star className="w-3 h-3 text-amber-500 fill-amber-500 shrink-0" />
                      <span className="truncate">{p.title || 'Untitled Prompt'}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Categories */}
          <div>
            <div className="px-2.5 mb-1.5 flex items-center justify-between text-[11px] font-medium text-zinc-500 dark:text-zinc-500">
              <span>Categories</span>
              <div className="flex items-center gap-2">
                {activeView === 'library' && selectedLibraryCategory !== 'All' && (
                  <button
                    type="button"
                    onClick={() => onSelectCategory('All')}
                    className="text-[11px] font-medium text-violet-600 dark:text-violet-400 hover:underline"
                  >
                    All
                  </button>
                )}
                <span className="font-mono tabular-nums text-zinc-400 dark:text-zinc-600">
                  {PROMPT_CATEGORIES.length}
                </span>
              </div>
            </div>
            <div className="space-y-0.5">
              {PROMPT_CATEGORIES.map((category) => {
                const Icon = CATEGORY_ICONS[category];
                const count = categoryCounts.get(category) ?? 0;
                const isSelected =
                  activeView === 'library' && selectedLibraryCategory === category;
                return (
                  <button
                    key={category}
                    type="button"
                    onClick={() =>
                      onSelectCategory(isSelected ? 'All' : category)
                    }
                    className={`w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-xs transition-all duration-150 ${
                      isSelected
                        ? 'bg-white dark:bg-white/[0.085] text-zinc-950 dark:text-white font-medium shadow-xs dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.1)] ring-1 ring-zinc-200/80 dark:ring-white/[0.07]'
                        : 'text-zinc-600 dark:text-zinc-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.04] hover:text-zinc-950 dark:hover:text-zinc-200'
                    }`}
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <Icon
                        className={`w-3.5 h-3.5 shrink-0 transition-colors ${
                          isSelected
                            ? 'text-violet-600 dark:text-violet-400'
                            : 'text-zinc-400 dark:text-zinc-500'
                        }`}
                      />
                      <span className="truncate">{category}</span>
                    </span>
                    <span
                      className={`text-[11px] font-mono tabular-nums shrink-0 ${
                        isSelected
                          ? 'text-zinc-700 dark:text-zinc-300'
                          : 'text-zinc-400 dark:text-zinc-600'
                      }`}
                    >
                      {count}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {collapsed && <div className="flex-1" />}

      {/* Bottom Controls: Theme Toggle + Account OAuth + API Status Hardware Card */}
      <div className="p-2.5 space-y-1.5">
        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          title={theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          className={`w-full flex items-center rounded-lg text-xs text-zinc-600 dark:text-zinc-400 hover:bg-black/[0.04] dark:hover:bg-white/[0.05] hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors py-1.5 ${
            collapsed ? 'justify-center px-0' : 'gap-2.5 px-2.5'
          }`}
        >
          {theme === 'dark' ? (
            <Sun className="w-3.5 h-3.5 shrink-0 text-amber-400" />
          ) : (
            <Moon className="w-3.5 h-3.5 shrink-0 text-violet-600" />
          )}
          {!collapsed && <span>{theme === 'dark' ? 'Light Mode' : 'Dark Mode'}</span>}
        </button>

        {/* Google OAuth Account Card / Sign-In Action */}
        {authUser ? (
          <div
            className={`w-full flex items-center rounded-xl border border-zinc-200/90 dark:border-white/[0.07] bg-white/95 dark:bg-[#0E0E14] py-2 surface-specular ${
              collapsed ? 'justify-center px-0' : 'justify-between gap-2 px-2.5'
            }`}
          >
            <div className="flex items-center gap-2 min-w-0">
              {authUser.photoURL ? (
                <img
                  src={authUser.photoURL}
                  alt={authUser.displayName || authUser.email || 'Account avatar'}
                  referrerPolicy="no-referrer"
                  className="w-6 h-6 rounded-full object-cover ring-1 ring-zinc-200 dark:ring-white/15 shrink-0"
                />
              ) : (
                <span className="w-6 h-6 rounded-full bg-violet-600/15 dark:bg-violet-500/20 text-violet-700 dark:text-violet-300 text-[11px] font-semibold flex items-center justify-center shrink-0">
                  {(authUser.displayName || authUser.email || 'U').slice(0, 1).toUpperCase()}
                </span>
              )}
              {!collapsed && (
                <div className="min-w-0 text-left">
                  <div className="truncate text-xs font-medium text-zinc-900 dark:text-zinc-100 leading-tight">
                    {authUser.displayName || authUser.email || 'Signed in'}
                  </div>
                  <div className="truncate text-[10px] text-zinc-400 dark:text-zinc-500 leading-tight mt-0.5">
                    {cloudSyncing ? 'Syncing private vault…' : 'Private vault synced'}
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
                className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.07] transition-colors shrink-0 disabled:opacity-50"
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
            aria-label="Sign in with Google to sync private prompts"
            title="Sign in with Google"
            className={`w-full flex items-center rounded-xl btn-glass text-zinc-800 dark:text-zinc-100 text-xs font-medium py-2 transition-all duration-150 disabled:opacity-60 ${
              collapsed ? 'justify-center px-0' : 'justify-center gap-2 px-2.5'
            }`}
          >
            {authBusy ? (
              <Loader2 className="w-3.5 h-3.5 animate-spin shrink-0 text-violet-500" />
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
            {!collapsed && <span className="whitespace-nowrap">Sign in with Google</span>}
          </button>
        )}

        <button
          type="button"
          onClick={onOpenApiSettings}
          aria-label="Open API Key Settings"
          title="API Key & Model Settings"
          className={`w-full flex items-center rounded-xl border border-zinc-200/90 dark:border-white/[0.07] bg-white/95 dark:bg-[#0E0E14] hover:border-zinc-300 dark:hover:border-white/[0.15] transition-all duration-150 py-2 surface-specular ${
            collapsed ? 'justify-center px-0' : 'justify-between px-2.5'
          }`}
        >
          <span className="flex items-center gap-2 min-w-0">
            <KeyRound
              className={`w-3.5 h-3.5 shrink-0 ${
                isApiReady
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            />
            {!collapsed && (
              <span className="min-w-0 text-left">
                <span className="block truncate text-xs font-medium text-zinc-900 dark:text-zinc-100 leading-tight">
                  {PROVIDER_SHORT_LABELS[aiConfig.provider]}
                </span>
                <span className="block truncate text-[10px] font-mono text-zinc-400 dark:text-zinc-500 leading-tight mt-0.5">
                  {aiConfig.model}
                </span>
              </span>
            )}
          </span>
          {!collapsed && (
            <span
              className={`text-[10px] font-medium shrink-0 ${
                isApiReady
                  ? 'text-emerald-600 dark:text-emerald-400'
                  : 'text-amber-600 dark:text-amber-400'
              }`}
            >
              {isApiReady ? 'Ready' : 'Setup'}
            </span>
          )}
        </button>
      </div>
    </aside>
  );
}
