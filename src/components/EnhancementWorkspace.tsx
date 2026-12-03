import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Clock,
  Columns2,
  Copy,
  CopyPlus,
  Eraser,
  Globe,
  Loader2,
  RefreshCw,
  Rows3,
  Save,
  SlidersHorizontal,
  Sparkles,
  Square,
  Star,
  Tag,
  Type,
  Wand2,
  X,
} from 'lucide-react';
import {
  ENHANCEMENT_PRESETS,
  PROMPT_CATEGORIES,
  type EnhancementPresetId,
  type FolderItem,
  type KadoConfig,
  type KadoModelPreset,
  type PromptCategory,
  type PromptItem,
  type PromptVersion,
  type UiMode,
} from '../types/prompt';
import {
  KADO_OVERFLOW_MODEL,
  KadoApiError,
  resolveKadoModel,
  streamEnhancePrompt,
} from '../services/kadoService';
import { computeLineDiff } from '../utils/diff';
import {
  compileTemplate,
  estimateTokens,
  extractPromptVariables,
  formatPromptForCopy,
  formatVariableLabel,
  getPromptMetrics,
} from '../utils/templateEngine';
import type { RecentVariableValuesMap } from '../utils/storage';
import { HelpTip } from './HelpTip';
import { SyntaxPromptArea } from './SyntaxPromptArea';
import { VariableInputWithRecents } from './VariableInputWithRecents';
import { VersionHistoryDrawer } from './VersionHistoryDrawer';

interface EnhancementWorkspaceProps {
  uiMode: UiMode;
  prompt: PromptItem;
  folders: FolderItem[];
  variableValues: Record<string, string>;
  recentVariableValues: RecentVariableValuesMap;
  monospace: boolean;
  webSearchEnabled: boolean;
  kadoConfig: KadoConfig;
  hasUnsavedChanges: boolean;
  pendingQuickPreset: EnhancementPresetId | null;
  onConsumeQuickPreset: () => void;
  onUpdatePrompt: (patch: Partial<PromptItem>) => void;
  onSaveSnapshot: (label?: string) => void;
  onApplyEnhancedPrompt: (enhancedText: string, presetLabel: string) => void;
  onSaveEnhancedAsNew: (enhancedText: string, presetLabel: string) => void;
  onRestoreVersion: (version: PromptVersion) => void;
  onToggleMonospace: () => void;
  onToggleWebSearch: () => void;
  onChangeVariable: (name: string, value: string) => void;
  onCommitVariable: (name: string, value: string) => void;
  onCommitAllVariables: () => void;
  onRemoveRecentVariableValue: (name: string, value: string) => void;
  onFillVariableDefaults: () => void;
  onClearVariables: () => void;
  onSelectModelPreset: (preset: KadoModelPreset) => void;
  onSwitchToAdvanced: () => void;
  onOpenSettings: () => void;
  onTrackUsage: (promptId: string) => void;
  onNotify: (type: 'success' | 'error' | 'info', title: string, description?: string) => void;
}

function getFriendlyErrorCopy(
  err: KadoApiError,
  isAdvanced: boolean
): { title: string; message: string } {
  if (isAdvanced) {
    const title =
      err.code === 'AUTH'
        ? 'Server Kado Configuration Needed (401)'
        : err.code === 'PAYLOAD_TOO_LARGE'
          ? 'Prompt Too Large (413)'
          : err.code === 'RATE_LIMIT'
            ? 'Rate Limit Reached (429)'
            : err.code === 'NETWORK'
              ? 'Connection Error'
              : 'AI Request Error';
    return { title, message: err.message };
  }

  switch (err.code) {
    case 'AUTH':
      return {
        title: 'AI connection needs setup',
        message:
          'The workspace AI key needs to be configured on the server before prompts can be improved automatically.',
      };
    case 'PAYLOAD_TOO_LARGE':
      return {
        title: 'This prompt is a bit too long',
        message:
          'Try trimming some extra text so it fits comfortably, then click Try Again.',
      };
    case 'RATE_LIMIT':
      return {
        title: 'Taking a quick breather',
        message: err.retryAfterSeconds
          ? `Too many requests right now. Wait about ${err.retryAfterSeconds} seconds and try again.`
          : 'Too many requests right now. Wait a moment or try our backup capacity below.',
      };
    case 'NETWORK':
      return {
        title: 'Could not reach the AI service',
        message: 'Check your internet connection and click Try Again.',
      };
    default:
      return {
        title: 'Something went wrong',
        message: 'We could not finish polishing this prompt. Please try again in a moment.',
      };
  }
}

export function EnhancementWorkspace({
  uiMode,
  prompt,
  folders,
  variableValues,
  recentVariableValues,
  monospace,
  webSearchEnabled,
  kadoConfig,
  hasUnsavedChanges,
  pendingQuickPreset,
  onConsumeQuickPreset,
  onUpdatePrompt,
  onSaveSnapshot,
  onApplyEnhancedPrompt,
  onSaveEnhancedAsNew,
  onRestoreVersion,
  onToggleMonospace,
  onToggleWebSearch,
  onChangeVariable,
  onCommitVariable,
  onCommitAllVariables,
  onRemoveRecentVariableValue,
  onFillVariableDefaults,
  onClearVariables,
  onSelectModelPreset,
  onSwitchToAdvanced,
  onOpenSettings,
  onTrackUsage,
  onNotify,
}: EnhancementWorkspaceProps) {
  const isAdvanced = uiMode === 'advanced';

  const [selectedPreset, setSelectedPreset] = useState<EnhancementPresetId>('clarity_structure');
  const [customInstruction, setCustomInstruction] = useState('');
  const [tagDraft, setTagDraft] = useState('');

  const [enhancedText, setEnhancedText] = useState('');
  const [enhancedMeta, setEnhancedMeta] = useState<{
    presetLabel: string;
    model: string;
    usedOverflowFallback?: boolean;
    latencyMs?: number;
  } | null>(null);
  const [isStreaming, setIsStreaming] = useState(false);
  const [rightPaneView, setRightPaneView] = useState<'output' | 'diff'>('output');
  const [diffLayout, setDiffLayout] = useState<'unified' | 'side_by_side'>('unified');
  const [kadoError, setKadoError] = useState<KadoApiError | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [copiedRendered, setCopiedRendered] = useState(false);
  const [copiedEnhanced, setCopiedEnhanced] = useState(false);

  const abortControllerRef = useRef<AbortController | null>(null);
  const activePromptIdRef = useRef<string>(prompt.id);

  useEffect(() => {
    if (activePromptIdRef.current !== prompt.id) {
      abortControllerRef.current?.abort();
      abortControllerRef.current = null;
      activePromptIdRef.current = prompt.id;
      setIsStreaming(false);
      setEnhancedText('');
      setEnhancedMeta(null);
      setKadoError(null);
      setRightPaneView('output');
    }
  }, [prompt.id]);

  // If user switches from Advanced back to Simple while viewing Diff, return calmly to Output
  useEffect(() => {
    if (!isAdvanced && rightPaneView === 'diff') {
      setRightPaneView('output');
    }
  }, [isAdvanced, rightPaneView]);

  useEffect(() => {
    return () => {
      abortControllerRef.current?.abort();
    };
  }, []);

  const detectedVariables = useMemo(
    () =>
      extractPromptVariables(
        prompt.systemPrompt,
        prompt.userPrompt,
        prompt.isSplitMode
      ),
    [prompt.systemPrompt, prompt.userPrompt, prompt.isSplitMode]
  );

  const metrics = useMemo(
    () =>
      getPromptMetrics(
        prompt.systemPrompt,
        prompt.userPrompt,
        prompt.isSplitMode,
        variableValues
      ),
    [prompt.systemPrompt, prompt.userPrompt, prompt.isSplitMode, variableValues]
  );

  const renderedPreview = useMemo(() => {
    if (prompt.isSplitMode && prompt.systemPrompt.trim()) {
      const sys = compileTemplate(prompt.systemPrompt, variableValues);
      const usr = compileTemplate(prompt.userPrompt, variableValues);
      return `${sys.trim()}\n\n${usr.trim()}`;
    }
    return compileTemplate(prompt.userPrompt, variableValues);
  }, [prompt.isSplitMode, prompt.systemPrompt, prompt.userPrompt, variableValues]);

  const diffResult = useMemo(() => {
    if (!enhancedText) return null;
    return computeLineDiff(prompt.userPrompt, enhancedText);
  }, [prompt.userPrompt, enhancedText]);

  const enhancedTokens = useMemo(() => estimateTokens(enhancedText), [enhancedText]);
  const latestVersionNum = prompt.versions[prompt.versions.length - 1]?.versionNumber ?? 1;
  const activeModelName = resolveKadoModel(kadoConfig);

  const runEnhancement = async (presetId: EnhancementPresetId, modelOverride?: string) => {
    const sourcePrompt = prompt.userPrompt.trim() || prompt.systemPrompt.trim();
    if (!sourcePrompt) {
      onNotify(
        'info',
        'Write a prompt first',
        'Paste or type your prompt on the left before improving it.'
      );
      return;
    }
    if (presetId === 'custom' && !customInstruction.trim()) {
      onNotify(
        'info',
        'Describe your request',
        'Type a short note explaining how you would like this prompt changed.'
      );
      return;
    }

    abortControllerRef.current?.abort();
    const controller = new AbortController();
    abortControllerRef.current = controller;

    const presetObj = ENHANCEMENT_PRESETS.find((p) => p.id === presetId);
    const presetLabel =
      presetId === 'custom'
        ? `Custom: ${customInstruction.trim().slice(0, 32)}`
        : isAdvanced
          ? (presetObj?.label ?? 'Improved')
          : (presetObj?.simpleLabel ?? 'Improved');

    const initialModel = modelOverride || activeModelName;

    setSelectedPreset(presetId);
    setKadoError(null);
    setEnhancedText('');
    setEnhancedMeta({ presetLabel, model: initialModel, usedOverflowFallback: false });
    setRightPaneView('output');
    setIsStreaming(true);

    try {
      const result = await streamEnhancePrompt({
        preset: presetId,
        originalPrompt: prompt.userPrompt || prompt.systemPrompt,
        systemPrompt: prompt.systemPrompt,
        isSplitMode: prompt.isSplitMode,
        customInstruction: presetId === 'custom' ? customInstruction.trim() : undefined,
        webSearchEnabled,
        config: kadoConfig,
        modelOverride,
        signal: controller.signal,
        onModelResolved: (resolvedModel, usedOverflowFallback) => {
          setEnhancedMeta((prev) =>
            prev
              ? { ...prev, model: resolvedModel, usedOverflowFallback }
              : { presetLabel, model: resolvedModel, usedOverflowFallback }
          );
        },
        onToken: (_chunk, accumulated) => {
          setEnhancedText(accumulated);
        },
      });

      setEnhancedMeta({
        presetLabel,
        model: result.model,
        usedOverflowFallback: result.usedOverflowFallback,
        latencyMs: result.latencyMs,
      });

      if (result.aborted) {
        onNotify('info', 'Stopped early', 'You can still copy or save what was written so far.');
      } else if (!result.text.trim()) {
        onNotify('info', 'No suggestion returned', 'Please try again.');
      } else {
        onTrackUsage(prompt.id);
      }
    } catch (err: unknown) {
      if (err instanceof KadoApiError) {
        setKadoError(err);
      } else {
        setKadoError(
          new KadoApiError(
            err instanceof Error ? err.message : 'Unexpected error improving prompt.',
            { status: 500, code: 'API_ERROR' }
          )
        );
      }
    } finally {
      setIsStreaming(false);
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  };

  useEffect(() => {
    if (pendingQuickPreset) {
      const preset = pendingQuickPreset;
      onConsumeQuickPreset();
      setSelectedPreset(preset);
      if (preset !== 'custom') {
        void runEnhancement(preset);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pendingQuickPreset]);

  const handleStopGenerating = () => {
    abortControllerRef.current?.abort();
  };

  const handleAddTag = (raw: string) => {
    const cleaned = raw.trim().toLowerCase().replace(/^#+/, '').slice(0, 40);
    if (!cleaned) return;
    if (!prompt.tags.includes(cleaned) && prompt.tags.length < 15) {
      onUpdatePrompt({ tags: [...prompt.tags, cleaned] });
    }
    setTagDraft('');
  };

  const handleRemoveTag = (tagToRemove: string) => {
    onUpdatePrompt({ tags: prompt.tags.filter((t) => t !== tagToRemove) });
  };

  const handleCopyRendered = () => {
    onCommitAllVariables();
    onTrackUsage(prompt.id);
    const text = formatPromptForCopy(prompt, 'raw', variableValues);
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedRendered(true);
    setTimeout(() => setCopiedRendered(false), 1600);
    onNotify(
      'success',
      detectedVariables.length > 0 ? 'Finished prompt copied' : 'Prompt copied',
      prompt.title || 'Untitled Prompt'
    );
  };

  const handleCopyEnhanced = () => {
    if (!enhancedText.trim()) return;
    navigator.clipboard?.writeText(enhancedText).catch(() => {});
    setCopiedEnhanced(true);
    setTimeout(() => setCopiedEnhanced(false), 1600);
    onNotify('success', 'Improved prompt copied');
  };

  const handleApplyEnhanced = () => {
    if (!enhancedText.trim()) return;
    const label = enhancedMeta?.presetLabel ?? 'Improved';
    onApplyEnhancedPrompt(enhancedText, label);
    setEnhancedText('');
    setEnhancedMeta(null);
    setRightPaneView('output');
  };

  const handleSaveAsNew = () => {
    if (!enhancedText.trim()) return;
    const label = enhancedMeta?.presetLabel ?? 'Improved';
    onSaveEnhancedAsNew(enhancedText, label);
  };

  const errorCopy = kadoError ? getFriendlyErrorCopy(kadoError, isAdvanced) : null;

  return (
    <div className="flex-1 flex flex-col h-full min-w-0 bg-white dark:bg-[#0D0F14]">
      {/* Prompt Title & Context Header */}
      <div className="px-6 sm:px-8 py-4 border-b border-zinc-100 dark:border-white/[0.07] space-y-3 shrink-0">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 flex-1 min-w-[220px]">
            <button
              type="button"
              onClick={() => onUpdatePrompt({ isFavorite: !prompt.isFavorite })}
              aria-label={prompt.isFavorite ? 'Remove from favorites' : 'Add to favorites'}
              className="p-1.5 rounded-xl hover:bg-zinc-100 dark:hover:bg-white/[0.07] transition-colors shrink-0"
            >
              <Star
                className={`w-4 h-4 ${
                  prompt.isFavorite
                    ? 'text-amber-500 fill-amber-500'
                    : 'text-zinc-400 dark:text-zinc-500'
                }`}
              />
            </button>
            <input
              type="text"
              aria-label="Prompt title"
              value={prompt.title}
              onChange={(e) => onUpdatePrompt({ title: e.target.value })}
              placeholder="Give your prompt a name…"
              className="flex-1 min-w-0 bg-transparent text-lg font-semibold tracking-[-0.02em] text-zinc-950 dark:text-zinc-50 placeholder:text-zinc-400 focus:outline-none focus:ring-0"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {isAdvanced && (
              <select
                aria-label="Topic"
                value={prompt.category}
                onChange={(e) => onUpdatePrompt({ category: e.target.value as PromptCategory })}
                className="px-3 py-1.5 rounded-xl border border-zinc-200/90 dark:border-white/[0.1] bg-[#F7F8FA] dark:bg-[#141720] text-xs text-zinc-700 dark:text-zinc-200 focus:outline-none focus:border-indigo-500"
              >
                {PROMPT_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            )}

            <select
              aria-label="Folder"
              value={prompt.folderId ?? ''}
              onChange={(e) => onUpdatePrompt({ folderId: e.target.value || null })}
              className="px-3 py-1.5 rounded-xl border border-zinc-200/90 dark:border-white/[0.1] bg-[#F7F8FA] dark:bg-[#141720] text-xs text-zinc-700 dark:text-zinc-200 focus:outline-none focus:border-indigo-500"
            >
              <option value="">No Folder</option>
              {folders.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name}
                </option>
              ))}
            </select>

            {isAdvanced && (
              <>
                <button
                  type="button"
                  onClick={() => setHistoryOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl btn-secondary text-xs font-medium whitespace-nowrap shrink-0"
                >
                  <Clock className="w-3.5 h-3.5 text-zinc-500" />
                  <span>History</span>
                  <span className="font-mono tabular-nums text-indigo-600 dark:text-indigo-400">
                    v{latestVersionNum}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => onSaveSnapshot('Saved version')}
                  title="Save a version snapshot (Cmd/Ctrl + S)"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl btn-secondary text-xs font-medium whitespace-nowrap shrink-0"
                >
                  <Save className="w-3.5 h-3.5 text-zinc-500" />
                  <span>{hasUnsavedChanges ? 'Save Version*' : 'Saved'}</span>
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleCopyRendered}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl btn-primary text-xs font-semibold whitespace-nowrap shrink-0"
            >
              {copiedRendered ? (
                <Check className="w-3.5 h-3.5" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{detectedVariables.length > 0 ? 'Copy Finished' : 'Copy'}</span>
            </button>
          </div>
        </div>

        {/* Tag Editor (Advanced Mode only) */}
        {isAdvanced && (
          <div className="max-w-7xl mx-auto flex flex-wrap items-center gap-2 text-xs pt-0.5">
            <Tag className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            {prompt.tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 text-xs text-zinc-600 dark:text-zinc-300"
              >
                <span>#{tag}</span>
                <button
                  type="button"
                  onClick={() => handleRemoveTag(tag)}
                  aria-label={`Remove tag ${tag}`}
                  className="text-zinc-400 hover:text-rose-500 transition-colors"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}
            <input
              type="text"
              aria-label="Add tag"
              value={tagDraft}
              onChange={(e) => setTagDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ',') {
                  e.preventDefault();
                  handleAddTag(tagDraft);
                }
              }}
              onBlur={() => {
                if (tagDraft.trim()) handleAddTag(tagDraft);
              }}
              placeholder="+ Add tag…"
              className="w-28 bg-transparent text-xs text-zinc-700 dark:text-zinc-300 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none"
            />
          </div>
        )}
      </div>

      {/* Guided Goal & Controls Bar */}
      <div className="px-6 sm:px-8 py-3.5 border-b border-zinc-100 dark:border-white/[0.07] bg-[#F7F8FA]/80 dark:bg-[#11131B] space-y-3 shrink-0">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-3">
          {/* Plain-English Enhancement Presets */}
          <div className="flex flex-wrap items-center gap-2">
            {!isAdvanced && (
              <span className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mr-1 hidden xl:inline">
                Goal:
              </span>
            )}
            <div
              role="group"
              aria-label="Choose how to improve your prompt"
              className="flex flex-wrap items-center gap-1.5"
            >
              {ENHANCEMENT_PRESETS.map((preset) => {
                const active = selectedPreset === preset.id;
                const displayLabel = isAdvanced ? preset.label : preset.simpleLabel;
                const displayDesc = isAdvanced
                  ? preset.shortDescription
                  : preset.simpleDescription;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    disabled={isStreaming}
                    onClick={() => {
                      setSelectedPreset(preset.id);
                      if (preset.id !== 'custom') {
                        void runEnhancement(preset.id);
                      }
                    }}
                    title={displayDesc}
                    className={`px-3.5 py-1.5 rounded-xl text-xs font-medium transition-all whitespace-nowrap shrink-0 disabled:opacity-50 ${
                      active
                        ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-950 shadow-xs'
                        : 'bg-white dark:bg-[#191D28] border border-zinc-200/90 dark:border-white/[0.08] text-zinc-700 dark:text-zinc-300 hover:border-zinc-300 dark:hover:border-white/[0.18]'
                    }`}
                  >
                    {displayLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right Controls: Advanced Model/WebSearch + Primary Improve/Stop CTA */}
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            {isAdvanced && (
              <>
                <div className="inline-flex items-center gap-1">
                  <div
                    role="group"
                    aria-label="Kado model tier"
                    className="inline-flex items-center p-0.5 rounded-xl border border-zinc-200/90 dark:border-white/[0.1] bg-white dark:bg-[#191D28]"
                  >
                    <button
                      type="button"
                      disabled={isStreaming}
                      onClick={() => onSelectModelPreset('kado')}
                      title="Standard Kado model for everyday speed and quality"
                      className={`px-2.5 py-1 rounded-[9px] text-[11px] font-mono font-medium transition-colors whitespace-nowrap disabled:opacity-50 ${
                        kadoConfig.modelPreset === 'kado'
                          ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-950'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                      }`}
                    >
                      kado
                    </button>
                    <button
                      type="button"
                      disabled={isStreaming}
                      onClick={() => onSelectModelPreset('kado-overflow')}
                      title="Overflow tier for extra-long prompts (>64k tokens) or heavy traffic"
                      className={`px-2.5 py-1 rounded-[9px] text-[11px] font-mono font-medium transition-colors whitespace-nowrap disabled:opacity-50 ${
                        kadoConfig.modelPreset === 'kado-overflow'
                          ? 'bg-zinc-900 dark:bg-white text-white dark:text-zinc-950'
                          : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-white'
                      }`}
                    >
                      overflow
                    </button>
                  </div>
                  <HelpTip text="Standard (kado) is ideal for everyday use. Overflow handles very long prompts or busy periods automatically." />
                </div>

                <div className="inline-flex items-center gap-1">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={webSearchEnabled}
                    onClick={onToggleWebSearch}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                      webSearchEnabled
                        ? 'border-indigo-500/35 bg-indigo-500/10 text-indigo-700 dark:text-indigo-300'
                        : 'border-zinc-200/90 dark:border-white/[0.1] bg-white dark:bg-[#191D28] text-zinc-500 dark:text-zinc-400'
                    }`}
                  >
                    <Globe className="w-3.5 h-3.5" />
                    <span>Web Search: {webSearchEnabled ? 'On' : 'Off'}</span>
                  </button>
                  <HelpTip
                    align="right"
                    text="When On, the AI can look up current web facts while improving your prompt. Turn Off for strictly offline rewrites."
                  />
                </div>
              </>
            )}

            {isStreaming ? (
              <button
                type="button"
                onClick={handleStopGenerating}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold transition-colors whitespace-nowrap shrink-0"
              >
                <Square className="w-3 h-3 fill-current" />
                <span>Stop</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void runEnhancement(selectedPreset)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl btn-accent text-xs font-semibold whitespace-nowrap shrink-0"
              >
                <Wand2 className="w-3.5 h-3.5" />
                <span>Improve Prompt</span>
              </button>
            )}
          </div>
        </div>

        {/* Custom Request Input */}
        {selectedPreset === 'custom' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runEnhancement('custom');
            }}
            className="max-w-7xl mx-auto flex items-center gap-2.5"
          >
            <input
              type="text"
              aria-label="Describe how to improve this prompt"
              value={customInstruction}
              onChange={(e) => setCustomInstruction(e.target.value)}
              placeholder={
                isAdvanced
                  ? 'e.g. Convert into structured XML tags with 2 few-shot examples and JSON output rules…'
                  : 'e.g. Make it friendlier, add a checklist at the end, or write it for a beginner…'
              }
              className="flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border border-zinc-200 dark:border-white/[0.12] bg-white dark:bg-[#0D0F14] text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:border-indigo-500"
            />
            <button
              type="submit"
              disabled={isStreaming || !customInstruction.trim()}
              className="px-4 py-2.5 rounded-xl btn-accent text-xs font-semibold disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              Apply Request
            </button>
          </form>
        )}
      </div>

      {/* Main Scrollable Workspace: Airy Two-Column Canvas + Interactive Fill-in-the-Blanks */}
      <div className="flex-1 min-h-0 overflow-y-auto bg-[#FAFBFD] dark:bg-[#0D0F14]">
        <div className="max-w-7xl mx-auto p-5 sm:p-8 space-y-7">
          {/* Interactive Fill-in-the-Blanks (Placed prominently when placeholders exist in Simple Mode, or below in Advanced Mode—actually let's keep the split editor first and Fill-in-the-Blanks smoothly right below so editing & improving are always the hero) */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
            {/* LEFT CARD: Your Prompt */}
            <section
              aria-label="Your Prompt"
              className="surface-card rounded-2xl flex flex-col min-h-[380px] overflow-hidden"
            >
              <div className="px-5 py-3.5 border-b border-zinc-100 dark:border-white/[0.07] flex items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2.5 text-xs">
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                    Your Prompt
                  </span>
                  {isAdvanced && (
                    <span className="font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                      {metrics.words} words · ~{metrics.estimatedTokens} tok
                    </span>
                  )}
                </div>

                {isAdvanced && (
                  <div className="flex items-center gap-1.5">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => onUpdatePrompt({ isSplitMode: !prompt.isSplitMode })}
                        className={`px-2.5 py-1 rounded-lg text-[11px] font-medium transition-colors whitespace-nowrap ${
                          prompt.isSplitMode
                            ? 'bg-indigo-500/12 text-indigo-700 dark:text-indigo-300'
                            : 'text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06]'
                        }`}
                      >
                        {prompt.isSplitMode ? 'AI Instructions: On' : '+ AI Instructions'}
                      </button>
                      <HelpTip
                        align="right"
                        text="Separate background instructions (also called a System Prompt) that set the AI's role and rules from your main request."
                      />
                    </div>
                    <button
                      type="button"
                      onClick={onToggleMonospace}
                      aria-label="Toggle code-style font"
                      title="Toggle code-style font"
                      className={`p-1.5 rounded-lg transition-colors ${
                        monospace
                          ? 'bg-zinc-200/70 dark:bg-white/[0.1] text-zinc-900 dark:text-white'
                          : 'text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100'
                      }`}
                    >
                      <Type className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {/* Simple Mode notice if template carries hidden AI Instructions */}
              {!isAdvanced && prompt.isSplitMode && prompt.systemPrompt.trim() && (
                <div className="px-5 py-2.5 border-b border-zinc-100 dark:border-white/[0.06] bg-indigo-50/50 dark:bg-indigo-500/[0.06] flex items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-300">
                  <span>This prompt includes background AI instructions.</span>
                  <button
                    type="button"
                    onClick={onSwitchToAdvanced}
                    className="font-medium text-indigo-600 dark:text-indigo-400 hover:underline whitespace-nowrap shrink-0"
                  >
                    Edit in Advanced
                  </button>
                </div>
              )}

              <div className="flex-1 flex flex-col divide-y divide-zinc-100 dark:divide-white/[0.07]">
                {isAdvanced && prompt.isSplitMode && (
                  <div className="flex flex-col">
                    <div className="px-5 py-2 text-[11px] font-medium text-emerald-700 dark:text-emerald-400 bg-emerald-500/[0.04] flex items-center gap-1.5">
                      <span>AI Instructions (Role & Rules)</span>
                      <HelpTip
                        align="left"
                        text="Background guidance that tells the AI who to act as and what rules to follow before reading your prompt."
                      />
                    </div>
                    <div className="h-36">
                      <SyntaxPromptArea
                        id="original-system-prompt"
                        ariaLabel="AI instructions editor"
                        value={prompt.systemPrompt}
                        onChange={(val) => onUpdatePrompt({ systemPrompt: val })}
                        placeholder="Describe the AI's role, tone, and any rules it should follow…"
                        monospace={monospace}
                        minHeightClass="min-h-[140px]"
                      />
                    </div>
                  </div>
                )}

                <div className="flex-1 flex flex-col min-h-[300px]">
                  {isAdvanced && prompt.isSplitMode && (
                    <div className="px-5 py-2 text-[11px] font-medium text-indigo-700 dark:text-indigo-400 bg-indigo-500/[0.04]">
                      Main Prompt
                    </div>
                  )}

                  {isAdvanced ? (
                    <div className="flex-1">
                      <SyntaxPromptArea
                        id="original-user-prompt"
                        ariaLabel="Your prompt editor"
                        value={prompt.userPrompt}
                        onChange={(val) => onUpdatePrompt({ userPrompt: val })}
                        placeholder="Write or paste your prompt here. Add {{topic}} to create reusable fill-in-the-blanks…"
                        monospace={monospace}
                        minHeightClass="min-h-[300px]"
                      />
                    </div>
                  ) : (
                    <textarea
                      id="original-user-prompt-simple"
                      aria-label="Your prompt"
                      value={prompt.userPrompt}
                      onChange={(e) => onUpdatePrompt({ userPrompt: e.target.value })}
                      placeholder="Write or paste your prompt here…&#10;&#10;Tip: Wrap any word in double brackets like {{topic}} to turn it into an easy fill-in-the-blank field."
                      className="flex-1 w-full min-h-[320px] resize-none bg-transparent px-5 py-4 text-[15px] leading-[1.72] text-zinc-800 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-500 focus:outline-none"
                    />
                  )}
                </div>
              </div>
            </section>

            {/* RIGHT CARD: Improved Version */}
            <section
              aria-label="Improved Version"
              className="surface-card rounded-2xl flex flex-col min-h-[380px] overflow-hidden"
            >
              {/* Right Card Header */}
              <div className="px-5 py-3.5 border-b border-zinc-100 dark:border-white/[0.07] flex flex-wrap items-center justify-between gap-2 shrink-0">
                <div className="flex items-center gap-2 text-xs min-w-0">
                  <span className="font-semibold text-zinc-900 dark:text-zinc-100">
                    Improved Version
                  </span>
                  {isStreaming ? (
                    <span className="inline-flex items-center gap-1.5 text-indigo-600 dark:text-indigo-400 font-medium">
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      <span>
                        {isAdvanced
                          ? `Streaming (${enhancedMeta?.model ?? activeModelName})`
                          : 'Polishing your prompt…'}
                      </span>
                      {isAdvanced && enhancedMeta?.usedOverflowFallback && (
                        <span className="text-[11px] opacity-85">(auto-overflow)</span>
                      )}
                      {isAdvanced && enhancedTokens > 0 && (
                        <span className="font-mono tabular-nums opacity-80">
                          · ~{enhancedTokens} tok
                        </span>
                      )}
                    </span>
                  ) : enhancedMeta && enhancedText ? (
                    <span className="text-zinc-400 dark:text-zinc-500 truncate">
                      {isAdvanced ? (
                        <span className="font-mono tabular-nums">
                          {enhancedMeta.presetLabel} · {enhancedMeta.model}
                          {enhancedMeta.usedOverflowFallback ? ' (overflow)' : ''} · ~
                          {enhancedTokens} tok
                          {enhancedMeta.latencyMs
                            ? ` · ${(enhancedMeta.latencyMs / 1000).toFixed(1)}s`
                            : ''}
                        </span>
                      ) : (
                        <span>{enhancedMeta.presetLabel}</span>
                      )}
                    </span>
                  ) : null}
                </div>

                {/* Compare Changes (Diff) Toggle — Advanced Mode Only */}
                {isAdvanced && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div
                      role="group"
                      aria-label="Improved output view mode"
                      className="inline-flex items-center p-0.5 rounded-xl border border-zinc-200/90 dark:border-white/[0.1] bg-[#F7F8FA] dark:bg-[#191D28]"
                    >
                      <button
                        type="button"
                        onClick={() => setRightPaneView('output')}
                        className={`px-2.5 py-1 rounded-[9px] text-[11px] font-medium transition-colors whitespace-nowrap ${
                          rightPaneView === 'output'
                            ? 'bg-white dark:bg-[#242938] text-zinc-900 dark:text-white shadow-xs'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                      >
                        Result
                      </button>
                      <button
                        type="button"
                        disabled={!enhancedText}
                        onClick={() => setRightPaneView('diff')}
                        className={`px-2.5 py-1 rounded-[9px] text-[11px] font-medium transition-colors whitespace-nowrap disabled:opacity-40 ${
                          rightPaneView === 'diff'
                            ? 'bg-white dark:bg-[#242938] text-zinc-900 dark:text-white shadow-xs'
                            : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-white'
                        }`}
                      >
                        Compare Changes
                      </button>
                    </div>

                    {rightPaneView === 'diff' && enhancedText && (
                      <button
                        type="button"
                        onClick={() =>
                          setDiffLayout((l) => (l === 'unified' ? 'side_by_side' : 'unified'))
                        }
                        title={
                          diffLayout === 'unified'
                            ? 'Switch to side-by-side comparison'
                            : 'Switch to inline comparison'
                        }
                        aria-label="Toggle comparison layout"
                        className="p-1.5 rounded-lg border border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-[#191D28] text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white"
                      >
                        {diffLayout === 'unified' ? (
                          <Columns2 className="w-3.5 h-3.5" />
                        ) : (
                          <Rows3 className="w-3.5 h-3.5" />
                        )}
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Right Card Body */}
              <div className="flex-1 overflow-auto flex flex-col">
                {/* Friendly Error Banner */}
                {kadoError && errorCopy && (
                  <div
                    role="alert"
                    className="m-5 p-4 rounded-xl border border-rose-200 dark:border-rose-500/30 bg-rose-50/70 dark:bg-rose-500/[0.08] text-rose-900 dark:text-rose-200 space-y-3"
                  >
                    <div className="flex items-start gap-2.5">
                      <AlertCircle className="w-4 h-4 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5" />
                      <div className="min-w-0 flex-1 space-y-1">
                        <p className="text-xs font-semibold">{errorCopy.title}</p>
                        <p className="text-xs leading-relaxed opacity-90">{errorCopy.message}</p>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 pl-6">
                      {isAdvanced && kadoError.code === 'AUTH' && (
                        <button
                          type="button"
                          onClick={onOpenSettings}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl btn-secondary text-xs font-medium"
                        >
                          <SlidersHorizontal className="w-3.5 h-3.5" />
                          <span>Model Settings</span>
                        </button>
                      )}
                      {kadoError.code === 'RATE_LIMIT' &&
                        activeModelName !== KADO_OVERFLOW_MODEL && (
                          <button
                            type="button"
                            onClick={() => {
                              onSelectModelPreset('kado-overflow');
                              void runEnhancement(selectedPreset, KADO_OVERFLOW_MODEL);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl btn-primary text-xs font-semibold"
                          >
                            <Wand2 className="w-3.5 h-3.5" />
                            <span>{isAdvanced ? 'Try kado-overflow' : 'Use Backup Capacity'}</span>
                          </button>
                        )}
                      <button
                        type="button"
                        onClick={() => void runEnhancement(selectedPreset)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl btn-secondary text-xs font-medium"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Try Again</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* Calm Loading State */}
                {isStreaming && !enhancedText ? (
                  <div className="p-6 space-y-4" aria-label="Polishing your prompt">
                    <div className="flex items-center gap-2 text-xs font-medium text-indigo-600 dark:text-indigo-400">
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Polishing your prompt…</span>
                    </div>
                    <div className="space-y-3">
                      <div className="h-3.5 w-1/3 rounded-md skeleton-shimmer" />
                      <div className="h-3 w-full rounded-md skeleton-shimmer" />
                      <div className="h-3 w-11/12 rounded-md skeleton-shimmer" />
                      <div className="h-3 w-4/5 rounded-md skeleton-shimmer" />
                      <div className="h-3 w-2/3 rounded-md skeleton-shimmer" />
                    </div>
                  </div>
                ) : !enhancedText && !kadoError ? (
                  /* Welcoming Empty Output State */
                  <div className="flex-1 flex flex-col items-center justify-center text-center px-8 py-14 space-y-4">
                    <div className="w-11 h-11 rounded-2xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center">
                      <Wand2 className="w-5 h-5" />
                    </div>
                    <div className="space-y-1.5 max-w-xs">
                      <h3 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                        Your improved prompt will appear here
                      </h3>
                      <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                        Choose a goal above—like &ldquo;Make it clearer&rdquo; or &ldquo;More
                        professional&rdquo;—and we&apos;ll polish your prompt while keeping all your
                        fill-in-the-blanks intact.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => void runEnhancement(selectedPreset)}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl btn-accent text-xs font-semibold"
                    >
                      <Wand2 className="w-3.5 h-3.5" />
                      <span>Improve Prompt</span>
                    </button>
                  </div>
                ) : isAdvanced && rightPaneView === 'diff' && diffResult ? (
                  /* Diff Comparison View (Advanced Mode only) */
                  <div className="flex-1 overflow-auto font-mono text-xs leading-6">
                    <div className="px-4 py-2 border-b border-zinc-100 dark:border-white/[0.06] flex items-center gap-3 text-[11px] bg-[#F7F8FA] dark:bg-[#11131B]">
                      <span className="text-emerald-600 dark:text-emerald-400 font-semibold tabular-nums">
                        +{diffResult.addedCount} added
                      </span>
                      <span className="text-rose-600 dark:text-rose-400 font-semibold tabular-nums">
                        −{diffResult.removedCount} removed
                      </span>
                      <span className="text-zinc-400 tabular-nums">
                        {diffResult.unchangedCount} unchanged
                      </span>
                    </div>
                    {diffLayout === 'unified' ? (
                      <div>
                        {diffResult.lines.map((line, i) => (
                          <div
                            key={i}
                            className={`flex border-b border-zinc-100 dark:border-white/[0.03] ${
                              line.type === 'added'
                                ? 'bg-emerald-500/12 text-emerald-950 dark:text-emerald-200'
                                : line.type === 'removed'
                                  ? 'bg-rose-500/12 text-rose-950 dark:text-rose-200'
                                  : 'text-zinc-700 dark:text-zinc-300'
                            }`}
                          >
                            <span className="w-8 shrink-0 select-none text-right pr-2 text-zinc-400 dark:text-zinc-600 tabular-nums">
                              {line.oldLineNumber ?? ''}
                            </span>
                            <span className="w-8 shrink-0 select-none text-right pr-2 text-zinc-400 dark:text-zinc-600 tabular-nums border-r border-zinc-200/70 dark:border-white/[0.06]">
                              {line.newLineNumber ?? ''}
                            </span>
                            <span className="w-5 shrink-0 select-none text-center font-semibold">
                              {line.type === 'added' ? '+' : line.type === 'removed' ? '−' : ' '}
                            </span>
                            <span className="flex-1 pr-3 whitespace-pre-wrap break-words">
                              {line.content || ' '}
                            </span>
                          </div>
                        ))}
                      </div>
                    ) : (
                      <div className="min-w-[520px]">
                        {diffResult.sideBySide.map((row, i) => (
                          <div
                            key={i}
                            className="grid grid-cols-2 border-b border-zinc-100 dark:border-white/[0.03]"
                          >
                            <div
                              className={`flex border-r border-zinc-200/70 dark:border-white/[0.06] ${
                                row.left.type === 'removed'
                                  ? 'bg-rose-500/12 text-rose-950 dark:text-rose-200'
                                  : row.left.type === 'empty'
                                    ? 'bg-zinc-100/70 dark:bg-white/[0.02]'
                                    : 'text-zinc-700 dark:text-zinc-300'
                              }`}
                            >
                              <span className="w-8 shrink-0 select-none text-right pr-2 text-zinc-400 dark:text-zinc-600 tabular-nums">
                                {row.left.lineNumber ?? ''}
                              </span>
                              <span className="flex-1 pr-2 whitespace-pre-wrap break-words">
                                {row.left.content || ' '}
                              </span>
                            </div>
                            <div
                              className={`flex ${
                                row.right.type === 'added'
                                  ? 'bg-emerald-500/12 text-emerald-950 dark:text-emerald-200'
                                  : row.right.type === 'empty'
                                    ? 'bg-zinc-100/70 dark:bg-white/[0.02]'
                                    : 'text-zinc-700 dark:text-zinc-300'
                              }`}
                            >
                              <span className="w-8 shrink-0 select-none text-right pr-2 text-zinc-400 dark:text-zinc-600 tabular-nums">
                                {row.right.lineNumber ?? ''}
                              </span>
                              <span className="flex-1 pr-2 whitespace-pre-wrap break-words">
                                {row.right.content || ' '}
                              </span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <pre
                    className={`flex-1 px-5 py-4 m-0 whitespace-pre-wrap break-words text-zinc-800 dark:text-zinc-100 ${
                      isAdvanced && monospace
                        ? 'font-mono text-[13px] leading-[1.74]'
                        : 'font-sans text-[15px] leading-[1.72]'
                    }`}
                  >
                    {enhancedText}
                    {isStreaming && (
                      <span
                        aria-hidden="true"
                        className="inline-block w-1.5 h-4 ml-0.5 align-middle bg-indigo-500 animate-pulse"
                      />
                    )}
                  </pre>
                )}
              </div>

              {/* Improved Output Action Footer */}
              {enhancedText && !isStreaming && (
                <div className="px-5 py-3.5 border-t border-zinc-100 dark:border-white/[0.07] bg-[#F7F8FA]/80 dark:bg-[#11131B] flex flex-wrap items-center justify-between gap-2.5 shrink-0">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={handleCopyEnhanced}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl btn-secondary text-xs font-medium whitespace-nowrap"
                    >
                      {copiedEnhanced ? (
                        <Check className="w-3.5 h-3.5 text-emerald-500" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiedEnhanced ? 'Copied' : 'Copy'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEnhancedText('');
                        setEnhancedMeta(null);
                        setRightPaneView('output');
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                    >
                      <Eraser className="w-3.5 h-3.5" />
                      <span>Discard</span>
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSaveAsNew}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl btn-secondary text-xs font-medium whitespace-nowrap shrink-0"
                    >
                      <CopyPlus className="w-3.5 h-3.5" />
                      <span>Save as Copy</span>
                    </button>
                    <button
                      type="button"
                      onClick={handleApplyEnhanced}
                      className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-xl btn-primary text-xs font-semibold whitespace-nowrap shrink-0"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>Save</span>
                    </button>
                  </div>
                </div>
              )}
            </section>
          </div>

          {/* Interactive Fill-in-the-Blanks Panel */}
          {detectedVariables.length > 0 && (
            <section
              aria-label="Fill in the blanks"
              className="surface-card rounded-2xl p-6 space-y-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex items-center gap-2">
                    <h2 className="text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                      Fill in the blanks
                    </h2>
                    <span className="text-xs tabular-nums text-zinc-400 dark:text-zinc-500">
                      {detectedVariables.length - metrics.unfilledCount} of{' '}
                      {detectedVariables.length} filled
                    </span>
                    {isAdvanced && (
                      <HelpTip
                        align="left"
                        text="Placeholders written as {{name}} inside your prompt automatically appear here so you can reuse the same prompt with new details."
                      />
                    )}
                  </div>
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Enter your details below and copy the finished prompt in one click.
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {prompt.variableDefaults &&
                    Object.keys(prompt.variableDefaults).length > 0 && (
                      <button
                        type="button"
                        onClick={onFillVariableDefaults}
                        className="px-3 py-1.5 rounded-xl btn-secondary text-xs font-medium"
                      >
                        Try Examples
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={onClearVariables}
                    className="px-2.5 py-1.5 rounded-xl text-xs font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
                  >
                    Clear
                  </button>
                  <button
                    type="button"
                    onClick={handleCopyRendered}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl btn-accent text-xs font-semibold whitespace-nowrap shrink-0"
                  >
                    {copiedRendered ? (
                      <Check className="w-3.5 h-3.5" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>Copy Finished Prompt</span>
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                {/* Friendly Form Fields */}
                <div className="lg:col-span-6 grid grid-cols-1 sm:grid-cols-2 gap-4 content-start">
                  {detectedVariables.map((varName) => {
                    const meta = prompt.variableMeta?.[varName];
                    const friendlyLabel = meta?.label || formatVariableLabel(varName);
                    return (
                      <div key={varName} className="space-y-1.5">
                        <label
                          htmlFor={`var-input-${varName}`}
                          className="flex items-baseline justify-between gap-2 text-xs font-medium text-zinc-700 dark:text-zinc-300"
                        >
                          <span className="truncate">{friendlyLabel}</span>
                          {isAdvanced && (
                            <span className="font-mono text-[10px] text-zinc-400 dark:text-zinc-500 shrink-0">
                              {`{{${varName}}}`}
                            </span>
                          )}
                        </label>
                        <VariableInputWithRecents
                          id={`var-input-${varName}`}
                          varName={friendlyLabel}
                          value={variableValues[varName] ?? ''}
                          recentValues={recentVariableValues[varName] ?? []}
                          placeholder={
                            meta?.placeholder || `Enter ${friendlyLabel.toLowerCase()}…`
                          }
                          allowMultiline
                          inputClassName="w-full rounded-xl border border-zinc-200/90 dark:border-white/[0.1] bg-[#F7F8FA] dark:bg-[#0D0F14] px-3.5 py-2.5 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 focus:outline-none focus:bg-white dark:focus:bg-[#141720] focus:border-indigo-500 transition-colors"
                          onChange={(val) => onChangeVariable(varName, val)}
                          onCommit={(val) => onCommitVariable(varName, val)}
                          onRemoveRecent={(val) => onRemoveRecentVariableValue(varName, val)}
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Live Finished Preview */}
                <div className="lg:col-span-6 flex flex-col">
                  <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-1.5">
                    Ready-to-copy preview
                  </div>
                  <pre className="flex-1 min-h-[140px] max-h-60 overflow-auto rounded-xl border border-zinc-200/80 dark:border-white/[0.08] bg-[#F7F8FA] dark:bg-[#0D0F14] p-4 font-sans text-[13.5px] leading-relaxed whitespace-pre-wrap break-words text-zinc-700 dark:text-zinc-200">
                    {renderedPreview}
                  </pre>
                </div>
              </div>
            </section>
          )}
        </div>
      </div>

      {/* Version History Drawer (Advanced Mode) */}
      <VersionHistoryDrawer
        isOpen={historyOpen}
        prompt={prompt}
        onRestoreVersion={onRestoreVersion}
        onClose={() => setHistoryOpen(false)}
      />
    </div>
  );
}
