import { useEffect, useState } from 'react';
import {
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  Lock,
  Server,
  X,
  XCircle,
} from 'lucide-react';
import type { AIConfig, AIProviderType } from '../types/prompt';
import { testAIConnection } from '../services/aiClient';

interface ApiSettingsModalProps {
  isOpen: boolean;
  config: AIConfig;
  hasDefaultGeminiKey: boolean;
  onSave: (config: AIConfig) => void;
  onClose: () => void;
}

const PROVIDER_MODELS: Record<AIProviderType, string[]> = {
  default_gemini: ['gemini-4-hydrogen'],
  gemini: ['gemini-4-hydrogen', 'gemini-3.1-flash-lite', 'gemini-2.5-flash'],
  openai: ['gpt-4o-mini', 'gpt-4o', 'o3-mini', 'gpt-4.1-mini'],
  anthropic: ['claude-3-5-sonnet-latest', 'claude-3-5-haiku-latest', 'claude-3-7-sonnet-latest'],
  custom_openai: ['openai/gpt-4o-mini', 'anthropic/claude-3.5-sonnet', 'google/gemini-2.5-flash'],
};

const PROVIDER_CARDS: Array<{ id: AIProviderType; title: string; subtitle: string }> = [
  {
    id: 'default_gemini',
    title: 'Default Gemini (Zero-Setup)',
    subtitle: 'Uses the built-in server Gemini connection automatically',
  },
  {
    id: 'gemini',
    title: 'Google Gemini (BYOK)',
    subtitle: 'Your own Gemini API key + model selection',
  },
  {
    id: 'openai',
    title: 'OpenAI (BYOK)',
    subtitle: 'GPT-4o / GPT-4.1 / o3-mini via your OpenAI key',
  },
  {
    id: 'anthropic',
    title: 'Anthropic Claude (BYOK)',
    subtitle: 'Claude 3.5 / 3.7 Sonnet & Haiku via your key',
  },
  {
    id: 'custom_openai',
    title: 'OpenRouter / Custom OpenAI',
    subtitle: 'Any HTTPS OpenAI-compatible endpoint',
  },
];

export function ApiSettingsModal({
  isOpen,
  config,
  hasDefaultGeminiKey,
  onSave,
  onClose,
}: ApiSettingsModalProps) {
  const [draft, setDraft] = useState<AIConfig>(config);
  const [showKey, setShowKey] = useState(false);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{
    ok: boolean;
    message: string;
    latencyMs?: number;
  } | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDraft(config);
      setTestResult(null);
      setShowKey(false);
    }
  }, [isOpen, config]);

  if (!isOpen) return null;

  const handleProviderChange = (provider: AIProviderType) => {
    setTestResult(null);
    setDraft((prev) => ({
      ...prev,
      provider,
      model: PROVIDER_MODELS[provider][0],
      baseUrl:
        provider === 'custom_openai' && !prev.baseUrl
          ? 'https://openrouter.ai/api/v1'
          : prev.baseUrl,
    }));
  };

  const handleTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await testAIConnection(draft);
      setTestResult({
        ok: true,
        message: res.message,
        latencyMs: res.latencyMs,
      });
    } catch (err: unknown) {
      setTestResult({
        ok: false,
        message: err instanceof Error ? err.message : 'Connection check failed.',
      });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave(draft);
    onClose();
  };

  const isCustomProvider = draft.provider !== 'default_gemini';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="API Key and Model Settings"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md"
      onClick={onClose}
    >
      <form
        onSubmit={handleSave}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-xl max-h-[90vh] flex flex-col rounded-2xl border border-zinc-200 dark:border-white/[0.1] bg-white dark:bg-[#101016] shadow-2xl shadow-black/60 overflow-hidden animate-modal-in surface-specular"
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-zinc-200/85 dark:border-white/[0.07] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-violet-500/12 dark:bg-violet-500/15 text-violet-600 dark:text-violet-300 flex items-center justify-center shrink-0">
              <KeyRound className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold tracking-[-0.015em] text-zinc-950 dark:text-white">
                AI Provider & BYOK Settings
              </h2>
              <p className="text-xs text-zinc-500 dark:text-zinc-400">
                Use the zero-setup default Gemini backend or bring your own API key.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close API settings"
            className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-white/[0.06] transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-5">
          {/* Provider Selector */}
          <div className="space-y-2.5">
            <div className="text-xs font-medium text-zinc-700 dark:text-zinc-300">
              Active Provider
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {PROVIDER_CARDS.map((p) => {
                const selected = draft.provider === p.id;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => handleProviderChange(p.id)}
                    className={`relative p-3 rounded-xl border text-left transition-all duration-150 ${
                      selected
                        ? 'border-violet-500/70 bg-violet-500/[0.07] dark:bg-violet-500/[0.11] shadow-[0_0_22px_-12px_rgba(139,92,246,0.65)]'
                        : 'border-zinc-200/85 dark:border-white/[0.07] bg-zinc-50/50 dark:bg-white/[0.02] hover:border-zinc-300 dark:hover:border-white/[0.14]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100">
                        {p.title}
                      </div>
                      {selected && (
                        <Check className="w-3.5 h-3.5 text-violet-600 dark:text-violet-400 shrink-0" />
                      )}
                    </div>
                    <div className="text-[11px] text-zinc-500 dark:text-zinc-400 mt-1 leading-snug">
                      {p.subtitle}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Default Server Info */}
          {draft.provider === 'default_gemini' && (
            <div className="rounded-xl border border-zinc-200/85 dark:border-white/[0.07] bg-zinc-50/80 dark:bg-white/[0.02] p-3.5 flex items-start gap-2.5 text-xs">
              <Server className="w-4 h-4 text-violet-500 shrink-0 mt-0.5" />
              <div className="space-y-0.5">
                <p className="font-medium text-zinc-900 dark:text-zinc-100">
                  {hasDefaultGeminiKey
                    ? 'Server Gemini backend is configured and ready'
                    : 'Default server key not detected'}
                </p>
                <p className="text-zinc-500 dark:text-zinc-400 leading-relaxed">
                  Model: <code className="font-mono text-zinc-800 dark:text-zinc-200">gemini-4-hydrogen</code>. Requests route through the stateless <code className="font-mono">/api/ai</code> endpoint with zero browser setup.
                </p>
              </div>
            </div>
          )}

          {/* BYOK Fields */}
          {isCustomProvider && (
            <div className="space-y-3.5">
              {draft.provider === 'custom_openai' && (
                <div className="space-y-1.5">
                  <label
                    htmlFor="byok-base-url"
                    className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                  >
                    HTTPS Base URL
                  </label>
                  <input
                    id="byok-base-url"
                    type="url"
                    required
                    value={draft.baseUrl}
                    onChange={(e) => setDraft({ ...draft, baseUrl: e.target.value })}
                    placeholder="https://openrouter.ai/api/v1"
                    className="w-full rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#14141C] px-3 py-2 text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="byok-api-key"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  API Key
                </label>
                <div className="relative">
                  <input
                    id="byok-api-key"
                    type={showKey ? 'text' : 'password'}
                    autoComplete="off"
                    value={draft.apiKey}
                    onChange={(e) => setDraft({ ...draft, apiKey: e.target.value })}
                    placeholder="Paste your provider API key…"
                    className="w-full rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#14141C] pl-3 pr-9 py-2 text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500"
                  />
                  <button
                    type="button"
                    onClick={() => setShowKey((v) => !v)}
                    aria-label={showKey ? 'Hide API key' : 'Reveal API key'}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200"
                  >
                    {showKey ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                  </button>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="byok-model-id"
                  className="block text-xs font-medium text-zinc-700 dark:text-zinc-300"
                >
                  Model ID
                </label>
                {draft.provider === 'custom_openai' ? (
                  <input
                    id="byok-model-id"
                    type="text"
                    value={draft.model}
                    onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                    placeholder="openai/gpt-4o-mini"
                    className="w-full rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#14141C] px-3 py-2 text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500"
                  />
                ) : (
                  <select
                    id="byok-model-id"
                    value={draft.model}
                    onChange={(e) => setDraft({ ...draft, model: e.target.value })}
                    className="w-full rounded-lg border border-zinc-200 dark:border-white/[0.08] bg-zinc-50 dark:bg-[#14141C] px-3 py-2 text-xs font-mono text-zinc-900 dark:text-zinc-100 focus:outline-none focus:border-violet-500"
                  >
                    {PROVIDER_MODELS[draft.provider].map((m) => (
                      <option key={m} value={m} className="bg-white dark:bg-[#14141B]">
                        {m}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
          )}

          {/* Model Parameters Sliders */}
          <div className="pt-4 border-t border-zinc-200/80 dark:border-white/[0.07] grid grid-cols-1 sm:grid-cols-2 gap-5">
            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="param-temperature" className="font-medium text-zinc-700 dark:text-zinc-300">
                  Temperature
                </label>
                <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100 font-medium">
                  {draft.temperature.toFixed(2)}
                </span>
              </div>
              <input
                id="param-temperature"
                type="range"
                min={0}
                max={1.5}
                step={0.05}
                value={draft.temperature}
                onChange={(e) => setDraft({ ...draft, temperature: Number(e.target.value) })}
                className="w-full studio-slider"
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="param-max-tokens" className="font-medium text-zinc-700 dark:text-zinc-300">
                  Max Tokens
                </label>
                <span className="font-mono tabular-nums text-zinc-900 dark:text-zinc-100 font-medium">
                  {draft.maxTokens.toLocaleString()}
                </span>
              </div>
              <input
                id="param-max-tokens"
                type="range"
                min={256}
                max={8192}
                step={256}
                value={draft.maxTokens}
                onChange={(e) => setDraft({ ...draft, maxTokens: Number(e.target.value) })}
                className="w-full studio-slider"
              />
            </div>
          </div>

          {/* Connection Test Feedback */}
          {testResult && (
            <div
              role="status"
              className={`rounded-xl border p-3.5 flex items-start gap-2.5 text-xs ${
                testResult.ok
                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-800 dark:text-emerald-200'
                  : 'border-rose-500/30 bg-rose-500/10 text-rose-800 dark:text-rose-200'
              }`}
            >
              {testResult.ok ? (
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              ) : (
                <XCircle className="w-4 h-4 shrink-0 mt-0.5" />
              )}
              <div>
                <p className="font-medium">{testResult.message}</p>
                {testResult.latencyMs !== undefined && (
                  <p className="text-[11px] font-mono tabular-nums opacity-80 mt-0.5">
                    Latency: {testResult.latencyMs}ms
                  </p>
                )}
              </div>
            </div>
          )}

          {/* Privacy Notice */}
          <div className="rounded-xl border border-zinc-200/80 dark:border-white/[0.06] bg-zinc-50/70 dark:bg-[#09090D] p-3.5 flex items-start gap-2.5 text-[11px] text-zinc-500 dark:text-zinc-400 leading-relaxed">
            <Lock className="w-3.5 h-3.5 text-zinc-400 shrink-0 mt-0.5" />
            <p>
              <strong className="text-zinc-700 dark:text-zinc-300 font-medium">Privacy Guarantee:</strong>{' '}
              Custom BYOK keys are stored exclusively in your browser’s <code className="font-mono">localStorage</code> and forwarded per-request to our stateless proxy to avoid CORS blocks. Keys are never logged or persisted on the server.
            </p>
          </div>
        </div>

        {/* Footer */}
        <div className="px-6 py-3.5 border-t border-zinc-200/85 dark:border-white/[0.07] bg-zinc-50/90 dark:bg-[#0B0B10] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={handleTest}
            disabled={testing}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg btn-glass text-xs font-medium text-zinc-800 dark:text-zinc-200 disabled:opacity-50"
          >
            {testing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{testing ? 'Testing…' : 'Test Connection'}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-3 py-1.5 rounded-lg text-xs font-medium text-zinc-600 dark:text-zinc-400 hover:text-zinc-950 dark:hover:text-zinc-100 transition-colors"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-4 py-1.5 rounded-lg btn-primary-platinum text-xs font-semibold"
            >
              Save Settings
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
