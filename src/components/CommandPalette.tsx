import { useEffect, useMemo, useRef, useState } from 'react';
import {
  BookOpen,
  LayoutGrid,
  Moon,
  Plus,
  Search,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Wand2,
} from 'lucide-react';
import {
  ENHANCEMENT_PRESETS,
  type ActiveView,
  type EnhancementPresetId,
  type PromptItem,
  type UiMode,
} from '../types/prompt';
import { fuzzyFilterPrompts } from '../utils/fuzzySearch';

interface CommandPaletteProps {
  isOpen: boolean;
  uiMode: UiMode;
  onClose: () => void;
  prompts: PromptItem[];
  templates: PromptItem[];
  theme: 'dark' | 'light';
  onSelectPrompt: (prompt: PromptItem) => void;
  onOpenTemplate: (template: PromptItem) => void;
  onCreateNewPrompt: () => void;
  onSwitchView: (view: ActiveView) => void;
  onToggleTheme: () => void;
  onToggleUiMode: () => void;
  onOpenSettings: () => void;
  onQuickEnhance: (preset: EnhancementPresetId) => void;
}

interface PaletteEntry {
  id: string;
  group: 'Quick Actions' | 'Improve Current Prompt' | 'My Prompts' | 'Templates';
  label: string;
  sublabel?: string;
  icon: typeof Search;
  onSelect: () => void;
}

export function CommandPalette({
  isOpen,
  uiMode,
  onClose,
  prompts,
  templates,
  theme,
  onSelectPrompt,
  onOpenTemplate,
  onCreateNewPrompt,
  onSwitchView,
  onToggleTheme,
  onToggleUiMode,
  onOpenSettings,
  onQuickEnhance,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const isAdvanced = uiMode === 'advanced';

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [isOpen]);

  const staticEntries = useMemo<PaletteEntry[]>(() => {
    const actions: PaletteEntry[] = [
      {
        id: 'act-new',
        group: 'Quick Actions',
        label: 'New Prompt',
        sublabel: 'Start a fresh prompt from scratch',
        icon: Plus,
        onSelect: () => {
          onCreateNewPrompt();
          onClose();
        },
      },
      {
        id: 'act-library',
        group: 'Quick Actions',
        label: 'Go to My Prompts',
        sublabel: `${prompts.length} saved`,
        icon: LayoutGrid,
        onSelect: () => {
          onSwitchView('library');
          onClose();
        },
      },
      {
        id: 'act-enhance',
        group: 'Quick Actions',
        label: 'Go to Improve Prompt',
        sublabel: 'Write and polish your current prompt',
        icon: Wand2,
        onSelect: () => {
          onSwitchView('enhance');
          onClose();
        },
      },
      {
        id: 'act-templates',
        group: 'Quick Actions',
        label: 'Browse Templates',
        sublabel: `${templates.length} ready-to-use starters`,
        icon: BookOpen,
        onSelect: () => {
          onSwitchView('templates');
          onClose();
        },
      },
      {
        id: 'act-mode',
        group: 'Quick Actions',
        label: isAdvanced ? 'Switch to Simple Mode' : 'Switch to Advanced Mode',
        sublabel: isAdvanced
          ? 'Hide technical controls for a calmer view'
          : 'Reveal AI instructions, diffs, and model settings',
        icon: Sparkles,
        onSelect: () => {
          onToggleUiMode();
          onClose();
        },
      },
      {
        id: 'act-theme',
        group: 'Quick Actions',
        label: theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        sublabel: 'Change appearance',
        icon: theme === 'dark' ? Sun : Moon,
        onSelect: () => {
          onToggleTheme();
          onClose();
        },
      },
    ];

    if (isAdvanced) {
      actions.push({
        id: 'act-settings',
        group: 'Quick Actions',
        label: 'Open Model & AI Settings',
        sublabel: 'Adjust model tier, creativity, and length',
        icon: SlidersHorizontal,
        onSelect: () => {
          onOpenSettings();
          onClose();
        },
      });
    }

    const presets: PaletteEntry[] = ENHANCEMENT_PRESETS.filter((p) => p.id !== 'custom').map(
      (preset) => ({
        id: `improve-${preset.id}`,
        group: 'Improve Current Prompt',
        label: isAdvanced ? `Improve: ${preset.label}` : preset.simpleLabel,
        sublabel: isAdvanced ? preset.shortDescription : preset.simpleDescription,
        icon: Wand2,
        onSelect: () => {
          onClose();
          onQuickEnhance(preset.id);
        },
      })
    );

    return [...actions, ...presets];
  }, [
    prompts.length,
    templates.length,
    theme,
    isAdvanced,
    onCreateNewPrompt,
    onSwitchView,
    onToggleTheme,
    onToggleUiMode,
    onOpenSettings,
    onQuickEnhance,
    onClose,
  ]);

  const filtered = useMemo<PaletteEntry[]>(() => {
    const q = query.trim().toLowerCase();

    const matchedPrompts = (q ? fuzzyFilterPrompts(prompts, q) : prompts)
      .slice(0, q ? 8 : 5)
      .map<PaletteEntry>((p) => ({
        id: `prompt-${p.id}`,
        group: 'My Prompts',
        label: p.title || 'Untitled Prompt',
        sublabel: p.category,
        icon: LayoutGrid,
        onSelect: () => {
          onSelectPrompt(p);
          onClose();
        },
      }));

    const matchedTemplates = (q ? fuzzyFilterPrompts(templates, q) : templates)
      .slice(0, q ? 6 : 4)
      .map<PaletteEntry>((t) => ({
        id: `tpl-${t.id}`,
        group: 'Templates',
        label: t.title,
        sublabel: t.category,
        icon: BookOpen,
        onSelect: () => {
          onOpenTemplate(t);
          onClose();
        },
      }));

    if (!q) {
      return [...matchedPrompts, ...staticEntries, ...matchedTemplates];
    }

    const matchedStatic = staticEntries.filter(
      (e) =>
        e.label.toLowerCase().includes(q) ||
        (e.sublabel && e.sublabel.toLowerCase().includes(q)) ||
        e.group.toLowerCase().includes(q)
    );

    return [...matchedPrompts, ...matchedStatic, ...matchedTemplates].slice(0, 20);
  }, [query, staticEntries, prompts, templates, onSelectPrompt, onOpenTemplate, onClose]);

  if (!isOpen) return null;

  const safeIndex = Math.min(selectedIndex, Math.max(0, filtered.length - 1));

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, filtered.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex(
        (prev) => (prev - 1 + Math.max(1, filtered.length)) % Math.max(1, filtered.length)
      );
    } else if (e.key === 'Enter' && filtered[safeIndex]) {
      e.preventDefault();
      filtered[safeIndex].onSelect();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      onClose();
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Search prompts and actions"
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/45 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className="w-full max-w-lg rounded-2xl border border-zinc-200 dark:border-white/[0.12] bg-white dark:bg-[#141720] shadow-2xl overflow-hidden animate-modal-in"
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-zinc-100 dark:border-white/[0.08]">
          <Search className="w-4 h-4 text-indigo-500 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            aria-label="Search prompts or actions"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Search your prompts, templates, or actions…"
            className="w-full bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none"
          />
          <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded-md border border-zinc-200 dark:border-white/[0.1] bg-[#F7F8FA] dark:bg-[#0D0F14] text-zinc-500 shrink-0">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto py-2 px-2">
          {filtered.length === 0 ? (
            <p className="px-4 py-10 text-center text-xs text-zinc-500 dark:text-zinc-400">
              No matching prompts or actions found.
            </p>
          ) : (
            filtered.map((entry, idx) => {
              const Icon = entry.icon;
              const isSelected = idx === safeIndex;
              const prevGroup = idx > 0 ? filtered[idx - 1].group : null;
              return (
                <div key={entry.id}>
                  {entry.group !== prevGroup && (
                    <div className="px-3 pt-2.5 pb-1 text-[11px] font-medium text-zinc-400 dark:text-zinc-500">
                      {entry.group}
                    </div>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={entry.onSelect}
                    className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-3 text-left transition-colors ${
                      isSelected
                        ? 'bg-indigo-500/10 text-indigo-700 dark:text-indigo-200'
                        : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.05]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isSelected ? 'text-indigo-600 dark:text-indigo-400' : 'opacity-65'
                        }`}
                      />
                      <span className="text-xs font-medium truncate">{entry.label}</span>
                    </span>
                    {entry.sublabel && (
                      <span className="text-[11px] text-zinc-400 dark:text-zinc-500 truncate max-w-[190px]">
                        {entry.sublabel}
                      </span>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="px-4 py-2.5 border-t border-zinc-100 dark:border-white/[0.08] bg-[#F7F8FA] dark:bg-[#11131B] flex items-center justify-between text-[11px] text-zinc-500">
          <span className="inline-flex items-center gap-2">
            <kbd className="font-mono text-[10px] px-1 py-0.5 rounded border border-zinc-200 dark:border-white/[0.1]">
              ↑↓
            </kbd>
            <span>Navigate</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <kbd className="font-mono text-[10px] px-1 py-0.5 rounded border border-zinc-200 dark:border-white/[0.1]">
              ↵
            </kbd>
            <span>Select</span>
          </span>
        </div>
      </div>
    </div>
  );
}
