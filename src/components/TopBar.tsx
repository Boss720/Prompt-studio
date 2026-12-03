import { Menu, Plus, Search, Settings, Wand2 } from 'lucide-react';
import type { ActiveView, UiMode } from '../types/prompt';

interface TopBarProps {
  activeView: ActiveView;
  breadcrumb: string;
  uiMode: UiMode;
  onChangeUiMode: (mode: UiMode) => void;
  onOpenMobileMenu: () => void;
  onOpenCommandPalette: () => void;
  onCreateNewPrompt: () => void;
  onOpenSettings: () => void;
  onSwitchToEnhance: () => void;
}

export function TopBar({
  activeView,
  breadcrumb,
  uiMode,
  onChangeUiMode,
  onOpenMobileMenu,
  onOpenCommandPalette,
  onCreateNewPrompt,
  onOpenSettings,
  onSwitchToEnhance,
}: TopBarProps) {
  const isAdvanced = uiMode === 'advanced';

  return (
    <header className="h-16 px-4 sm:px-7 border-b border-zinc-200/80 dark:border-white/[0.07] bg-white/95 dark:bg-[#0D0F14]/95 backdrop-blur-sm flex items-center justify-between gap-4 shrink-0">
      {/* Left Zone: Mobile Menu + Contextual Title */}
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open menu"
          className="md:hidden p-2 -ml-1 rounded-xl text-zinc-600 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.07] transition-colors shrink-0"
        >
          <Menu className="w-4 h-4" />
        </button>
        <div className="text-[15px] font-semibold tracking-[-0.015em] text-zinc-900 dark:text-zinc-50 truncate">
          {breadcrumb}
        </div>
      </div>

      {/* Center Zone: Calm Search Bar */}
      <div className="flex-1 max-w-sm hidden lg:block">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          aria-label="Search prompts or actions"
          className="w-full flex items-center justify-between gap-3 px-3.5 py-2 rounded-xl border border-zinc-200/90 dark:border-white/[0.09] bg-[#F7F8FA] dark:bg-[#141720] hover:border-zinc-300 dark:hover:border-white/[0.18] text-xs text-zinc-500 dark:text-zinc-400 transition-colors"
        >
          <span className="flex items-center gap-2 truncate">
            <Search className="w-3.5 h-3.5 shrink-0 text-zinc-400 dark:text-zinc-500" />
            <span className="truncate">
              {isAdvanced ? 'Search prompts, tags, or commands…' : 'Search prompts…'}
            </span>
          </span>
          {isAdvanced && (
            <kbd className="font-mono text-[10px] leading-none px-1.5 py-1 rounded-md border border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-[#0D0F14] text-zinc-500 dark:text-zinc-400 shrink-0">
              ⌘K
            </kbd>
          )}
        </button>
      </div>

      {/* Right Zone: Persistent Simple/Advanced Toggle + Single Primary Action */}
      <div className="flex items-center gap-2.5 shrink-0">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          aria-label="Search prompts"
          className="lg:hidden p-2 rounded-xl text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.07] transition-colors"
        >
          <Search className="w-4 h-4" />
        </button>

        {/* Subtle Simple / Advanced Mode Toggle */}
        <div
          role="group"
          aria-label="Interface mode"
          className="inline-flex items-center p-0.5 rounded-xl bg-zinc-100 dark:bg-[#161922] border border-zinc-200/70 dark:border-white/[0.08]"
        >
          <button
            type="button"
            onClick={() => onChangeUiMode('simple')}
            aria-pressed={uiMode === 'simple'}
            title="Clean, everyday view with smart defaults"
            className={`px-2.5 py-1.5 rounded-[10px] text-xs font-medium transition-all whitespace-nowrap shrink-0 ${
              uiMode === 'simple'
                ? 'bg-white dark:bg-[#242938] text-zinc-900 dark:text-white shadow-xs'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            Simple
          </button>
          <button
            type="button"
            onClick={() => onChangeUiMode('advanced')}
            aria-pressed={uiMode === 'advanced'}
            title="Show technical controls, AI instructions, version diffs, and model tuning"
            className={`px-2.5 py-1.5 rounded-[10px] text-xs font-medium transition-all whitespace-nowrap shrink-0 ${
              uiMode === 'advanced'
                ? 'bg-white dark:bg-[#242938] text-zinc-900 dark:text-white shadow-xs'
                : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200'
            }`}
          >
            Advanced
          </button>
        </div>

        {/* Model Settings gear (Advanced Mode only) */}
        {isAdvanced && (
          <button
            type="button"
            onClick={onOpenSettings}
            aria-label="Model & AI Settings"
            title="Model & AI Settings"
            className="p-2 rounded-xl text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.07] transition-colors shrink-0"
          >
            <Settings className="w-4 h-4" />
          </button>
        )}

        {/* Single Clear Primary Action per View */}
        {activeView === 'enhance' ? (
          <button
            type="button"
            onClick={onCreateNewPrompt}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl btn-secondary text-xs font-medium whitespace-nowrap shrink-0"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">New Prompt</span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onSwitchToEnhance}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl btn-accent text-xs font-semibold whitespace-nowrap shrink-0"
          >
            <Wand2 className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Improve Prompt</span>
            <span className="sm:hidden">Improve</span>
          </button>
        )}
      </div>
    </header>
  );
}
