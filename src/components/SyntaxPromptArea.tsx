import React, { useMemo, useRef } from 'react';

interface SyntaxPromptAreaProps {
  id: string;
  ariaLabel: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  monospace: boolean;
  minHeightClass?: string;
}

/**
 * Renders live inline highlighting for {{variables}}, XML tags (<role>, </constraints>),
 * Markdown headings (# Heading), inline code spans, and list markers.
 */
function highlightPromptText(text: string): React.ReactNode[] {
  if (!text) return [];
  const lines = text.split('\n');
  const nodes: React.ReactNode[] = [];

  lines.forEach((line, lineIdx) => {
    const isHeading = /^#{1,4}\s+/.test(line);
    const isFence = /^```/.test(line.trim());
    const tokenRegex = /(\{\{\s*[a-zA-Z0-9_.-]+\s*\}\}|<\/?[a-zA-Z][a-zA-Z0-9_-]*>|`[^`]+`)/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    const lineParts: React.ReactNode[] = [];
    let partKey = 0;

    while ((match = tokenRegex.exec(line)) !== null) {
      if (match.index > lastIndex) {
        const plain = line.slice(lastIndex, match.index);
        lineParts.push(
          <span
            key={partKey++}
            className={
              isHeading
                ? 'font-semibold text-zinc-950 dark:text-white'
                : isFence
                  ? 'text-zinc-500 dark:text-zinc-500'
                  : undefined
            }
          >
            {plain}
          </span>
        );
      }
      const token = match[0];
      if (token.startsWith('{{')) {
        lineParts.push(
          <span
            key={partKey++}
            className="rounded-[4px] bg-violet-500/12 dark:bg-violet-400/18 text-violet-700 dark:text-violet-200 ring-1 ring-inset ring-violet-500/30 dark:ring-violet-400/35"
          >
            {token}
          </span>
        );
      } else if (token.startsWith('<')) {
        lineParts.push(
          <span
            key={partKey++}
            className="text-emerald-700 dark:text-emerald-400 font-medium"
          >
            {token}
          </span>
        );
      } else if (token.startsWith('`')) {
        lineParts.push(
          <span
            key={partKey++}
            className="rounded-[3px] bg-amber-500/10 dark:bg-amber-400/10 text-amber-800 dark:text-amber-300"
          >
            {token}
          </span>
        );
      }
      lastIndex = tokenRegex.lastIndex;
    }

    if (lastIndex < line.length) {
      const rest = line.slice(lastIndex);
      lineParts.push(
        <span
          key={partKey++}
          className={
            isHeading
              ? 'font-semibold text-zinc-950 dark:text-white'
              : isFence
                ? 'text-zinc-500 dark:text-zinc-500'
                : undefined
          }
        >
          {rest}
        </span>
      );
    }

    nodes.push(
      <React.Fragment key={lineIdx}>
        {lineParts}
        {lineIdx < lines.length - 1 ? '\n' : ''}
      </React.Fragment>
    );
  });

  // Trailing space ensures last empty line keeps identical scroll height to textarea
  if (text.endsWith('\n')) {
    nodes.push(' ');
  }

  return nodes;
}

export function SyntaxPromptArea({
  id,
  ariaLabel,
  value,
  onChange,
  placeholder,
  monospace,
  minHeightClass = 'min-h-[260px]',
}: SyntaxPromptAreaProps) {
  const backdropRef = useRef<HTMLPreElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const highlighted = useMemo(() => highlightPromptText(value), [value]);

  const handleScroll = () => {
    if (backdropRef.current && textareaRef.current) {
      backdropRef.current.scrollTop = textareaRef.current.scrollTop;
      backdropRef.current.scrollLeft = textareaRef.current.scrollLeft;
    }
  };

  const sharedTypography = monospace
    ? 'font-mono text-[13px] leading-[1.74] tracking-[-0.005em]'
    : 'font-sans text-[14.5px] leading-[1.72] tracking-normal';

  return (
    <div className={`relative w-full h-full ${minHeightClass} overflow-hidden`}>
      {/* Synchronized Highlight Backdrop */}
      <pre
        ref={backdropRef}
        aria-hidden="true"
        className={`pointer-events-none absolute inset-0 m-0 px-4 py-3.5 overflow-hidden whitespace-pre-wrap break-words text-zinc-800 dark:text-zinc-200 ${sharedTypography}`}
      >
        {value ? (
          highlighted
        ) : (
          <span className="text-zinc-400 dark:text-zinc-600">{placeholder}</span>
        )}
      </pre>

      {/* Real Accessible Editable Textarea */}
      <textarea
        ref={textareaRef}
        id={id}
        aria-label={ariaLabel}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onScroll={handleScroll}
        spellCheck={false}
        placeholder=""
        className={`relative z-10 w-full h-full ${minHeightClass} resize-none bg-transparent px-4 py-3.5 text-transparent caret-violet-600 dark:caret-violet-400 focus:outline-none whitespace-pre-wrap break-words overflow-auto selection:bg-violet-500/25 ${sharedTypography}`}
      />
    </div>
  );
}
