import { useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Braces,
  Check,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Code,
  Copy,
  FileCode2,
  GitCompare,
  History,
  Info,
  ListChecks,
  Loader2,
  Minimize2,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Target,
  Wand2,
} from 'lucide-react';
import type {
  CritiqueScorecard,
  ImprovementAction,
  InspectorTab,
  LinterIssue,
  PromptItem,
  PromptVersion,
  TonePreset,
} from '../types/prompt';
import type { RecentVariableValuesMap } from '../utils/storage';
import { VariableInputWithRecents } from './VariableInputWithRecents';

interface RightInspectorProps {
  activeTab: InspectorTab;
  onSelectTab: (tab: InspectorTab) => void;
  prompt: PromptItem;
  detectedVariables: string[];
  variableValues: Record<string, string>;
  recentVariableValues: RecentVariableValuesMap;
  onChangeVariable: (name: string, value: string) => void;
  onCommitVariable: (name: string, value: string) => void;
  onRemoveRecentVariableValue: (name: string, value: string) => void;
  onFillVariableDefaults: () => void;
  onClearVariables: () => void;
  onCopyCompiled: () => void;
  linterIssues: LinterIssue[];
  critique: CritiqueScorecard | null;
  isImproving: boolean;
  activeImproveAction: ImprovementAction | null;
  isCritiquing: boolean;
  aiError: string | null;
  onRunImprovement: (
    action: ImprovementAction,
    options?: {
      tone?: TonePreset;
      customInstruction?: string;
      targetField?: 'user' | 'system';
    }
  ) => void;
  onRunCritique: () => void;
  onAutoFixFromCritique: () => void;
  onRestoreVersion: (version: PromptVersion) => void;
  onCompareVersions: (base: PromptVersion, target: PromptVersion) => void;
}

const TONE_OPTIONS: TonePreset[] = [
  'Technical',
  'Executive',
  'Concise',
  'Socratic',
  'Creative',
  'Strict',
];

function formatRelativeDate(iso: string): string {
  try {
    const date = new Date(iso);
    return date.toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function ScoreRing({ score }: { score: number }) {
  const clamped = Math.max(0, Math.min(10, score));
  const radius = 20;
  const circumference = 2 * Math.PI * radius;
  const offset = circumference - (clamped / 10) * circumference;
  const strokeColor =
    clamped >= 8
      ? 'stroke-emerald-500'
      : clamped >= 6
        ? 'stroke-violet-500'
        : 'stroke-amber-500';

  return (
    <div className="relative w-12 h-12 shrink-0 flex items-center justify-center">
      <svg className="w-12 h-12 -rotate-90" viewBox="0 0 48 48" aria-hidden="true">
        <circle
          cx="24"
          cy="24"
          r={radius}
          fill="none"
          strokeWidth="3.5"
          className="stroke-zinc-200 dark:stroke-white/[0.08]"
        />
        <circle
          cx="24"
          cy="24"
          r={radius}
          fill="none"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={offset}
          className={`${strokeColor} transition-[stroke-dashoffset] duration-500`}
        />
      </svg>
      <span className="absolute text-xs font-mono font-semibold tabular-nums text-zinc-950 dark:text-white">
        {clamped.toFixed(1)}
      </span>
    </div>
  );
}

export function RightInspector({
  activeTab,
  onSelectTab,
  prompt,
  detectedVariables,
  variableValues,
  recentVariableValues,
  onChangeVariable,
  onCommitVariable,
  onRemoveRecentVariableValue,
  onFillVariableDefaults,
  onClearVariables,
  onCopyCompiled,
  linterIssues,
  critique,
  isImproving,
  activeImproveAction,
  isCritiquing,
  aiError,
  onRunImprovement,
  onRunCritique,
  onAutoFixFromCritique,
  onRestoreVersion,
  onCompareVersions,
}: RightInspectorProps) {
  const [tone, setTone] = useState<TonePreset>('Technical');
  const [customInstruction, setCustomInstruction] = useState('');
  const [targetField, setTargetField] = useState<'user' | 'system'>('user');
  const [compareBaseId, setCompareBaseId] = useState<string>('');
  const [compareTargetId, setCompareTargetId] = useState<string>('');

  const effectiveTarget: 'user' | 'system' = prompt.isSplitMode ? targetField : 'user';
  const unfilledVars = detectedVariables.filter((v) => !variableValues[v]?.trim()).length;

  const tabs: Array<{ id: InspectorTab; label: string; count?: number }> = [
    { id: 'improve', label: 'AI Improve' },
    { id: 'variables', label: 'Variables', count: detectedVariables.length },
    { id: 'critique', label: 'Critique', count: linterIssues.length },
    { id: 'history', label: 'History', count: prompt.versions.length },
  ];

  const handleCustomSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customInstruction.trim() || isImproving) return;
    onRunImprovement('custom', {
      customInstruction: customInstruction.trim(),
      targetField: effectiveTarget,
    });
  };

  const handleCompareTrigger = () => {
    const versions = prompt.versions;
    if (versions.length < 2) return;
    const base =
      versions.find((v) => v.id === compareBaseId) ?? versions[versions.length - 2];
    const target =
      versions.find((v) => v.id === compareTargetId) ?? versions[versions.length - 1];
    if (base && target && base.id !== target.id) {
      onCompareVersions(base, target);
    }
  };

  return (
    <aside
      aria-label="Contextual prompt inspector"
      className="w-80 xl:w-[364px] shrink-0 border-l border-zinc-200/80 dark:border-white/[0.06] bg-zinc-50/45 dark:bg-[#0B0B10]/85 flex flex-col min-h-0"
    >
      {/* Inspector Tab Bar with Surgical Luminous Violet Hairline */}
      <div
        role="tablist"
        aria-label="Inspector sections"
        className="h-12 px-2 flex items-stretch gap-0.5 border-b border-zinc-200/80 dark:border-white/[0.06] shrink-0"
      >
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelectTab(tab.id)}
              className={`relative flex-1 inline-flex items-center justify-center gap-1 px-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                active
                  ? 'text-zinc-950 dark:text-white'
                  : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
              }`}
            >
              <span>{tab.label}</span>
              {tab.count !== undefined && tab.count > 0 && (
                <span
                  className={`font-mono tabular-nums text-[10px] ${
                    active ? 'text-violet-600 dark:text-violet-400' : 'text-zinc-400 dark:text-zinc-600'
                  }`}
                >
                  {tab.count}
                </span>
              )}
              {active && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-0 inset-x-2.5 h-[2px] rounded-full bg-violet-600 dark:bg-violet-400 shadow-[0_0_10px_rgba(167,139,250,0.75)]"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Inspector Body */}
      <div className="flex-1 overflow-y-auto p-3.5 space-y-3.5">
        {/* Global AI Error Alert */}
        {aiError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/[0.09] p-3 text-xs text-rose-800 dark:text-rose-200 space-y-1"
          >
            <p className="font-semibold">AI Request Error</p>
            <p className="leading-relaxed opacity-90">{aiError}</p>
          </div>
        )}

        {/* TAB 1: AI IMPROVE — Compact Bento Grid so all actions & Custom Refinement fit above the fold */}
        {activeTab === 'improve' && (
          <div className="space-y-3.5">
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-[13px] font-semibold tracking-[-0.015em] text-zinc-950 dark:text-white">
                  AI Refinement Studio
                </h2>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-snug">
                  Opens in visual diff before replacing.
                </p>
              </div>
              {prompt.isSplitMode && (
                <div
                  role="group"
                  aria-label="Transform target"
                  className="inline-flex items-center p-0.5 rounded-lg border border-zinc-200/90 dark:border-white/[0.08] bg-zinc-100/90 dark:bg-white/[0.03] shrink-0"
                >
                  <button
                    type="button"
                    onClick={() => setTargetField('system')}
                    className={`px-2 py-0.5 rounded-[5px] text-[11px] font-medium transition-all ${
                      targetField === 'system'
                        ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 shadow-xs'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
                    }`}
                  >
                    Sys
                  </button>
                  <button
                    type="button"
                    onClick={() => setTargetField('user')}
                    className={`px-2 py-0.5 rounded-[5px] text-[11px] font-medium transition-all ${
                      targetField === 'user'
                        ? 'bg-zinc-950 text-white dark:bg-white dark:text-zinc-950 shadow-xs'
                        : 'text-zinc-500 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
                    }`}
                  >
                    User
                  </button>
                </div>
              )}
            </div>

            {/* 2-Column Bento Action Grid */}
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  {
                    action: 'enhance' as const,
                    label: 'Enhance',
                    title: 'Enhance & Optimize',
                    desc: 'Clarity & precision',
                    icon: Wand2,
                    iconClass: 'text-violet-600 dark:text-violet-400',
                  },
                  {
                    action: 'system_prompt' as const,
                    label: 'System Prompt',
                    title: 'Convert to System Prompt',
                    desc: 'Role, rules & schema',
                    icon: ShieldCheck,
                    iconClass: 'text-indigo-600 dark:text-indigo-400',
                  },
                  {
                    action: 'shorten' as const,
                    label: 'Compress',
                    title: 'Shorten & Compress',
                    desc: 'Cut 30–50% tokens',
                    icon: Minimize2,
                    iconClass: 'text-sky-600 dark:text-sky-400',
                  },
                  {
                    action: 'make_specific' as const,
                    label: 'Make Specific',
                    title: 'Make Specific',
                    desc: 'Guardrails & edges',
                    icon: Target,
                    iconClass: 'text-amber-600 dark:text-amber-400',
                  },
                  {
                    action: 'few_shot' as const,
                    label: 'Few-Shot',
                    title: 'Add Examples (Few-Shot)',
                    desc: '2–3 crisp examples',
                    icon: ListChecks,
                    iconClass: 'text-teal-600 dark:text-teal-400',
                  },
                  {
                    action: 'chain_of_thought' as const,
                    label: 'Reasoning',
                    title: 'Add Chain-of-Thought',
                    desc: 'Step-by-step logic',
                    icon: Sparkles,
                    iconClass: 'text-fuchsia-600 dark:text-fuchsia-400',
                  },
                ] as const
              ).map((item) => {
                const Icon = item.icon;
                const loadingThis = isImproving && activeImproveAction === item.action;
                return (
                  <button
                    key={item.action}
                    type="button"
                    disabled={isImproving}
                    title={item.title}
                    aria-label={item.title}
                    onClick={() =>
                      onRunImprovement(item.action, { targetField: effectiveTarget })
                    }
                    className="group flex flex-col justify-between p-2.5 rounded-xl border border-zinc-200/85 dark:border-white/[0.07] bg-white dark:bg-[#111118] hover:border-violet-500/45 dark:hover:border-violet-400/40 hover:-translate-y-[1px] hover:shadow-[0_10px_24px_-14px_rgba(139,92,246,0.45)] disabled:opacity-50 transition-all duration-150 text-left surface-specular"
                  >
                    <div className="flex items-center justify-between w-full mb-2">
                      <span className="w-6 h-6 rounded-md bg-zinc-100/90 dark:bg-white/[0.045] flex items-center justify-center">
                        {loadingThis ? (
                          <Loader2 className={`w-3.5 h-3.5 animate-spin ${item.iconClass}`} />
                        ) : (
                          <Icon className={`w-3.5 h-3.5 ${item.iconClass}`} />
                        )}
                      </span>
                      <ChevronRight className="w-3 h-3 text-zinc-300 dark:text-zinc-700 group-hover:text-violet-500 dark:group-hover:text-violet-400 group-hover:translate-x-0.5 transition-all" />
                    </div>
                    <div>
                      <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 leading-tight">
                        {item.label}
                      </div>
                      <div className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug mt-0.5 truncate">
                        {item.desc}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Critique & Score Spotlight Row */}
            <button
              type="button"
              disabled={isCritiquing || isImproving}
              onClick={() => {
                onSelectTab('critique');
                onRunCritique();
              }}
              className="group w-full flex items-center gap-2.5 p-2.5 rounded-xl border border-zinc-200/85 dark:border-white/[0.075] bg-white dark:bg-[#111118] hover:border-emerald-500/45 dark:hover:border-emerald-400/40 hover:shadow-[0_10px_24px_-14px_rgba(16,185,129,0.4)] disabled:opacity-50 transition-all duration-150 text-left surface-specular"
            >
              <div className="w-7 h-7 rounded-lg flex items-center justify-center shrink-0 bg-emerald-500/12 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400">
                {isCritiquing ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <ClipboardCheck className="w-3.5 h-3.5" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="text-xs font-semibold text-zinc-950 dark:text-zinc-100 group-hover:text-emerald-700 dark:group-hover:text-emerald-300 transition-colors">
                  Critique & Score (1–10)
                </div>
                <div className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-snug truncate">
                  5-dimension scorecard + 1-click Auto-Fix
                </div>
              </div>
              <ChevronRight className="w-3.5 h-3.5 text-zinc-300 dark:text-zinc-600 group-hover:text-emerald-500 dark:group-hover:text-emerald-400 group-hover:translate-x-0.5 transition-all shrink-0" />
            </button>

            {/* Structure as XML / Markdown */}
            <div className="pt-3 border-t border-zinc-200/75 dark:border-white/[0.06] space-y-2">
              <div className="text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                Structure Format
              </div>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isImproving}
                  onClick={() =>
                    onRunImprovement('structure_xml', { targetField: effectiveTarget })
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg btn-glass text-xs font-medium text-zinc-800 dark:text-zinc-200 disabled:opacity-50"
                >
                  {isImproving && activeImproveAction === 'structure_xml' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Code className="w-3.5 h-3.5 text-emerald-500" />
                  )}
                  <span>XML Tags</span>
                </button>
                <button
                  type="button"
                  disabled={isImproving}
                  onClick={() =>
                    onRunImprovement('structure_markdown', { targetField: effectiveTarget })
                  }
                  className="inline-flex items-center justify-center gap-1.5 px-2.5 py-2 rounded-lg btn-glass text-xs font-medium text-zinc-800 dark:text-zinc-200 disabled:opacity-50"
                >
                  {isImproving && activeImproveAction === 'structure_markdown' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <FileCode2 className="w-3.5 h-3.5 text-violet-500" />
                  )}
                  <span>Markdown</span>
                </button>
              </div>
            </div>

            {/* Adjust Tone / Audience */}
            <div className="pt-3 border-t border-zinc-200/75 dark:border-white/[0.06] space-y-2">
              <label
                htmlFor="tone-preset-select"
                className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
              >
                Adjust Tone / Audience
              </label>
              <div className="flex items-center gap-2">
                <select
                  id="tone-preset-select"
                  value={tone}
                  onChange={(e) => setTone(e.target.value as TonePreset)}
                  className="flex-1 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] px-2.5 py-1.5 text-xs text-zinc-800 dark:text-zinc-200 focus:outline-none focus:border-violet-500"
                >
                  {TONE_OPTIONS.map((t) => (
                    <option key={t} value={t} className="bg-white dark:bg-[#14141B]">
                      {t}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  disabled={isImproving}
                  onClick={() =>
                    onRunImprovement('adjust_tone', {
                      tone,
                      targetField: effectiveTarget,
                    })
                  }
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg btn-glass text-xs font-medium text-zinc-800 dark:text-zinc-100 disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  <SlidersHorizontal className="w-3.5 h-3.5 text-zinc-500 dark:text-zinc-400" />
                  <span>Apply</span>
                </button>
              </div>
            </div>

            {/* Custom Refinement Input */}
            <form
              onSubmit={handleCustomSubmit}
              className="pt-3 border-t border-zinc-200/75 dark:border-white/[0.06] space-y-2"
            >
              <label
                htmlFor="custom-refinement-input"
                className="block text-[11px] font-medium text-zinc-500 dark:text-zinc-400"
              >
                Custom Refinement
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="custom-refinement-input"
                  type="text"
                  value={customInstruction}
                  onChange={(e) => setCustomInstruction(e.target.value)}
                  placeholder='e.g. "Force strict JSON output"'
                  className="flex-1 min-w-0 rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-white dark:bg-[#111118] px-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400 dark:placeholder:text-zinc-600 focus:outline-none focus:border-violet-500"
                />
                <button
                  type="submit"
                  disabled={isImproving || !customInstruction.trim()}
                  aria-label="Run custom refinement"
                  className="p-2 rounded-lg btn-accent-violet text-white disabled:opacity-35 shrink-0"
                >
                  {isImproving && activeImproveAction === 'custom' ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ArrowRight className="w-3.5 h-3.5" />
                  )}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* TAB 2: VARIABLES */}
        {activeTab === 'variables' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="text-[13px] font-semibold tracking-[-0.015em] text-zinc-950 dark:text-white">
                  Dynamic Variable Injector
                </h2>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5">
                  {detectedVariables.length === 0
                    ? 'Add {{variable_name}} placeholders to your prompt.'
                    : `${detectedVariables.length - unfilledVars} of ${detectedVariables.length} variables filled`}
                </p>
              </div>
              {detectedVariables.length > 0 && (
                <div className="flex items-center gap-2.5 text-[11px]">
                  {prompt.variableDefaults &&
                    Object.keys(prompt.variableDefaults).length > 0 && (
                      <button
                        type="button"
                        onClick={onFillVariableDefaults}
                        className="font-medium text-violet-600 dark:text-violet-400 hover:underline"
                      >
                        Fill examples
                      </button>
                    )}
                  <button
                    type="button"
                    onClick={onClearVariables}
                    className="text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors"
                  >
                    Clear
                  </button>
                </div>
              )}
            </div>

            {detectedVariables.length === 0 ? (
              <div className="rounded-xl border border-dashed border-zinc-300 dark:border-white/[0.1] bg-white/60 dark:bg-white/[0.015] p-6 text-center space-y-2">
                <Braces className="w-5 h-5 text-zinc-400 mx-auto" />
                <p className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
                  No variables detected
                </p>
                <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  Type placeholders like <code className="font-mono text-violet-600 dark:text-violet-400">{'{{audience}}'}</code> or{' '}
                  <code className="font-mono text-violet-600 dark:text-violet-400">{'{{code_diff}}'}</code> in the editor to generate live inputs here.
                </p>
              </div>
            ) : (
              <>
                <div className="space-y-3">
                  {detectedVariables.map((varName) => {
                    const val = variableValues[varName] ?? '';
                    const recents = recentVariableValues[varName] ?? [];
                    const meta = prompt.variableMeta?.[varName];
                    return (
                      <div key={varName} className="space-y-1.5">
                        <label
                          htmlFor={`var-input-${varName}`}
                          title={meta?.label}
                          className="flex items-center justify-between text-xs gap-2"
                        >
                          <span className="min-w-0 truncate">
                            <span className="font-mono text-violet-700 dark:text-violet-300 font-medium">
                              {`{{${varName}}}`}
                            </span>
                            {meta?.label && (
                              <span className="ml-1.5 text-[11px] text-zinc-500 dark:text-zinc-400">
                                {meta.label}
                              </span>
                            )}
                          </span>
                          <span className="inline-flex items-center gap-2 shrink-0">
                            {recents.length > 0 && (
                              <span className="text-[10px] text-zinc-400 dark:text-zinc-500 font-mono tabular-nums">
                                {recents.length} recent
                              </span>
                            )}
                            <span
                              className={`text-[10px] font-medium ${
                                val.trim()
                                  ? 'text-emerald-600 dark:text-emerald-400'
                                  : 'text-zinc-400 dark:text-zinc-500'
                              }`}
                            >
                              {val.trim() ? 'Filled' : 'Empty'}
                            </span>
                          </span>
                        </label>
                        <VariableInputWithRecents
                          id={`var-input-${varName}`}
                          varName={varName}
                          value={val}
                          recentValues={recents}
                          placeholder={meta?.placeholder}
                          allowMultiline
                          onChange={(next) => onChangeVariable(varName, next)}
                          onCommit={(committed) => onCommitVariable(varName, committed)}
                          onRemoveRecent={(item) => onRemoveRecentVariableValue(varName, item)}
                        />
                      </div>
                    );
                  })}
                </div>

                <button
                  type="button"
                  onClick={onCopyCompiled}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg btn-primary-platinum text-xs font-semibold"
                >
                  <Copy className="w-3.5 h-3.5" />
                  <span>Copy Compiled Prompt</span>
                </button>
              </>
            )}
          </div>
        )}

        {/* TAB 3: CRITIQUE & LINTER */}
        {activeTab === 'critique' && (
          <div className="space-y-5">
            {/* AI Scorecard Section */}
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <h2 className="text-[13px] font-semibold tracking-[-0.015em] text-zinc-950 dark:text-white">
                  AI Quality Scorecard
                </h2>
                <button
                  type="button"
                  disabled={isCritiquing || isImproving}
                  onClick={onRunCritique}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg btn-primary-platinum text-xs font-semibold disabled:opacity-50 whitespace-nowrap shrink-0"
                >
                  {isCritiquing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <ClipboardCheck className="w-3.5 h-3.5" />
                  )}
                  <span>{isCritiquing ? 'Scoring…' : critique ? 'Re-Score' : 'Critique & Score'}</span>
                </button>
              </div>

              {isCritiquing && !critique && (
                <div className="space-y-3 p-4 rounded-xl border border-zinc-200 dark:border-white/[0.07] bg-white dark:bg-[#111118] animate-pulse">
                  <div className="flex items-center gap-3">
                    <div className="w-12 h-12 rounded-full bg-zinc-200 dark:bg-white/[0.08]" />
                    <div className="space-y-2 flex-1">
                      <div className="h-3.5 w-1/2 rounded bg-zinc-200 dark:bg-white/[0.08]" />
                      <div className="h-2.5 w-3/4 rounded bg-zinc-200 dark:bg-white/[0.06]" />
                    </div>
                  </div>
                  <div className="h-2 w-full rounded bg-zinc-200 dark:bg-white/[0.08]" />
                  <div className="h-2 w-5/6 rounded bg-zinc-200 dark:bg-white/[0.08]" />
                  <div className="h-2 w-4/5 rounded bg-zinc-200 dark:bg-white/[0.08]" />
                </div>
              )}

              {critique ? (
                <div className="space-y-4 rounded-xl border border-zinc-200/85 dark:border-white/[0.08] bg-white dark:bg-[#111118] p-4 surface-specular">
                  <div className="flex items-center gap-3.5">
                    <ScoreRing score={critique.overallScore} />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-zinc-950 dark:text-white">
                        Overall Quality Score
                      </div>
                      <div className="text-[11px] font-mono tabular-nums text-zinc-500 dark:text-zinc-400 mt-0.5">
                        {critique.overallScore.toFixed(1)} / 10.0
                        {critique.model ? ` · ${critique.model}` : ''}
                      </div>
                    </div>
                  </div>

                  {/* 5 Dimension Score Bars */}
                  <div className="space-y-2.5">
                    {(
                      [
                        ['Clarity', critique.dimensions.clarity],
                        ['Specificity', critique.dimensions.specificity],
                        ['Context', critique.dimensions.context],
                        ['Constraints', critique.dimensions.constraints],
                        ['Output Format', critique.dimensions.outputFormat],
                      ] as const
                    ).map(([label, score]) => {
                      const barColor =
                        score >= 8
                          ? 'bg-emerald-500'
                          : score >= 6
                            ? 'bg-violet-500'
                            : 'bg-amber-500';
                      return (
                        <div key={label} className="space-y-1">
                          <div className="flex items-center justify-between text-[11px]">
                            <span className="text-zinc-600 dark:text-zinc-300">{label}</span>
                            <span className="font-mono tabular-nums text-zinc-800 dark:text-zinc-200 font-medium">
                              {score}/10
                            </span>
                          </div>
                          <div className="h-1.5 w-full rounded-full bg-zinc-200/90 dark:bg-white/[0.07] overflow-hidden">
                            <div
                              className={`h-full rounded-full ${barColor} transition-all duration-300`}
                              style={{ width: `${score * 10}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <p className="text-xs text-zinc-600 dark:text-zinc-300 leading-relaxed">
                    {critique.summary}
                  </p>

                  {critique.strengths.length > 0 && (
                    <div className="space-y-1.5">
                      <h3 className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-400">
                        Strengths
                      </h3>
                      <ul className="space-y-1 text-xs text-zinc-600 dark:text-zinc-300">
                        {critique.strengths.map((s, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <Check className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
                            <span>{s}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {critique.recommendations.length > 0 && (
                    <div className="space-y-1.5">
                      <h3 className="text-[11px] font-semibold text-amber-700 dark:text-amber-400">
                        Recommendations
                      </h3>
                      <ul className="space-y-1.5 text-xs text-zinc-600 dark:text-zinc-300 list-disc pl-4">
                        {critique.recommendations.map((rec, idx) => (
                          <li key={idx} className="leading-snug">
                            {rec}
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={isImproving}
                    onClick={onAutoFixFromCritique}
                    className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg btn-accent-violet text-white text-xs font-medium disabled:opacity-50"
                  >
                    {isImproving && activeImproveAction === 'auto_fix' ? (
                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    ) : (
                      <Wand2 className="w-3.5 h-3.5" />
                    )}
                    <span>Auto-Fix All Issues</span>
                  </button>
                </div>
              ) : (
                !isCritiquing && (
                  <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed">
                    Run AI Critique & Score to benchmark Clarity, Specificity, Context, Constraints, and Output Format on a 1–10 scale.
                  </p>
                )
              )}
            </div>

            {/* Instant Offline Linter Section */}
            <div className="pt-4 border-t border-zinc-200/75 dark:border-white/[0.06] space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                  Instant Offline Linter
                </h3>
                <span className="text-[11px] font-mono tabular-nums text-zinc-400">
                  {linterIssues.length} {linterIssues.length === 1 ? 'note' : 'notes'}
                </span>
              </div>

              {linterIssues.length === 0 ? (
                <div className="flex items-center gap-2 text-xs text-emerald-700 dark:text-emerald-400 py-1">
                  <CheckCircle2 className="w-4 h-4 shrink-0" />
                  <span>All offline checks pass.</span>
                </div>
              ) : (
                <div className="space-y-2">
                  {linterIssues.map((issue) => (
                    <div
                      key={issue.id}
                      className="p-3 rounded-xl border border-zinc-200/85 dark:border-white/[0.07] bg-white dark:bg-[#111118] space-y-1"
                    >
                      <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-900 dark:text-zinc-100">
                        {issue.severity === 'warning' || issue.severity === 'error' ? (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                        ) : (
                          <Info className="w-3.5 h-3.5 text-violet-500 shrink-0" />
                        )}
                        <span>{issue.title}</span>
                      </div>
                      <p className="text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
                        {issue.detail}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: VERSION HISTORY */}
        {activeTab === 'history' && (
          <div className="space-y-4">
            <div>
              <h2 className="text-[13px] font-semibold tracking-[-0.015em] text-zinc-950 dark:text-white">
                Version History
              </h2>
              <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                Snapshots are recorded automatically on manual save and accepted AI improvements.
              </p>
            </div>

            {/* Compare any two versions */}
            {prompt.versions.length >= 2 && (
              <div className="p-3.5 rounded-xl border border-zinc-200/85 dark:border-white/[0.08] bg-white dark:bg-[#111118] space-y-2.5 surface-specular">
                <div className="text-[11px] font-medium text-zinc-600 dark:text-zinc-300">
                  Compare Any Two Versions
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <select
                    aria-label="Base version to compare"
                    value={compareBaseId || prompt.versions[prompt.versions.length - 2].id}
                    onChange={(e) => setCompareBaseId(e.target.value)}
                    className="rounded-lg border border-zinc-200 dark:border-white/[0.09] bg-zinc-50 dark:bg-[#0D0D13] px-2.5 py-1.5 text-xs text-zinc-800 dark:text-zinc-200"
                  >
                    {prompt.versions.map((v) => (
                      <option key={v.id} value={v.id}>
                        v{v.versionNumber}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Target version to compare"
                    value={compareTargetId || prompt.versions[prompt.versions.length - 1].id}
                    onChange={(e) => setCompareTargetId(e.target.value)}
                    className="rounded-lg border border-zinc-200 dark:border-white/[0.09] bg-zinc-50 dark:bg-[#0D0D13] px-2.5 py-1.5 text-xs text-zinc-800 dark:text-zinc-200"
                  >
                    {prompt.versions.map((v) => (
                      <option key={v.id} value={v.id}>
                        v{v.versionNumber}
                      </option>
                    ))}
                  </select>
                </div>
                <button
                  type="button"
                  onClick={handleCompareTrigger}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg btn-glass text-xs font-medium text-zinc-800 dark:text-zinc-100"
                >
                  <GitCompare className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400" />
                  <span>Open Diff View</span>
                </button>
              </div>
            )}

            {/* Version Timeline */}
            {prompt.versions.length === 0 ? (
              <div className="text-center py-8 space-y-1.5">
                <History className="w-5 h-5 text-zinc-400 mx-auto" />
                <p className="text-xs text-zinc-500">No snapshots yet. Click Save Snapshot.</p>
              </div>
            ) : (
              <div className="space-y-2.5">
                {[...prompt.versions].reverse().map((ver, idx) => {
                  const isLatest = idx === 0;
                  return (
                    <div
                      key={ver.id}
                      className={`p-3.5 rounded-xl border transition-colors space-y-2 surface-specular ${
                        isLatest
                          ? 'border-violet-500/30 bg-violet-500/[0.04] dark:bg-violet-500/[0.06]'
                          : 'border-zinc-200/85 dark:border-white/[0.07] bg-white dark:bg-[#111118]'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="font-mono text-xs font-semibold text-violet-600 dark:text-violet-400">
                              v{ver.versionNumber}
                            </span>
                            <span className="text-xs font-medium text-zinc-900 dark:text-zinc-100 truncate">
                              {ver.label}
                            </span>
                          </div>
                          <div className="text-[11px] text-zinc-500 dark:text-zinc-500 mt-0.5 font-mono tabular-nums">
                            {formatRelativeDate(ver.createdAt)}
                            {isLatest ? ' · Latest' : ''}
                          </div>
                        </div>

                        {!isLatest && (
                          <button
                            type="button"
                            onClick={() => onRestoreVersion(ver)}
                            aria-label={`Restore version ${ver.versionNumber}`}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-md btn-glass text-[11px] font-medium text-zinc-700 dark:text-zinc-300 shrink-0"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>Restore</span>
                          </button>
                        )}
                      </div>

                      <p className="text-[11px] font-mono text-zinc-500 dark:text-zinc-400 line-clamp-2 leading-relaxed">
                        {ver.userPrompt || ver.systemPrompt}
                      </p>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </aside>
  );
}
