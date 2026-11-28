import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { Check, Clock, X } from 'lucide-react';

interface VariableInputWithRecentsProps {
  id: string;
  varName: string;
  value: string;
  recentValues: string[];
  placeholder?: string;
  allowMultiline?: boolean;
  inputClassName?: string;
  onChange: (value: string) => void;
  onCommit: (value: string) => void;
  onRemoveRecent?: (value: string) => void;
}

function renderHighlightedMatch(text: string, query: string) {
  const cleanQuery = query.trim();
  if (!cleanQuery) return text;
  const lowerText = text.toLowerCase();
  const lowerQuery = cleanQuery.toLowerCase();
  const idx = lowerText.indexOf(lowerQuery);
  if (idx === -1) return text;

  const before = text.slice(0, idx);
  const match = text.slice(idx, idx + cleanQuery.length);
  const after = text.slice(idx + cleanQuery.length);

  return (
    <>
      {before}
      <mark className="bg-violet-500/20 dark:bg-violet-400/25 text-violet-900 dark:text-violet-100 rounded-[2px] px-0.5">
        {match}
      </mark>
      {after}
    </>
  );
}

export function VariableInputWithRecents({
  id,
  varName,
  value,
  recentValues,
  placeholder,
  allowMultiline = false,
  inputClassName,
  onChange,
  onCommit,
  onRemoveRecent,
}: VariableInputWithRecentsProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [hasTypedSinceFocus, setHasTypedSinceFocus] = useState(false);
  const [highlightedIndex, setHighlightedIndex] = useState<number>(-1);
  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement | HTMLTextAreaElement>(null);
  const listboxId = useId();

  const isMultiline = allowMultiline && (value.length > 60 || value.includes('\n'));

  const suggestions = useMemo(() => {
    if (recentValues.length === 0) return [];
    const trimmed = value.trim();
    if (!hasTypedSinceFocus || !trimmed) {
      return recentValues;
    }
    const lower = trimmed.toLowerCase();
    return recentValues.filter((item) => item.toLowerCase().includes(lower));
  }, [recentValues, value, hasTypedSinceFocus]);

  const showPopover = isOpen && suggestions.length > 0;

  // Keep highlighted index within bounds as suggestions change
  useEffect(() => {
    if (highlightedIndex >= suggestions.length) {
      setHighlightedIndex(suggestions.length > 0 ? 0 : -1);
    }
  }, [suggestions.length, highlightedIndex]);

  // Dismiss popover on outside pointerdown
  useEffect(() => {
    if (!isOpen) return;
    const handleOutside = (event: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setIsOpen(false);
        setHighlightedIndex(-1);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, [isOpen]);

  const handleSelectSuggestion = (selected: string) => {
    onChange(selected);
    onCommit(selected);
    setHasTypedSinceFocus(false);
    setIsOpen(false);
    setHighlightedIndex(-1);
    inputRef.current?.focus();
  };

  const handleFocus = () => {
    setHasTypedSinceFocus(false);
    if (recentValues.length > 0) {
      setIsOpen(true);
    }
  };

  const handleBlur = () => {
    if (value.trim()) {
      onCommit(value);
    }
    setIsOpen(false);
    setHasTypedSinceFocus(false);
    setHighlightedIndex(-1);
  };

  const handleValueChange = (nextVal: string) => {
    onChange(nextVal);
    setHasTypedSinceFocus(true);
    setHighlightedIndex(-1);
    if (recentValues.length > 0) {
      setIsOpen(true);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    if (showPopover) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightedIndex((prev) => (prev + 1) % suggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightedIndex((prev) =>
          prev <= 0 ? suggestions.length - 1 : prev - 1
        );
        return;
      }
      if (e.key === 'Enter' && highlightedIndex >= 0 && suggestions[highlightedIndex]) {
        e.preventDefault();
        handleSelectSuggestion(suggestions[highlightedIndex]);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setIsOpen(false);
        setHighlightedIndex(-1);
        return;
      }
    }

    if (e.key === 'Enter' && !isMultiline) {
      if (value.trim()) {
        onCommit(value);
      }
      setIsOpen(false);
    }
  };

  const baseFieldClasses =
    inputClassName ??
    'w-full rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] px-3 py-2 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-violet-500 transition-colors';

  const hasRecents = recentValues.length > 0;
  const fieldClassesWithIconPad = hasRecents ? `${baseFieldClasses} pr-8` : baseFieldClasses;

  return (
    <div ref={containerRef} className="relative">
      <div className="relative">
        {isMultiline ? (
          <textarea
            ref={inputRef as React.RefObject<HTMLTextAreaElement>}
            id={id}
            rows={3}
            value={value}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onChange={(e) => handleValueChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder ?? `Enter value for ${varName}…`}
            role="combobox"
            aria-expanded={showPopover}
            aria-controls={showPopover ? listboxId : undefined}
            aria-autocomplete="list"
            className={`${fieldClassesWithIconPad} resize-y`}
          />
        ) : (
          <input
            ref={inputRef as React.RefObject<HTMLInputElement>}
            id={id}
            type="text"
            autoComplete="off"
            value={value}
            onFocus={handleFocus}
            onBlur={handleBlur}
            onChange={(e) => handleValueChange(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder ?? `Enter value for ${varName}…`}
            role="combobox"
            aria-expanded={showPopover}
            aria-controls={showPopover ? listboxId : undefined}
            aria-autocomplete="list"
            className={fieldClassesWithIconPad}
          />
        )}

        {hasRecents && (
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Show recent values for ${varName}`}
            title={`Recent values (${recentValues.length})`}
            onMouseDown={(e) => {
              e.preventDefault();
              setHasTypedSinceFocus(false);
              setIsOpen((prev) => !prev);
              inputRef.current?.focus();
            }}
            className={`absolute right-2 ${
              isMultiline ? 'top-2' : 'top-1/2 -translate-y-1/2'
            } p-1 rounded-md transition-colors ${
              showPopover
                ? 'text-violet-600 dark:text-violet-400 bg-violet-500/10'
                : 'text-zinc-400 hover:text-zinc-700 dark:text-zinc-500 dark:hover:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06]'
            }`}
          >
            <Clock className="w-3 h-3" />
          </button>
        )}
      </div>

      {showPopover && (
        <div
          id={listboxId}
          role="listbox"
          aria-label={`Recent values for ${varName}`}
          className="absolute left-0 right-0 top-full mt-1.5 z-30 rounded-xl border border-zinc-200/95 dark:border-white/[0.11] bg-white dark:bg-[#13131B] shadow-xl shadow-black/15 dark:shadow-black/60 overflow-hidden animate-modal-in surface-specular"
        >
          <div className="px-2.5 py-1.5 border-b border-zinc-100 dark:border-white/[0.06] flex items-center justify-between text-[10px] font-medium text-zinc-400 dark:text-zinc-500">
            <span className="inline-flex items-center gap-1">
              <Clock className="w-2.5 h-2.5" />
              <span>Recent values</span>
            </span>
            <span className="font-mono tabular-nums">{suggestions.length}</span>
          </div>

          <div className="py-1 max-h-44 overflow-y-auto">
            {suggestions.map((item, idx) => {
              const isHighlighted = idx === highlightedIndex;
              const isCurrent = item === value.trim();
              const singleLinePreview = item.replace(/\s+/g, ' ');
              return (
                <div
                  key={item}
                  role="option"
                  aria-selected={isHighlighted}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    handleSelectSuggestion(item);
                  }}
                  onMouseEnter={() => setHighlightedIndex(idx)}
                  title={item}
                  className={`group flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs cursor-pointer transition-colors ${
                    isHighlighted
                      ? 'bg-violet-500/12 dark:bg-violet-500/18 text-zinc-950 dark:text-white'
                      : 'text-zinc-700 dark:text-zinc-300 hover:bg-zinc-100/90 dark:hover:bg-white/[0.05]'
                  }`}
                >
                  <span className="truncate flex-1 leading-snug">
                    {hasTypedSinceFocus
                      ? renderHighlightedMatch(singleLinePreview, value)
                      : singleLinePreview}
                  </span>

                  <span className="flex items-center gap-1 shrink-0">
                    {isCurrent && (
                      <Check
                        aria-label="Current value"
                        className="w-3 h-3 text-emerald-600 dark:text-emerald-400"
                      />
                    )}
                    {onRemoveRecent && (
                      <button
                        type="button"
                        tabIndex={-1}
                        aria-label={`Remove "${singleLinePreview.slice(0, 24)}" from recent values`}
                        onMouseDown={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          onRemoveRecent(item);
                        }}
                        className="p-0.5 rounded text-zinc-400 hover:text-rose-600 dark:hover:text-rose-400 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    )}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
