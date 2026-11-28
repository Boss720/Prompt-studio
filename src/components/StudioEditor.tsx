import { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  ChevronDown,
  Code2,
  Copy,
  Eye,
  Info,
  Play,
  Save,
  SplitSquareVertical,
  Square,
  Star,
  Tag,
  X,
} from 'lucide-react';
import type {
  FolderItem,
  LinterIssue,
  PendingImprovement,
  PromptCategory,
  PromptItem,
  PromptVersion,
} from '../types/prompt';
import { PROMPT_CATEGORIES } from '../types/prompt';
import {
  compileTemplate,
  formatPromptForCopy,
  getPromptMetrics,
  type CopyExportFormat,
} from '../utils/templateEngine';
import { SyntaxPromptArea } from './SyntaxPromptArea';
import { DiffViewer } from './DiffViewer';

interface StudioEditorProps {
  prompt: PromptItem;
  folders: FolderItem[];
  variableValues: Record<string, string>;
  linterIssues: LinterIssue[];
  monospace: boolean;
  hasUnsavedChanges: boolean;
  pendingImprovement: PendingImprovement | null;
  versionCompare: { base: PromptVersion; target: PromptVersion } | null;
  isIteratingImprovement: boolean;
  onUpdatePrompt: (patch: Partial<PromptItem>) => void;
  onSaveSnapshot: () => void;
  onToggleMonospace: () => void;
  onCopySuccess: (label: string) => void;
  onOpenInPlayground: () => void;
  onSelectInspectorTab: (tab: 'improve' | 'variables' | 'critique' | 'history') => void;
  onAcceptImprovement: () => void;
  onSaveImprovementAsVariation: () => void;
  onIterateImprovement: () => void;
  onDiscardImprovement: () => void;
  onCloseVersionCompare: () => void;
  onRestoreComparedVersion: (version: PromptVersion) => void;
}

export function StudioEditor({
  prompt,
  folders,
  variableValues,
  linterIssues,
  monospace,
  hasUnsavedChanges,
  pendingImprovement,
  versionCompare,
  isIteratingImprovement,
  onUpdatePrompt,
  onSaveSnapshot,
  onToggleMonospace,
  onCopySuccess,
  onOpenInPlayground,
  onSelectInspectorTab,
  onAcceptImprovement,
  onSaveImprovementAsVariation,
  onIterateImprovement,
  onDiscardImprovement,
  onCloseVersionCompare,
  onRestoreComparedVersion,
}: StudioEditorProps) {
  const [editorTab, setEditorTab] = useState<'edit' | 'preview'>('edit');
  const [copyMenuOpen, setCopyMenuOpen] = useState(false);
  const [tagDraft, setTagDraft] = useState('');
  const [addingTag, setAddingTag] = useState(false);
  const [copiedQuick, setCopiedQuick] = useState(false);
  const copyMenuRef = useRef<HTMLDivElement>(null);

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

  const compiledSystem = useMemo(
    () => compileTemplate(prompt.systemPrompt, variableValues),
    [prompt.systemPrompt, variableValues]
  );

  const compiledUser = useMemo(
    () => compileTemplate(prompt.userPrompt, variableValues),
    [prompt.userPrompt, variableValues]
  );

  const handleCopyFormat = (format: CopyExportFormat, compiled = false) => {
    const text = formatPromptForCopy(
      prompt,
      format,
      compiled ? variableValues : undefined
    );
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopyMenuOpen(false);
    setCopiedQuick(true);
    setTimeout(() => setCopiedQuick(false), 1500);
    const labelMap: Record<CopyExportFormat, string> = {
      raw: compiled ? 'Compiled prompt copied' : 'Raw prompt copied',
      markdown: 'Copied as Markdown',
      api_json: 'Copied as API JSON',
    };
    onCopySuccess(labelMap[format]);
  };

  const handleAddTag = () => {
    const cleaned = tagDraft.trim().toLowerCase().replace(/[^a-z0-9-_]/g, '');
    if (cleaned && !prompt.tags.includes(cleaned)) {
      onUpdatePrompt({ tags: [...prompt.tags, cleaned] });
    }
    setTagDraft('');
    setAddingTag(false);
  };

  const handleRemoveTag = (tag: string) => {
    onUpdatePrompt({ tags: prompt.tags.filter((t) => t !== tag) });
  };

  // If viewing a pending AI improvement diff
  if (pendingImprovement) {
    const origCombined =
      pendingImprovement.targetField === 'system'
        ? pendingImprovement.originalSystem
        : pendingImprovement.originalUser;
    const modCombined =
      pendingImprovement.targetField === 'system'
        ? pendingImprovement.improvedSystem
        : pendingImprovement.improvedUser;

    return (
      <DiffViewer
        title={`AI Refinement · ${pendingImprovement.actionLabel}`}
        subtitle={
          pendingImprovement.model
            ? `Generated with ${pendingImprovement.model}${
                pendingImprovement.latencyMs ? ` in ${(pendingImprovement.latencyMs / 1000).toFixed(2)}s` : ''
              }`
            : undefined
        }
        originalLabel="Original"
        modifiedLabel="Improved"
        originalText={origCombined}
        modifiedText={modCombined}
        mode="improvement"
        isIterating={isIteratingImprovement}
        onAccept={onAcceptImprovement}
        onSaveAsVariation={onSaveImprovementAsVariation}
        onIterateFurther={onIterateImprovement}
        onDiscard={onDiscardImprovement}
      />
    );
  }

  // If comparing two versions from Version History
  if (versionCompare) {
    const formatVer = (v: PromptVersion) =>
      v.isSplitMode && v.systemPrompt.trim()
        ? `[SYSTEM]\n${v.systemPrompt}\n\n[USER]\n${v.userPrompt}`
        : v.userPrompt;

    return (
      <DiffViewer
        title={`Version Comparison · v${versionCompare.base.versionNumber} vs v${versionCompare.target.versionNumber}`}
        subtitle={`${versionCompare.base.label} → ${versionCompare.target.label}`}
        originalLabel={`v${versionCompare.base.versionNumber} (${versionCompare.base.label})`}
        modifiedLabel={`v${versionCompare.target.versionNumber} (${versionCompare.target.label})`}
        originalText={formatVer(versionCompare.base)}
        modifiedText={formatVer(versionCompare.target)}
        mode="version_compare"
        onRestoreVersion={() => onRestoreComparedVersion(versionCompare.base)}
        onDiscard={onCloseVersionCompare}
      />
    );
  }

  const filledCount = metrics.variableCount - metrics.unfilledCount;

  return (
    <div className="flex flex-col h-full min-w-0 studio-canvas">
      {/* Top Document Metadata Header */}
      <header className="px-5 py-3 border-b border-zinc-200/80 dark:border-white/[0.06] bg-white/80 dark:bg-white/[0.015] backdrop-blur-md">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 min-w-0 flex-1">
            <button
              type="button"
              onClick={() => onUpdatePrompt({ isFavorite: !prompt.isFavorite })}
              aria-label={prompt.isFavorite ? 'Remove from favorites' : 'Pin to favorites'}
              className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors shrink-0"
            >
              <Star
                className={`w-4 h-4 transition-transform duration-150 ${
                  prompt.isFavorite
                    ? 'text-amber-500 fill-amber-500 scale-105'
                    : 'text-zinc-400 dark:text-zinc-500'
                }`}
              />
            </button>
            <input
              type="text"
              aria-label="Prompt title"
              value={prompt.title}
              onChange={(e) => onUpdatePrompt({ title: e.target.value })}
              placeholder="Untitled Prompt"
              className="w-full min-w-0 bg-transparent text-[15.5px] font-semibold tracking-[-0.02em] text-zinc-950 dark:text-white placeholder:text-zinc-400 focus:outline-none focus:ring-0 truncate"
            />
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onOpenInPlayground}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg btn-glass text-xs font-medium text-zinc-800 dark:text-zinc-100 whitespace-nowrap shrink-0"
            >
              <Play className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400" />
              <span>Test Run</span>
            </button>

            <button
              type="button"
              onClick={onSaveSnapshot}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg btn-primary-platinum text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Save className="w-3.5 h-3.5" />
              <span>{hasUnsavedChanges ? 'Save Snapshot' : 'Saved'}</span>
            </button>
          </div>
        </div>

        {/* Quiet Metadata & Organization Row */}
        <div className="mt-2 pl-1 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-zinc-500 dark:text-zinc-400">
          <label className="inline-flex items-center gap-1.5">
            <span className="sr-only">Category</span>
            <select
              aria-label="Prompt category"
              value={prompt.category}
              onChange={(e) => onUpdatePrompt({ category: e.target.value as PromptCategory })}
              className="bg-transparent text-xs text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white focus:outline-none cursor-pointer transition-colors"
            >
              {PROMPT_CATEGORIES.map((cat) => (
                <option key={cat} value={cat} className="bg-white dark:bg-[#141419]">
                  {cat}
                </option>
              ))}
            </select>
          </label>

          <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">·</span>

          <label className="inline-flex items-center gap-1.5">
            <span className="sr-only">Folder</span>
            <select
              aria-label="Prompt folder"
              value={prompt.folderId ?? ''}
              onChange={(e) =>
                onUpdatePrompt({ folderId: e.target.value ? e.target.value : null })
              }
              className="bg-transparent text-xs text-zinc-600 dark:text-zinc-300 hover:text-zinc-950 dark:hover:text-white focus:outline-none cursor-pointer transition-colors"
            >
              <option value="" className="bg-white dark:bg-[#141419]">
                Unfiled
              </option>
              {folders.map((f) => (
                <option key={f.id} value={f.id} className="bg-white dark:bg-[#141419]">
                  {f.name}
                </option>
              ))}
            </select>
          </label>

          <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">·</span>

          <div className="flex flex-wrap items-center gap-2.5">
            {prompt.tags.map((tag) => (
              <span
                key={tag}
                className="inline-flex items-center gap-1 text-xs text-zinc-500 dark:text-zinc-400"
              >
                <span className="hover:text-zinc-900 dark:hover:text-zinc-200 transition-colors">
                  #{tag}
                </span>
                <button
                  type="button"
                  onClick={() => handleRemoveTag(tag)}
                  aria-label={`Remove tag ${tag}`}
                  className="text-zinc-400 hover:text-zinc-800 dark:hover:text-zinc-200 transition-colors"
                >
                  <X className="w-3 h-3" />
                </button>
              </span>
            ))}

            {addingTag ? (
              <input
                type="text"
                aria-label="New tag name"
                autoFocus
                value={tagDraft}
                onChange={(e) => setTagDraft(e.target.value)}
                onBlur={handleAddTag}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') handleAddTag();
                  if (e.key === 'Escape') {
                    setTagDraft('');
                    setAddingTag(false);
                  }
                }}
                placeholder="tag-name"
                className="w-24 px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-zinc-900 border border-violet-500/60 text-xs text-zinc-900 dark:text-zinc-100 focus:outline-none"
              />
            ) : (
              <button
                type="button"
                onClick={() => setAddingTag(true)}
                className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-violet-600 dark:hover:text-violet-300 transition-colors"
              >
                <Tag className="w-3 h-3" />
                <span>Add tag</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Secondary Editor Mode Toolbar */}
      <div className="px-5 py-2 border-b border-zinc-200/75 dark:border-white/[0.05] bg-zinc-50/60 dark:bg-white/[0.01] flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          {/* Edit vs Compiled Preview */}
          <div
            role="tablist"
            aria-label="Editor view mode"
            className="inline-flex items-center p-0.5 rounded-lg border border-zinc-200/90 dark:border-white/[0.07] bg-zinc-100/90 dark:bg-white/[0.03]"
          >
            <button
              type="button"
              role="tab"
              aria-selected={editorTab === 'edit'}
              onClick={() => setEditorTab('edit')}
              className={`px-2.5 py-1 rounded-[6px] text-xs font-medium transition-all duration-150 whitespace-nowrap shrink-0 ${
                editorTab === 'edit'
                  ? 'bg-white dark:bg-white/[0.11] text-zinc-950 dark:text-white shadow-xs dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
              }`}
            >
              Editor
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={editorTab === 'preview'}
              onClick={() => setEditorTab('preview')}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-xs font-medium transition-all duration-150 whitespace-nowrap shrink-0 ${
                editorTab === 'preview'
                  ? 'bg-white dark:bg-white/[0.11] text-zinc-950 dark:text-white shadow-xs dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Compiled Preview</span>
            </button>
          </div>

          {/* Single vs Split System + User Mode */}
          <div
            role="group"
            aria-label="Prompt structure mode"
            className="inline-flex items-center p-0.5 rounded-lg border border-zinc-200/90 dark:border-white/[0.07] bg-zinc-100/90 dark:bg-white/[0.03]"
          >
            <button
              type="button"
              onClick={() => onUpdatePrompt({ isSplitMode: false })}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-xs font-medium transition-all duration-150 whitespace-nowrap shrink-0 ${
                !prompt.isSplitMode
                  ? 'bg-white dark:bg-white/[0.11] text-zinc-950 dark:text-white shadow-xs dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
              }`}
            >
              <Square className="w-3 h-3" />
              <span>Single</span>
            </button>
            <button
              type="button"
              onClick={() => onUpdatePrompt({ isSplitMode: true, type: 'system' })}
              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-[6px] text-xs font-medium transition-all duration-150 whitespace-nowrap shrink-0 ${
                prompt.isSplitMode
                  ? 'bg-white dark:bg-white/[0.11] text-zinc-950 dark:text-white shadow-xs dark:shadow-[inset_0_1px_0_rgba(255,255,255,0.12)]'
                  : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
              }`}
            >
              <SplitSquareVertical className="w-3 h-3" />
              <span>System + User</span>
            </button>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onToggleMonospace}
            aria-pressed={monospace}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border text-xs font-medium transition-all duration-150 whitespace-nowrap shrink-0 ${
              monospace
                ? 'border-violet-500/35 bg-violet-500/10 text-violet-700 dark:text-violet-300 shadow-[inset_0_1px_0_rgba(167,139,250,0.15)]'
                : 'border-zinc-200 dark:border-white/[0.08] text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-200'
            }`}
          >
            <Code2 className="w-3.5 h-3.5" />
            <span>Mono</span>
          </button>

          {editorTab === 'preview' && (
            <button
              type="button"
              onClick={() => handleCopyFormat('raw', true)}
              className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg btn-primary-platinum text-xs font-semibold whitespace-nowrap shrink-0"
            >
              <Copy className="w-3.5 h-3.5" />
              <span>Copy Compiled Prompt</span>
            </button>
          )}
        </div>
      </div>

      {/* Center Editor or Compiled Preview Canvas */}
      <div className="flex-1 min-h-0 flex flex-col overflow-hidden">
        {editorTab === 'edit' ? (
          prompt.isSplitMode ? (
            <div className="flex-1 min-h-0 flex flex-col p-4 gap-3.5 overflow-hidden">
              {/* System Prompt Chamber */}
              <div className="flex-1 min-h-0 flex flex-col rounded-xl border border-zinc-200/85 dark:border-white/[0.075] bg-white dark:bg-[#0E0E14] overflow-hidden surface-specular editor-chamber">
                <div className="px-4 py-2 flex items-center justify-between border-b border-zinc-100 dark:border-white/[0.05] bg-zinc-50/75 dark:bg-white/[0.02] text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  <span className="flex items-center gap-2">
                    <span className="text-emerald-600 dark:text-emerald-400 font-semibold">System Prompt</span>
                    <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">·</span>
                    <span>Role, Rules & Output Contract</span>
                  </span>
                  <span className="font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                    {prompt.systemPrompt.length.toLocaleString()} chars
                  </span>
                </div>
                <div className="flex-1 min-h-0">
                  <SyntaxPromptArea
                    id="system-prompt-editor"
                    ariaLabel="System prompt editor"
                    value={prompt.systemPrompt}
                    onChange={(val) => onUpdatePrompt({ systemPrompt: val })}
                    placeholder="Define the assistant role, hard constraints, and output schema (supports XML <tags>, Markdown, and {{variables}})..."
                    monospace={monospace}
                    minHeightClass="min-h-[120px]"
                  />
                </div>
              </div>

              {/* User Prompt Chamber */}
              <div className="flex-1 min-h-0 flex flex-col rounded-xl border border-zinc-200/85 dark:border-white/[0.075] bg-white dark:bg-[#0E0E14] overflow-hidden surface-specular editor-chamber">
                <div className="px-4 py-2 flex items-center justify-between border-b border-zinc-100 dark:border-white/[0.05] bg-zinc-50/75 dark:bg-white/[0.02] text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  <span className="flex items-center gap-2">
                    <span className="text-violet-600 dark:text-violet-400 font-semibold">User Prompt</span>
                    <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">·</span>
                    <span>Task Input & {'{{variables}}'}</span>
                  </span>
                  <span className="font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                    {prompt.userPrompt.length.toLocaleString()} chars
                  </span>
                </div>
                <div className="flex-1 min-h-0">
                  <SyntaxPromptArea
                    id="user-prompt-editor"
                    ariaLabel="User prompt editor"
                    value={prompt.userPrompt}
                    onChange={(val) => onUpdatePrompt({ userPrompt: val })}
                    placeholder="Write the task input with {{variable_name}} placeholders..."
                    monospace={monospace}
                    minHeightClass="min-h-[120px]"
                  />
                </div>
              </div>
            </div>
          ) : (
            <div className="flex-1 min-h-0 flex flex-col p-4 overflow-hidden">
              <div className="flex-1 min-h-0 flex flex-col rounded-xl border border-zinc-200/85 dark:border-white/[0.075] bg-white dark:bg-[#0E0E14] overflow-hidden surface-specular editor-chamber">
                <div className="px-4 py-2 flex items-center justify-between border-b border-zinc-100 dark:border-white/[0.05] bg-zinc-50/75 dark:bg-white/[0.02] text-[11px] font-medium text-zinc-500 dark:text-zinc-400">
                  <span className="flex items-center gap-2">
                    <span className="text-zinc-800 dark:text-zinc-200 font-semibold">Prompt Document</span>
                    <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">·</span>
                    <span>Supports {'{{variables}}'}, XML {'<tags>'} & Markdown</span>
                  </span>
                  <span className="font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                    {prompt.userPrompt.length.toLocaleString()} chars
                  </span>
                </div>
                <div className="flex-1 min-h-0">
                  <SyntaxPromptArea
                    id="main-prompt-editor"
                    ariaLabel="Main prompt editor"
                    value={prompt.userPrompt}
                    onChange={(val) => onUpdatePrompt({ userPrompt: val })}
                    placeholder="Craft your prompt here. Use {{variable_name}} for live template slots, XML <role>/<constraints> tags, or Markdown headings..."
                    monospace={monospace}
                    minHeightClass="min-h-[280px]"
                  />
                </div>
              </div>
            </div>
          )
        ) : (
          /* Compiled Preview Canvas */
          <div className="flex-1 min-h-0 overflow-y-auto p-5 space-y-4">
            {metrics.unfilledCount > 0 && (
              <div className="flex items-center justify-between gap-3 px-4 py-3 rounded-xl border border-amber-500/30 bg-amber-500/[0.08] text-xs text-amber-800 dark:text-amber-200">
                <span>
                  {metrics.unfilledCount} template variable{metrics.unfilledCount === 1 ? '' : 's'} still unfilled. Fill values in the Variables inspector to resolve placeholders.
                </span>
                <button
                  type="button"
                  onClick={() => onSelectInspectorTab('variables')}
                  className="font-semibold underline underline-offset-2 whitespace-nowrap shrink-0"
                >
                  Open Variables
                </button>
              </div>
            )}

            {prompt.isSplitMode && (
              <section className="space-y-2">
                <div className="flex items-center justify-between">
                  <h3 className="text-xs font-semibold text-emerald-700 dark:text-emerald-400">
                    Compiled System Prompt
                  </h3>
                  <span className="text-[11px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                    {compiledSystem.length.toLocaleString()} chars
                  </span>
                </div>
                <pre
                  className={`p-4 rounded-xl border border-zinc-200/85 dark:border-white/[0.075] bg-white dark:bg-[#0E0E14] surface-specular whitespace-pre-wrap break-words text-zinc-800 dark:text-zinc-200 ${
                    monospace ? 'font-mono text-[13px] leading-[1.7]' : 'font-sans text-sm leading-[1.7]'
                  }`}
                >
                  {compiledSystem || '(Empty system prompt)'}
                </pre>
              </section>
            )}

            <section className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold text-violet-700 dark:text-violet-400">
                  {prompt.isSplitMode ? 'Compiled User Prompt' : 'Compiled Prompt'}
                </h3>
                <span className="text-[11px] font-mono tabular-nums text-zinc-400 dark:text-zinc-500">
                  {compiledUser.length.toLocaleString()} chars
                </span>
              </div>
              <pre
                className={`p-4 rounded-xl border border-zinc-200/85 dark:border-white/[0.075] bg-white dark:bg-[#0E0E14] surface-specular whitespace-pre-wrap break-words text-zinc-800 dark:text-zinc-200 ${
                  monospace ? 'font-mono text-[13px] leading-[1.7]' : 'font-sans text-sm leading-[1.7]'
                }`}
              >
                {compiledUser || '(Empty prompt)'}
              </pre>
            </section>
          </div>
        )}
      </div>

      {/* Instant Offline Linter Strip */}
      <div className="px-5 py-2 border-t border-zinc-200/80 dark:border-white/[0.05] bg-white/80 dark:bg-white/[0.01]">
        {linterIssues.length === 0 ? (
          <div className="flex items-center justify-between text-xs text-emerald-700 dark:text-emerald-400">
            <span className="inline-flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5" />
              <span>Offline Linter passed · No structural or variable issues detected</span>
            </span>
            <button
              type="button"
              onClick={() => onSelectInspectorTab('critique')}
              className="text-zinc-500 hover:text-violet-600 dark:hover:text-violet-300 transition-colors font-medium"
            >
              Run AI Critique
            </button>
          </div>
        ) : (
          <div className="flex items-center gap-4 overflow-x-auto py-0.5">
            {linterIssues.slice(0, 4).map((issue) => (
              <button
                key={issue.id}
                type="button"
                onClick={() =>
                  onSelectInspectorTab(
                    issue.category === 'variables' ? 'variables' : 'critique'
                  )
                }
                title={issue.detail}
                className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap shrink-0 hover:underline underline-offset-2"
              >
                {issue.severity === 'warning' || issue.severity === 'error' ? (
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400 shrink-0" />
                ) : (
                  <Info className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
                )}
                <span
                  className={
                    issue.severity === 'warning' || issue.severity === 'error'
                      ? 'text-amber-800 dark:text-amber-300 font-medium'
                      : 'text-zinc-600 dark:text-zinc-400'
                  }
                >
                  {issue.title}
                </span>
              </button>
            ))}
            {linterIssues.length > 4 && (
              <button
                type="button"
                onClick={() => onSelectInspectorTab('critique')}
                className="text-xs text-zinc-500 hover:text-zinc-800 dark:hover:text-zinc-200 whitespace-nowrap shrink-0"
              >
                +{linterIssues.length - 4} more
              </button>
            )}
          </div>
        )}
      </div>

      {/* Live Telemetry & Quick Copy Footer Bar */}
      <div className="px-5 py-2 border-t border-zinc-200/80 dark:border-white/[0.06] bg-zinc-50/85 dark:bg-[#08080C] flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-500 dark:text-zinc-400">
        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 font-mono tabular-nums text-[11px]">
          <span className="whitespace-nowrap">{metrics.words.toLocaleString()} words</span>
          <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">·</span>
          <span className="whitespace-nowrap">{metrics.characters.toLocaleString()} chars</span>
          <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">·</span>
          <span className="text-zinc-900 dark:text-zinc-200 font-medium whitespace-nowrap">
            ~{metrics.estimatedTokens.toLocaleString()} tokens
          </span>
          {metrics.variableCount > 0 && (
            <>
              <span aria-hidden="true" className="text-zinc-300 dark:text-zinc-700">·</span>
              <button
                type="button"
                onClick={() => onSelectInspectorTab('variables')}
                className="inline-flex items-center gap-2 text-violet-600 dark:text-violet-400 hover:text-violet-500 dark:hover:text-violet-300 transition-colors whitespace-nowrap"
              >
                <span>
                  {filledCount}/{metrics.variableCount} vars filled
                </span>
                <span className="hidden sm:inline-block w-12 h-1 rounded-full bg-zinc-200 dark:bg-white/[0.08] overflow-hidden align-middle">
                  <span
                    className={`block h-full rounded-full transition-all duration-200 ${
                      filledCount === metrics.variableCount ? 'bg-emerald-500' : 'bg-violet-500'
                    }`}
                    style={{
                      width: `${Math.round((filledCount / metrics.variableCount) * 100)}%`,
                    }}
                  />
                </span>
              </button>
            </>
          )}
        </div>

        {/* Copy Split Button Dropdown */}
        <div className="relative" ref={copyMenuRef}>
          <div className="inline-flex items-center rounded-lg btn-glass overflow-hidden">
            <button
              type="button"
              onClick={() => handleCopyFormat('raw', metrics.variableCount > 0 && metrics.unfilledCount === 0)}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-zinc-800 dark:text-zinc-100 hover:bg-black/[0.03] dark:hover:bg-white/[0.05] transition-colors whitespace-nowrap"
            >
              {copiedQuick ? (
                <Check className="w-3.5 h-3.5 text-emerald-500" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              <span>{copiedQuick ? 'Copied' : 'Copy'}</span>
            </button>
            <button
              type="button"
              onClick={() => setCopyMenuOpen((v) => !v)}
              aria-label="More copy formats"
              aria-expanded={copyMenuOpen}
              className="px-1.5 py-1 border-l border-zinc-200/90 dark:border-white/[0.08] text-zinc-500 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-black/[0.03] dark:hover:bg-white/[0.05] transition-colors"
            >
              <ChevronDown className="w-3.5 h-3.5" />
            </button>
          </div>

          {copyMenuOpen && (
            <div
              role="menu"
              className="absolute right-0 bottom-full mb-1.5 w-48 rounded-xl border border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-[#14141C] shadow-2xl shadow-black/25 py-1.5 z-30 animate-modal-in surface-specular"
            >
              <button
                type="button"
                role="menuitem"
                onClick={() => handleCopyFormat('raw', false)}
                className="w-full text-left px-3 py-1.5 text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
              >
                Copy Raw
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => handleCopyFormat('raw', true)}
                className="w-full text-left px-3 py-1.5 text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
              >
                Copy Compiled Prompt
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => handleCopyFormat('markdown', true)}
                className="w-full text-left px-3 py-1.5 text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
              >
                Copy Markdown
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => handleCopyFormat('api_json', true)}
                className="w-full text-left px-3 py-1.5 text-xs text-zinc-700 dark:text-zinc-200 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
              >
                Copy as API JSON
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
