import { useId, useState } from 'react';
import { HelpCircle } from 'lucide-react';

interface HelpTipProps {
  text: string;
  align?: 'left' | 'center' | 'right';
}

/**
 * Lightweight, accessible "?" tooltip for explaining technical controls in Advanced Mode.
 */
export function HelpTip({ text, align = 'center' }: HelpTipProps) {
  const [open, setOpen] = useState(false);
  const tooltipId = useId();

  const positionClass =
    align === 'left'
      ? 'left-0'
      : align === 'right'
        ? 'right-0'
        : 'left-1/2 -translate-x-1/2';

  return (
    <span
      className="relative inline-flex items-center"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
    >
      <button
        type="button"
        aria-label={text}
        aria-describedby={open ? tooltipId : undefined}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onClick={(e) => {
          e.stopPropagation();
          setOpen((v) => !v);
        }}
        className="inline-flex items-center justify-center rounded-full p-0.5 text-zinc-400 hover:text-zinc-700 dark:text-zinc-500 dark:hover:text-zinc-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 transition-colors"
      >
        <HelpCircle className="w-3.5 h-3.5" />
      </button>

      {open && (
        <span
          id={tooltipId}
          role="tooltip"
          className={`pointer-events-none absolute bottom-full mb-2 z-50 w-60 rounded-xl border border-zinc-200 dark:border-white/[0.12] bg-zinc-900 dark:bg-[#1E2230] px-3 py-2 text-[11px] font-normal leading-relaxed text-zinc-100 shadow-lg ${positionClass}`}
        >
          {text}
        </span>
      )}
    </span>
  );
}
