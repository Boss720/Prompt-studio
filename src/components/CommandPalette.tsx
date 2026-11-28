import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Archive,
  BookOpen,
  ClipboardCheck,
  KeyRound,
  Moon,
  Play,
  Plus,
  Search,
  Sun,
  TerminalSquare,
  Wand2,
} from 'lucide-react';
import type { ActiveView, ImprovementAction, PromptItem } from '../types/prompt';

interface CommandPaletteProps {
  isOpen: boolean;
  onClose: () => void;
  vaultPrompts: PromptItem[];
  curatedPrompts: PromptItem[];
  theme: 'dark' | 'light';
  onSelectVaultPrompt: (prompt: PromptItem) => void;
  onOpenCuratedPrompt: (prompt: PromptItem) => void;
  onCreateNewPrompt: () => void;
  onSwitchView: (view: ActiveView) => void;
  onToggleTheme: () => void;
  onOpenApiSettings: () => void;
  onTriggerImproveAction: (action: ImprovementAction) => void;
  onTriggerCritique: () => void;
}

interface PaletteEntry {
  id: string;
  group: 'Actions' | 'AI Studio' | 'My Vault' | 'Curated Library';
  label: string;
  sublabel?: string;
  icon: typeof Search;
  onSelect: () => void;
}

export function CommandPalette({
  isOpen,
  onClose,
  vaultPrompts,
  curatedPrompts,
  theme,
  onSelectVaultPrompt,
  onOpenCuratedPrompt,
  onCreateNewPrompt,
  onSwitchView,
  onToggleTheme,
  onOpenApiSettings,
  onTriggerImproveAction,
  onTriggerCritique,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setQuery('');
      setSelectedIndex(0);
      setTimeout(() => inputRef.current?.focus(), 10);
    }
  }, [isOpen]);

  const allEntries = useMemo<PaletteEntry[]>(() => {
    const entries: PaletteEntry[] = [
      {
        id: 'act-new',
        group: 'Actions',
        label: 'Create New Prompt',
        sublabel: 'Start a fresh prompt in Studio Editor',
        icon: Plus,
        onSelect: () => {
          onCreateNewPrompt();
          onClose();
        },
      },
      {
        id: 'act-theme',
        group: 'Actions',
        label: theme === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode',
        sublabel: 'Toggle workspace color theme',
        icon: theme === 'dark' ? Sun : Moon,
        onSelect: () => {
          onToggleTheme();
          onClose();
        },
      },
      {
        id: 'act-api',
        group: 'Actions',
        label: 'Open API Key & Model Settings',
        sublabel: 'Configure Default Gemini or BYOK providers',
        icon: KeyRound,
        onSelect: () => {
          onOpenApiSettings();
          onClose();
        },
      },
      {
        id: 'nav-studio',
        group: 'Actions',
        label: 'Go to Studio Editor',
        icon: TerminalSquare,
        onSelect: () => {
          onSwitchView('studio');
          onClose();
        },
      },
      {
        id: 'nav-library',
        group: 'Actions',
        label: 'Go to Prompt Library',
        icon: BookOpen,
        onSelect: () => {
          onSwitchView('library');
          onClose();
        },
      },
      {
        id: 'nav-vault',
        group: 'Actions',
        label: 'Go to My Vault',
        icon: Archive,
        onSelect: () => {
          onSwitchView('vault');
          onClose();
        },
      },
      {
        id: 'nav-playground',
        group: 'Actions',
        label: 'Go to Live Playground & A/B Test',
        icon: Play,
        onSelect: () => {
          onSwitchView('playground');
          onClose();
        },
      },
      // AI Studio quick actions
      {
        id: 'ai-enhance',
        group: 'AI Studio',
        label: 'AI: Enhance & Optimize Active Prompt',
        icon: Wand2,
        onSelect: () => {
          onClose();
          onTriggerImproveAction('enhance');
        },
      },
      {
        id: 'ai-system',
        group: 'AI Studio',
        label: 'AI: Convert to System Prompt',
        icon: Wand2,
        onSelect: () => {
          onClose();
          onTriggerImproveAction('system_prompt');
        },
      },
      {
        id: 'ai-shorten',
        group: 'AI Studio',
        label: 'AI: Shorten & Compress (30–50%)',
        icon: Wand2,
        onSelect: () => {
          onClose();
          onTriggerImproveAction('shorten');
        },
      },
      {
        id: 'ai-critique',
        group: 'AI Studio',
        label: 'AI: Critique & Score Prompt (1–10)',
        icon: ClipboardCheck,
        onSelect: () => {
          onClose();
          onTriggerCritique();
        },
      },
    ];

    vaultPrompts.forEach((p) => {
      entries.push({
        id: `vault-${p.id}`,
        group: 'My Vault',
        label: p.title || 'Untitled Prompt',
        sublabel: p.category,
        icon: Archive,
        onSelect: () => {
          onSelectVaultPrompt(p);
          onClose();
        },
      });
    });

    curatedPrompts.forEach((p) => {
      entries.push({
        id: `cur-${p.id}`,
        group: 'Curated Library',
        label: p.title,
        sublabel: `${p.category} · ${p.tags.slice(0, 2).join(', ')}`,
        icon: BookOpen,
        onSelect: () => {
          onOpenCuratedPrompt(p);
          onClose();
        },
      });
    });

    return entries;
  }, [
    vaultPrompts,
    curatedPrompts,
    theme,
    onCreateNewPrompt,
    onToggleTheme,
    onOpenApiSettings,
    onSwitchView,
    onTriggerImproveAction,
    onTriggerCritique,
    onSelectVaultPrompt,
    onOpenCuratedPrompt,
    onClose,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) {
      return [
        ...allEntries.filter((e) => e.group === 'Actions'),
        ...allEntries.filter((e) => e.group === 'AI Studio'),
        ...allEntries.filter((e) => e.group === 'My Vault').slice(0, 5),
        ...allEntries.filter((e) => e.group === 'Curated Library').slice(0, 5),
      ];
    }
    return allEntries
      .filter(
        (e) =>
          e.label.toLowerCase().includes(q) ||
          (e.sublabel && e.sublabel.toLowerCase().includes(q)) ||
          e.group.toLowerCase().includes(q)
      )
      .slice(0, 20);
  }, [allEntries, query]);

  if (!isOpen) return null;

  const safeIndex = Math.min(selectedIndex, Math.max(0, filtered.length - 1));

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev + 1) % Math.max(1, filtered.length));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSelectedIndex((prev) => (prev - 1 + Math.max(1, filtered.length)) % Math.max(1, filtered.length));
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
      aria-label="Command Palette"
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-black/70 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onKeyDown={handleKeyDown}
        className="w-full max-w-lg rounded-2xl border border-zinc-200 dark:border-white/[0.11] bg-white dark:bg-[#111117] shadow-2xl shadow-black/55 overflow-hidden animate-modal-in surface-specular"
      >
        <div className="flex items-center gap-3 px-4 py-3.5 border-b border-zinc-200/90 dark:border-white/[0.07]">
          <Search className="w-4 h-4 text-indigo-500 dark:text-indigo-400 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            aria-label="Type a command or search prompts"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setSelectedIndex(0);
            }}
            placeholder="Jump to prompt, search library, or run an AI action…"
            className="w-full bg-transparent text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none"
          />
          <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded border border-zinc-200 dark:border-white/[0.1] bg-zinc-100 dark:bg-white/[0.04] text-zinc-500 dark:text-zinc-400 shrink-0">
            ESC
          </kbd>
        </div>

        <div className="max-h-80 overflow-y-auto py-2 px-1.5">
          {filtered.length === 0 ? (
            <p className="px-4 py-8 text-center text-xs text-zinc-500">
              No matching commands or prompts.
            </p>
          ) : (
            filtered.map((entry, idx) => {
              const Icon = entry.icon;
              const isSelected = idx === safeIndex;
              const prevGroup = idx > 0 ? filtered[idx - 1].group : null;
              return (
                <div key={entry.id}>
                  {entry.group !== prevGroup && (
                    <div className="px-3 pt-2.5 pb-1 text-[10px] font-semibold text-zinc-400 dark:text-zinc-500">
                      {entry.group}
                    </div>
                  )}
                  <button
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={entry.onSelect}
                    className={`w-full px-3 py-2 rounded-lg flex items-center justify-between gap-3 text-left transition-colors ${
                      isSelected
                        ? 'bg-indigo-600/12 dark:bg-indigo-500/18 text-indigo-700 dark:text-indigo-200'
                        : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100 dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <span className="flex items-center gap-2.5 min-w-0">
                      <Icon
                        className={`w-3.5 h-3.5 shrink-0 ${
                          isSelected ? 'text-indigo-600 dark:text-indigo-400' : 'opacity-70'
                        }`}
                      />
                      <span className="text-xs font-medium truncate">{entry.label}</span>
                    </span>
                    {entry.sublabel && (
                      <span className="text-[11px] text-zinc-400 dark:text-zinc-500 truncate max-w-[180px]">
                        {entry.sublabel}
                      </span>
                    )}
                  </button>
                </div>
              );
            })
          )}
        </div>

        <div className="px-4 py-2 border-t border-zinc-200/80 dark:border-white/[0.06] bg-zinc-50/80 dark:bg-[#0C0C11] flex items-center justify-between text-[11px] text-zinc-400 dark:text-zinc-500">
          <span className="inline-flex items-center gap-2">
            <kbd className="font-mono text-[10px] px-1 py-0.5 rounded border border-zinc-200 dark:border-white/[0.08]">↑↓</kbd>
            <span>Navigate</span>
          </span>
          <span className="inline-flex items-center gap-2">
            <kbd className="font-mono text-[10px] px-1 py-0.5 rounded border border-zinc-200 dark:border-white/[0.08]">↵</kbd>
            <span>Select</span>
          </span>
        </div>
      </div>
    </div>
  );
}
