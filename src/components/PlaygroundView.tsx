import { useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Columns2,
  Copy,
  Loader2,
  Play,
  SlidersHorizontal,
  Square,
  StopCircle,
} from 'lucide-react';
import type { AIConfig, PlaygroundOutput, PromptItem } from '../types/prompt';
import type { RecentVariableValuesMap } from '../utils/storage';
import { compileTemplate, extractPromptVariables } from '../utils/templateEngine';
import { streamPlaygroundPrompt } from '../services/aiClient';
import { MarkdownRenderer } from './MarkdownRenderer';
import { VariableInputWithRecents } from './VariableInputWithRecents';

interface PlaygroundViewProps {
  activePrompt: PromptItem;
  allPrompts: PromptItem[];
  variableValues: Record<string, string>;
  recentVariableValues: RecentVariableValuesMap;
  onChangeVariable: (name: string, value: string) => void;
  onCommitVariable: (name: string, value: string) => void;
  onCommitAllVariables: () => void;
  onRemoveRecentVariableValue: (name: string, value: string) => void;
  aiConfig: AIConfig;
  onOpenApiSettings: () => void;
  onCopySuccess: (label: string) => void;
}

interface VariantSelection {
  id: string;
  label: string;
  isSplitMode: boolean;
  systemPrompt: string;
  userPrompt: string;
}

export function PlaygroundView({
  activePrompt,
  allPrompts,
  variableValues,
  recentVariableValues,
  onChangeVariable,
  onCommitVariable,
  onCommitAllVariables,
  onRemoveRecentVariableValue,
  aiConfig,
  onOpenApiSettings,
  onCopySuccess,
}: PlaygroundViewProps) {
  const [abMode, setAbMode] = useState(false);
  const [sharedInput, setSharedInput] = useState('');
  const [running, setRunning] = useState(false);
  const [outputA, setOutputA] = useState<PlaygroundOutput | null>(null);
  const [outputB, setOutputB] = useState<PlaygroundOutput | null>(null);
  const [copiedSlot, setCopiedSlot] = useState<'A' | 'B' | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const variantOptions = useMemo<VariantSelection[]>(() => {
    const opts: VariantSelection[] = [
      {
        id: 'current-draft',
        label: `Current Draft · ${activePrompt.title || 'Untitled'}`,
        isSplitMode: activePrompt.isSplitMode,
        systemPrompt: activePrompt.systemPrompt,
        userPrompt: activePrompt.userPrompt,
      },
    ];

    [...activePrompt.versions].reverse().forEach((v) => {
      opts.push({
        id: `ver-${v.id}`,
        label: `${activePrompt.title || 'Untitled'} — v${v.versionNumber} (${v.label})`,
        isSplitMode: v.isSplitMode,
        systemPrompt: v.systemPrompt,
        userPrompt: v.userPrompt,
      });
    });

    allPrompts
      .filter((p) => p.id !== activePrompt.id)
      .forEach((p) => {
        opts.push({
          id: `prompt-${p.id}`,
          label: `Vault · ${p.title || 'Untitled'}`,
          isSplitMode: p.isSplitMode,
          systemPrompt: p.systemPrompt,
          userPrompt: p.userPrompt,
        });
      });

    return opts;
  }, [activePrompt, allPrompts]);

  const [variantAId, setVariantAId] = useState<string>('current-draft');
  const [variantBId, setVariantBId] = useState<string>('');

  const variantA = useMemo(
    () => variantOptions.find((v) => v.id === variantAId) ?? variantOptions[0],
    [variantOptions, variantAId]
  );

  const variantB = useMemo(() => {
    const chosen = variantOptions.find((v) => v.id === variantBId);
    if (chosen) return chosen;
    return variantOptions[1] ?? variantOptions[0];
  }, [variantOptions, variantBId]);

  const detectedVariables = useMemo(() => {
    const varsA = extractPromptVariables(
      variantA.systemPrompt,
      variantA.userPrompt,
      variantA.isSplitMode
    );
    if (!abMode) return varsA;
    const varsB = extractPromptVariables(
      variantB.systemPrompt,
      variantB.userPrompt,
      variantB.isSplitMode
    );
    const merged = new Set([...varsA, ...varsB]);
    return Array.from(merged);
  }, [variantA, variantB, abMode]);

  const buildCompiledRequest = (variant: VariantSelection) => {
    const compiledSystem = compileTemplate(variant.systemPrompt, variableValues);
    const compiledUserBase = compileTemplate(variant.userPrompt, variableValues);
    const extraInput = sharedInput.trim();
    const compiledUser = extraInput
      ? compiledUserBase
        ? `${compiledUserBase}\n\n---\nTest Input:\n${extraInput}`
        : extraInput
      : compiledUserBase;

    return {
      systemPrompt: compiledSystem,
      userPrompt: compiledUser,
      isSplitMode: variant.isSplitMode,
    };
  };

  const runSlot = async (
    variant: VariantSelection,
    setter: React.Dispatch<React.SetStateAction<PlaygroundOutput | null>>,
    signal: AbortSignal
  ) => {
    const req = buildCompiledRequest(variant);
    let accumulated = '';
    setter({
      text: '',
      latencyMs: 0,
      estimatedOutputTokens: 0,
      provider: aiConfig.provider,
      model: aiConfig.model,
      isStreaming: true,
    });

    await streamPlaygroundPrompt(
      {
        ...req,
        config: aiConfig,
      },
      {
        onChunk: (chunk) => {
          accumulated += chunk;
          setter((prev) => ({
            text: accumulated,
            latencyMs: prev?.latencyMs ?? 0,
            estimatedOutputTokens: prev?.estimatedOutputTokens ?? 0,
            provider: prev?.provider ?? aiConfig.provider,
            model: prev?.model ?? aiConfig.model,
            isStreaming: true,
          }));
        },
        onDone: (meta) => {
          setter({
            text: meta.text || accumulated,
            latencyMs: meta.latencyMs,
            estimatedOutputTokens: meta.estimatedOutputTokens,
            provider: meta.provider,
            model: meta.model,
            isStreaming: false,
          });
        },
        onError: (message) => {
          setter({
            text: accumulated,
            latencyMs: 0,
            estimatedOutputTokens: 0,
            provider: aiConfig.provider,
            model: aiConfig.model,
            error: message,
            isStreaming: false,
          });
        },
      },
      signal
    );
  };

  const handleRun = async () => {
    if (running) return;
    onCommitAllVariables();
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(true);

    try {
      if (abMode) {
        await Promise.all([
          runSlot(variantA, setOutputA, controller.signal),
          runSlot(variantB, setOutputB, controller.signal),
        ]);
      } else {
        await runSlot(variantA, setOutputA, controller.signal);
      }
    } catch (err: unknown) {
      if ((err as Error)?.name !== 'AbortError') {
        const msg = err instanceof Error ? err.message : 'Execution interrupted.';
        setOutputA((prev) =>
          prev
            ? { ...prev, isStreaming: false, error: msg }
            : {
                text: '',
                latencyMs: 0,
                estimatedOutputTokens: 0,
                provider: aiConfig.provider,
                model: aiConfig.model,
                error: msg,
                isStreaming: false,
              }
        );
      }
    } finally {
      setRunning(false);
      abortRef.current = null;
    }
  };

  const handleStop = () => {
    abortRef.current?.abort();
    setRunning(false);
    setOutputA((prev) => (prev ? { ...prev, isStreaming: false } : prev));
    setOutputB((prev) => (prev ? { ...prev, isStreaming: false } : prev));
  };

  const handleCopyOutput = (slot: 'A' | 'B', text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedSlot(slot);
    setTimeout(() => setCopiedSlot(null), 1500);
    onCopySuccess(`Copied Variant ${slot} output`);
  };

  const renderOutputPane = (
    slot: 'A' | 'B',
    variant: VariantSelection,
    output: PlaygroundOutput | null,
    selectedId: string,
    onSelectId: (id: string) => void
  ) => (
    <div
      className={`flex flex-col min-h-[340px] rounded-xl border bg-white dark:bg-[#0F0F15] overflow-hidden transition-all surface-specular ${
        output?.isStreaming
          ? 'border-violet-500/45 shadow-[0_0_28px_-12px_rgba(139,92,246,0.55)]'
          : 'border-zinc-200/85 dark:border-white/[0.075]'
      }`}
    >
      {/* Pane Header */}
      <div className="px-4 py-2.5 border-b border-zinc-200/80 dark:border-white/[0.06] bg-zinc-50/75 dark:bg-white/[0.02] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0 flex-1">
          <span
            className={`text-xs font-mono font-semibold shrink-0 ${
              slot === 'A'
                ? 'text-violet-600 dark:text-violet-400'
                : 'text-emerald-600 dark:text-emerald-400'
            }`}
          >
            {abMode ? `Variant ${slot}` : 'Prompt'}
          </span>
          <select
            aria-label={`Select prompt for variant ${slot}`}
            value={selectedId}
            onChange={(e) => onSelectId(e.target.value)}
            className="min-w-0 flex-1 max-w-sm rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#0B0B10] px-2.5 py-1 text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-violet-500 truncate"
          >
            {variantOptions.map((opt) => (
              <option key={opt.id} value={opt.id} className="bg-white dark:bg-[#14141B]">
                {opt.label}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 shrink-0 text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400">
          {output?.isStreaming && (
            <span className="inline-flex items-center gap-1.5 text-violet-600 dark:text-violet-300">
              <Loader2 className="w-3 h-3 animate-spin" />
              <span>Streaming</span>
            </span>
          )}
          {output && !output.error && !output.isStreaming && output.latencyMs > 0 && (
            <span>
              {(output.latencyMs / 1000).toFixed(2)}s · ~{output.estimatedOutputTokens} tok
            </span>
          )}
          {output?.text && (
            <button
              type="button"
              onClick={() => handleCopyOutput(slot, output.text)}
              aria-label={`Copy Variant ${slot} output`}
              className="p-1 rounded-md text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-200/70 dark:hover:bg-white/[0.08] transition-colors"
            >
              {copiedSlot === slot ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
            </button>
          )}
        </div>
      </div>

      {/* Prompt Preview Snippet */}
      <div className="px-4 py-2 border-b border-zinc-100 dark:border-white/[0.05] bg-zinc-50/40 dark:bg-[#0A0A0E]">
        <p className="text-[11px] font-mono leading-4 text-zinc-500 dark:text-zinc-400 line-clamp-2">
          {variant.isSplitMode && variant.systemPrompt
            ? `[SYS] ${variant.systemPrompt.replace(/\s+/g, ' ').slice(0, 140)} · [USR] ${variant.userPrompt.replace(/\s+/g, ' ').slice(0, 140)}`
            : variant.userPrompt.replace(/\s+/g, ' ').slice(0, 240) || '(Empty prompt)'}
        </p>
      </div>

      {/* Output Body */}
      <div className="flex-1 p-5 overflow-y-auto">
        {output?.error ? (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/[0.09] p-4 text-xs text-rose-800 dark:text-rose-200 flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-1.5">
              <p className="font-semibold">Execution Error</p>
              <p className="leading-relaxed">{output.error}</p>
              <button
                type="button"
                onClick={onOpenApiSettings}
                className="underline underline-offset-2 font-medium"
              >
                Check API Settings
              </button>
            </div>
          </div>
        ) : output?.text ? (
          <div>
            <MarkdownRenderer content={output.text} />
            {output.isStreaming && (
              <span className="inline-block w-2 h-4 ml-1 bg-violet-500 animate-pulse align-middle rounded-[1px]" />
            )}
          </div>
        ) : output?.isStreaming ? (
          <div className="space-y-2.5 animate-pulse py-2">
            <div className="h-3.5 w-2/3 rounded bg-zinc-200 dark:bg-white/[0.08]" />
            <div className="h-3.5 w-full rounded bg-zinc-200 dark:bg-white/[0.08]" />
            <div className="h-3.5 w-5/6 rounded bg-zinc-200 dark:bg-white/[0.08]" />
          </div>
        ) : (
          <div className="h-full flex flex-col items-center justify-center text-center py-12 space-y-2">
            <div className="w-9 h-9 rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-white/[0.03] flex items-center justify-center text-violet-600 dark:text-violet-400">
              <Play className="w-4 h-4" />
            </div>
            <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Ready to stream
            </p>
            <p className="text-[11px] text-zinc-400 dark:text-zinc-500 max-w-xs leading-relaxed">
              Fill any template variables above and click Run {abMode ? 'A/B Test' : 'Prompt'} to evaluate live model output.
            </p>
          </div>
        )}
      </div>

      {/* Footer Model Attribution */}
      {output && !output.error && output.model && (
        <div className="px-4 py-2 border-t border-zinc-100 dark:border-white/[0.05] text-[11px] text-zinc-400 dark:text-zinc-500 flex items-center justify-between">
          <span>{output.provider}</span>
          <span className="font-mono">{output.model}</span>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 studio-canvas">
      {/* Header */}
      <div className="px-6 py-4 border-b border-zinc-200/80 dark:border-white/[0.06] bg-white/80 dark:bg-white/[0.015] backdrop-blur-md flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-[16px] font-semibold tracking-[-0.02em] text-zinc-950 dark:text-white">
            Live Test Playground
          </h1>
          <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5">
            Stream prompt completions and split-test variants side-by-side on identical inputs.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {/* Single vs A/B Split-Test Toggle */}
          <div
            role="group"
            aria-label="Playground mode"
            className="inline-flex items-center p-0.5 rounded-lg border border-zinc-200/90 dark:border-white/[0.07] bg-zinc-100/90 dark:bg-white/[0.03]"
          >
            <button
              type="button"
              onClick={() => setAbMode(false)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-xs font-medium transition-all duration-150 whitespace-nowrap shrink-0 ${
                !abMode
                  ? 'bg-white dark:bg-white/[0.11] text-zinc-950 dark:text-white shadow-xs dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
              }`}
            >
              <Square className="w-3 h-3" />
              <span>Single Run</span>
            </button>
            <button
              type="button"
              onClick={() => setAbMode(true)}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-xs font-medium transition-all duration-150 whitespace-nowrap shrink-0 ${
                abMode
                  ? 'bg-white dark:bg-white/[0.11] text-zinc-950 dark:text-white shadow-xs dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
              }`}
            >
              <Columns2 className="w-3 h-3" />
              <span>A/B Split-Test</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onOpenApiSettings}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg btn-glass text-xs font-medium text-zinc-800 dark:text-zinc-200 whitespace-nowrap shrink-0"
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-400" />
            <span className="font-mono">{aiConfig.model}</span>
          </button>

          {running ? (
            <button
              type="button"
              onClick={handleStop}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-500 text-white text-xs font-medium transition-colors whitespace-nowrap shrink-0"
            >
              <StopCircle className="w-3.5 h-3.5" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleRun}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-lg btn-accent-violet text-white text-xs font-medium whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5" />
              <span>{abMode ? 'Run A/B Test' : 'Run Prompt'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Inputs & Output Split */}
      <div className="flex-1 overflow-y-auto p-6 space-y-5">
        {/* Shared Variables & Optional Test Input */}
        <div className="max-w-7xl mx-auto rounded-xl border border-zinc-200/85 dark:border-white/[0.075] bg-white dark:bg-[#0F0F15] p-5 space-y-4 surface-specular">
          {detectedVariables.length > 0 && (
            <div className="space-y-2.5">
              <div className="text-xs font-semibold text-zinc-800 dark:text-zinc-200">
                Template Variables ({detectedVariables.length})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {detectedVariables.map((v) => (
                  <div key={v} className="space-y-1">
                    <label
                      htmlFor={`pg-var-${v}`}
                      className="block font-mono text-[11px] text-violet-700 dark:text-violet-300"
                    >
                      {`{{${v}}}`}
                    </label>
                    <VariableInputWithRecents
                      id={`pg-var-${v}`}
                      varName={v}
                      value={variableValues[v] ?? ''}
                      recentValues={recentVariableValues[v] ?? []}
                      placeholder={`Value for ${v}…`}
                      inputClassName="w-full rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-50/90 dark:bg-[#14141C] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-violet-500 transition-colors"
                      onChange={(next) => onChangeVariable(v, next)}
                      onCommit={(committed) => onCommitVariable(v, committed)}
                      onRemoveRecent={(item) => onRemoveRecentVariableValue(v, item)}
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="playground-shared-input"
              className="block text-xs font-medium text-zinc-600 dark:text-zinc-400"
            >
              Additional Test Input (optional — appended identically to {abMode ? 'both variants' : 'the prompt'})
            </label>
            <textarea
              id="playground-shared-input"
              rows={2}
              value={sharedInput}
              onChange={(e) => setSharedInput(e.target.value)}
              placeholder="Paste sample text, code snippet, or test scenario to evaluate…"
              className="w-full rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-50/90 dark:bg-[#14141C] px-3 py-2 text-xs font-mono text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-violet-500 transition-colors resize-y"
            />
          </div>
        </div>

        {/* Output Panes */}
        <div
          className={`max-w-7xl mx-auto grid gap-4 ${
            abMode ? 'grid-cols-1 lg:grid-cols-2' : 'grid-cols-1'
          }`}
        >
          {renderOutputPane('A', variantA, outputA, variantA.id, setVariantAId)}
          {abMode && renderOutputPane('B', variantB, outputB, variantB.id, setVariantBId)}
        </div>
      </div>
    </div>
  );
}
