import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Loader2,
  Server,
  ShieldCheck,
  SlidersHorizontal,
  X,
  XCircle,
} from 'lucide-react';
import type { KadoConfig, KadoModelPreset } from '../types/prompt';
import { KADO_BASE_URL, testKadoConnection } from '../services/kadoService';
import { getOrCreateSafetyIdentifier } from '../utils/storage';
import { HelpTip } from './HelpTip';

interface KadoSettingsModalProps {
  isOpen: boolean;
  config: KadoConfig;
  hasServerKadoKey: boolean;
  onSave: (config: KadoConfig) => void;
  onClose: () => void;
}

const MODEL_PRESETS: Array<{ id: KadoModelPreset; title: string; subtitle: string }> = [
  {
    id: 'kado',
    title: 'Standard (kado)',
    subtitle:
      'Fast, balanced everyday model (DeepSeek-V4.1-Flash-1017) — recommended for most prompts.',
  },
  {
    id: 'kado-overflow',
    title: 'Overflow (kado-overflow)',
    subtitle:
      'High-capacity overflow tier (DeepSeek-V4-Flash) — best for very long prompts over 64k tokens or heavy bursts.',
  },
  {
    id: 'custom',
    title: 'Custom Model ID',
    subtitle: 'Enter a specific model name supported by your server Kado key.',
  },
];

export function KadoSettingsModal({
  isOpen,
  config,
  hasServerKadoKey,
  onSave,
  onClose,
}: KadoSettingsModalProps) {
  const [draft, setDraft] = useState<KadoConfig>(config);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
    latencyMs?: number;
  } | null>(null);

  const safetyId = getOrCreateSafetyIdentifier();

  useEffect(() => {
    if (isOpen) {
      setDraft(config);
      setTestResult(null);
    }
  }, [isOpen, config]);

  if (!isOpen) return null;

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testKadoConnection(draft);
      setTestResult({
        ok: true,
        message: res.message,
        latencyMs: res.latencyMs,
      });
    } catch (err: unknown) {
      setTestResult({
        ok: false,
        message:
          err instanceof Error
            ? err.message
            : 'We could not reach the AI service right now. Please try again in a moment.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      ...draft,
      customModel: draft.customModel.trim(),
    });
    onClose();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Model & AI Settings"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/45 backdrop-blur-xs"
      onClick={onClose}
    >
      <form
        onSubmit={handleSave}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[90vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-[#141720] shadow-2xl overflow-hidden animate-modal-in"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-200/80 dark:border-white/[0.08] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-indigo-500/12 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-950 dark:text-white">
                Model &amp; AI Settings
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Choose which Kado model to use and fine-tune how your prompts are improved.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close model settings"
            className="p-1.5 rounded-xl text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.07] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-6">
          {/* Model Selection */}
          <div className="space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-800 dark:text-zinc-200">
              <span>Model Selection</span>
              <HelpTip
                align="left"
                text="Pick Standard for everyday speed, Overflow for very long prompts, or a custom model ID if your server key supports it."
              />
            </div>
            <div className="space-y-2">
              {MODEL_PRESETS.map((preset) => {
                const selected = draft.modelPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      setDraft((prev) => ({ ...prev, modelPreset: preset.id }));
                      setTestResult(null);
                    }}
                    className={`w-full p-3.5 rounded-xl border text-left transition-colors ${
                      selected
                        ? 'border-indigo-500 bg-indigo-500/[0.06] dark:bg-indigo-500/[0.12]'
                        : 'border-zinc-200 dark:border-white/[0.08] bg-[#F9FAFB] dark:bg-[#191C26] hover:border-zinc-300 dark:hover:border-white/[0.16]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-950 dark:text-zinc-50">
                        {preset.title}
                      </span>
                      {selected && (
                        <Check className="w-3.5 h-3.5 text-indigo-600 dark:text-indigo-400 shrink-0" />
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 leading-relaxed">
                      {preset.subtitle}
                    </p>
                  </button>
                );
              })}
            </div>

            {draft.modelPreset === 'custom' && (
              <div className="pt-1.5 space-y-1.5">
                <label
                  htmlFor="kado-custom-model"
                  className="block text-xs font-medium text-zinc-800 dark:text-zinc-200"
                >
                  Custom Model Name
                </label>
                <input
                  id="kado-custom-model"
                  type="text"
                  required
                  value={draft.customModel}
                  onChange={(e) => setDraft({ ...draft, customModel: e.target.value })}
                  placeholder="e.g. gpt-4o, claude-3-7-sonnet, or provider/model"
                  className="w-full rounded-xl border border-zinc-200 dark:border-white/[0.12] bg-[#F9FAFB] dark:bg-[#10121A] px-3 py-2 text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-indigo-500"
                />
              </div>
            )}

            {/* Automatic Overflow Routing */}
            <div className="pt-2">
              <div className="w-full flex items-center justify-between gap-3 p-3.5 rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-[#F9FAFB] dark:bg-[#191C26]">
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5 text-xs font-medium text-zinc-900 dark:text-zinc-100">
                    <span>Automatic Overflow Fallback</span>
                    <HelpTip
                      align="left"
                      text="If a prompt is unusually long (over 64,000 tokens) or traffic spikes, requests automatically switch to the overflow tier so they keep working."
                    />
                  </div>
                  <p className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-0.5 leading-relaxed">
                    Automatically route long or high-traffic requests to{' '}
                    <code className="font-mono">kado-overflow</code>.
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-label="Toggle Automatic Overflow Fallback"
                  aria-checked={draft.autoOverflowFallback}
                  onClick={() =>
                    setDraft((prev) => ({
                      ...prev,
                      autoOverflowFallback: !prev.autoOverflowFallback,
                    }))
                  }
                  className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors ${
                    draft.autoOverflowFallback
                      ? 'bg-indigo-600'
                      : 'bg-zinc-300 dark:bg-white/[0.15]'
                  }`}
                >
                  <span
                    className={`inline-block h-3.5 w-3.5 rounded-full bg-white transition-transform ${
                      draft.autoOverflowFallback ? 'translate-x-4.5' : 'translate-x-1'
                    }`}
                  />
                </button>
              </div>
            </div>
          </div>

          {/* Generation Controls */}
          <div className="pt-5 border-t border-zinc-200/80 dark:border-white/[0.08] grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5">
                  <label htmlFor="kado-temp" className="font-medium text-zinc-700 dark:text-zinc-300">
                    Creativity (Temperature)
                  </label>
                  <HelpTip
                    align="left"
                    text="Lower values (0.1–0.4) give focused, predictable rewrites. Higher values (0.7–1.0) explore more creative wording."
                  />
                </span>
                <span className="font-mono tabular-nums text-zinc-950 dark:text-zinc-100 font-medium">
                  {draft.temperature.toFixed(2)}
                </span>
              </div>
              <input
                id="kado-temp"
                type="range"
                min={0}
                max={1.2}
                step={0.05}
                value={draft.temperature}
                onChange={(e) => setDraft({ ...draft, temperature: Number(e.target.value) })}
                className="w-full studio-slider"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="inline-flex items-center gap-1.5">
                  <label
                    htmlFor="kado-max-tokens"
                    className="font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    Max Output Length
                  </label>
                  <HelpTip
                    align="right"
                    text="The maximum length of the improved prompt in one response (measured in tokens, roughly 3/4 of a word each)."
                  />
                </span>
                <span className="font-mono tabular-nums text-zinc-950 dark:text-zinc-100 font-medium">
                  {draft.maxTokens.toLocaleString()}
                </span>
              </div>
              <input
                id="kado-max-tokens"
                type="range"
                min={512}
                max={8192}
                step={256}
                value={draft.maxTokens}
                onChange={(e) => setDraft({ ...draft, maxTokens: Number(e.target.value) })}
                className="w-full studio-slider"
              />
            </div>
          </div>

          {/* Test Result */}
          {testResult && (
            <div
              role="status"
              className={`rounded-xl border p-3.5 flex items-start gap-2.5 text-xs ${
                testResult.ok
                  ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                  : 'border-rose-500/35 bg-rose-500/10 text-rose-800 dark:text-rose-200'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div className="min-w-0">
                <p className="font-medium">{testResult.message}</p>
                {testResult.latencyMs !== undefined && (
                  <p className="text-[11px] font-mono tabular-nums opacity-80 mt-0.5">
                    Response time: {testResult.latencyMs}ms
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Server-Managed Auth & Privacy Info */}
          <div className="rounded-xl border border-zinc-200 dark:border-white/[0.08] bg-[#F9FAFB] dark:bg-[#10121A] p-4 space-y-2.5 text-[11px] text-zinc-600 dark:text-zinc-400 leading-relaxed">
            <div className="flex items-start gap-2">
              <Server className="w-3.5 h-3.5 text-indigo-500 shrink-0 mt-0.5" />
              <p>
                <span className="font-medium text-zinc-800 dark:text-zinc-200">
                  Server-Managed Connection:
                </span>{' '}
                Requests route securely through{' '}
                <code className="font-mono text-zinc-700 dark:text-zinc-300">{KADO_BASE_URL}</code>{' '}
                using your server&apos;s <code className="font-mono">KADO_API_KEY</code> secret
                {hasServerKadoKey
                  ? ' (ready).'
                  : ' (add KADO_API_KEY in environment secrets to enable).'}
              </p>
            </div>
            <div className="flex items-start gap-2">
              <ShieldCheck className="w-3.5 h-3.5 text-emerald-500 shrink-0 mt-0.5" />
              <p>
                <span className="font-medium text-zinc-800 dark:text-zinc-200">
                  Private Session ID:
                </span>{' '}
                Uses anonymous ID{' '}
                <code className="font-mono text-zinc-700 dark:text-zinc-300">{safetyId}</code> — no
                personal info or API keys are ever stored in your browser.
              </p>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-zinc-200/80 dark:border-white/[0.08] bg-[#F9FAFB] dark:bg-[#10121A] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleTest}
            disabled={testing}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl btn-secondary text-xs font-medium disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {testing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{testing ? 'Checking…' : 'Test Connection'}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3.5 py-2 rounded-xl text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-2 rounded-xl btn-primary text-xs font-semibold whitespace-nowrap shrink-0"
            >
              Save Settings
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

