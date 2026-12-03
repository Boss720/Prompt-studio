import type { EnhancementPresetId, KadoConfig } from '../types/prompt';
import { getOrCreateSafetyIdentifier } from '../utils/storage';

export const KADO_BASE_URL = 'https://api.kado.so/v1';
export const KADO_STANDARD_MODEL = 'kado';
export const KADO_OVERFLOW_MODEL = 'kado-overflow';
const KADO_PROXY_PATH = 'api/kado/chat/completions';
const MAX_PAYLOAD_BYTES = 2 * 1024 * 1024; // 2 MiB Kado payload cap

function resolveApiUrl(relativePath: string): string {
  const cleanPath = relativePath.replace(/^\/+/, '');
  if (typeof window === 'undefined') {
    return `/${cleanPath}`;
  }
  const pathname = window.location.pathname || '/';
  const baseDir = pathname.endsWith('/')
    ? pathname
    : /\/[^/]+\.[^/]+$/.test(pathname)
      ? pathname.replace(/\/[^/]+$/, '/')
      : `${pathname}/`;
  return `${baseDir}${cleanPath}`;
}

export type KadoErrorCode =
  | 'AUTH'
  | 'PAYLOAD_TOO_LARGE'
  | 'RATE_LIMIT'
  | 'NETWORK'
  | 'API_ERROR';

export class KadoApiError extends Error {
  readonly status: number;
  readonly code: KadoErrorCode;
  readonly retryAfterSeconds?: number;

  constructor(
    message: string,
    options: { status: number; code: KadoErrorCode; retryAfterSeconds?: number }
  ) {
    super(message);
    this.name = 'KadoApiError';
    this.status = options.status;
    this.code = options.code;
    this.retryAfterSeconds = options.retryAfterSeconds;
  }
}

export interface KadoServerHealth {
  ok: boolean;
  hasServerKadoKey: boolean;
  defaultModel: string;
  overflowModel?: string;
  baseURL: string;
}

export function resolveKadoModel(config: KadoConfig): string {
  if (config.modelPreset === 'custom') {
    return config.customModel.trim() || KADO_STANDARD_MODEL;
  }
  return config.modelPreset || KADO_STANDARD_MODEL;
}

export async function fetchKadoHealth(): Promise<KadoServerHealth> {
  const res = await fetch(resolveApiUrl('api/health'));
  if (!res.ok) {
    throw new Error('Could not reach Prompt Studio backend.');
  }
  return (await res.json()) as KadoServerHealth;
}

const PRESET_DIRECTIVES: Record<EnhancementPresetId, string> = {
  clarity_structure:
    'Rewrite and elevate the prompt for maximum clarity, logical structure, and unambiguous execution. Organize into crisp sections (Objective, Context, Constraints, Output Format), remove vague wording, and define explicit edge-case handling.',
  role_expert:
    'Transform this prompt into a high-leverage Role-Based Expert prompt. Establish an authoritative senior specialist persona, concrete evaluation criteria, domain best practices, and a clear structured deliverable.',
  concise:
    'Compress and tighten this prompt by 30–50% to minimize token usage while preserving 100% of its intent, technical constraints, edge cases, and output requirements. Cut filler, redundancy, and weak phrasing.',
  chain_of_thought:
    'Upgrade this prompt with deliberate Chain-of-Thought reasoning steps. Guide the model to decompose the problem, verify key assumptions, check edge cases, and present a clear, structured final answer.',
  custom:
    'Refine and improve the prompt strictly following the custom instruction provided by the user.',
};

function buildEnhancementMessages(params: {
  preset: EnhancementPresetId;
  originalPrompt: string;
  systemPrompt?: string;
  isSplitMode?: boolean;
  customInstruction?: string;
}): Array<{ role: 'system' | 'user'; content: string }> {
  const directive = PRESET_DIRECTIVES[params.preset];
  const systemMessage = [
    'You are an expert Staff Prompt Engineer optimizing production LLM prompts.',
    `Enhancement Goal: ${directive}`,
    'Strict Rules:',
    '1. Return ONLY the final enhanced prompt text — zero conversational intro, zero markdown code fences wrapping the entire prompt, zero meta-commentary.',
    '2. Preserve every {{variable}} placeholder name verbatim (do not rename, remove, or invent different bracket syntax).',
    '3. Keep instructions concrete, testable, and free of corporate filler.',
  ].join('\n');

  const userSections: string[] = [];
  if (params.preset === 'custom' && params.customInstruction?.trim()) {
    userSections.push(`Custom Refinement Instruction:\n${params.customInstruction.trim()}`);
  }
  if (params.isSplitMode && params.systemPrompt?.trim()) {
    userSections.push(`Associated System Prompt Context:\n${params.systemPrompt.trim()}`);
  }
  userSections.push(`Original Prompt to Enhance:\n${params.originalPrompt.trim()}`);

  return [
    { role: 'system', content: systemMessage },
    { role: 'user', content: userSections.join('\n\n---\n\n') },
  ];
}

function buildErrorFromResponse(
  status: number,
  rawBody: string,
  retryAfterHeader?: string | null
): KadoApiError {
  let detail = '';
  try {
    const parsed = JSON.parse(rawBody) as {
      error?: string | { message?: string };
      message?: string;
    };
    if (typeof parsed.error === 'string') {
      detail = parsed.error;
    } else if (
      parsed.error &&
      typeof parsed.error === 'object' &&
      typeof parsed.error.message === 'string'
    ) {
      detail = parsed.error.message;
    } else if (typeof parsed.message === 'string') {
      detail = parsed.message;
    }
  } catch {
    detail = rawBody.trim();
  }

  const parsedRetry = retryAfterHeader ? Number(retryAfterHeader) : undefined;
  const retryAfterSeconds =
    parsedRetry !== undefined && Number.isFinite(parsedRetry) && parsedRetry > 0
      ? Math.ceil(parsedRetry)
      : undefined;

  if (status === 401) {
    return new KadoApiError(
      detail ||
        'Kado server authentication failed (401). Set or refresh KADO_API_KEY in the server environment secrets.',
      { status: 401, code: 'AUTH' }
    );
  }
  if (status === 413) {
    return new KadoApiError(
      detail || 'Prompt exceeds the Kado API 2 MiB size limit (413). Trim the prompt and retry.',
      { status: 413, code: 'PAYLOAD_TOO_LARGE' }
    );
  }
  if (status === 429) {
    const waitHint = retryAfterSeconds
      ? ` Retry in about ${retryAfterSeconds}s or switch to kado-overflow.`
      : ' Wait a moment or switch to the kado-overflow tier.';
    return new KadoApiError(
      detail
        ? `${detail}${detail.endsWith('.') ? '' : '.'}${waitHint}`
        : `Kado API rate limit or daily cap reached (429).${waitHint}`,
      { status: 429, code: 'RATE_LIMIT', retryAfterSeconds }
    );
  }

  return new KadoApiError(detail || `Kado API request failed with HTTP ${status}.`, {
    status,
    code: 'API_ERROR',
  });
}

function estimateByteLength(text: string): number {
  return new TextEncoder().encode(text).length;
}

export interface StreamEnhanceOptions {
  preset: EnhancementPresetId;
  originalPrompt: string;
  systemPrompt?: string;
  isSplitMode?: boolean;
  customInstruction?: string;
  webSearchEnabled: boolean;
  config: KadoConfig;
  modelOverride?: string;
  signal?: AbortSignal;
  onToken: (chunk: string, accumulated: string) => void;
  onModelResolved?: (model: string, usedOverflowFallback: boolean) => void;
}

export interface StreamEnhanceResult {
  text: string;
  model: string;
  usedOverflowFallback: boolean;
  latencyMs: number;
  aborted: boolean;
}

/**
 * Streams an enhanced prompt live via the server-side Kado OpenAI SDK route.
 * Supports Kado Standard (`kado`) and Overflow (`kado-overflow`) tiers with automatic
 * overflow routing and live model detection from response headers / SSE chunks.
 */
export async function streamEnhancePrompt(
  options: StreamEnhanceOptions
): Promise<StreamEnhanceResult> {
  const startedAt = performance.now();
  const requestedModel = options.modelOverride?.trim() || resolveKadoModel(options.config);
  const safetyIdentifier = getOrCreateSafetyIdentifier();

  const messages = buildEnhancementMessages({
    preset: options.preset,
    originalPrompt: options.originalPrompt,
    systemPrompt: options.systemPrompt,
    isSplitMode: options.isSplitMode,
    customInstruction: options.customInstruction,
  });

  const payload = {
    model: requestedModel,
    messages,
    safety_identifier: safetyIdentifier,
    stream: true,
    temperature: options.config.temperature,
    max_tokens: options.config.maxTokens,
    autoOverflowFallback: options.config.autoOverflowFallback,
  };

  const serialized = JSON.stringify(payload);
  if (estimateByteLength(serialized) > MAX_PAYLOAD_BYTES) {
    throw new KadoApiError(
      'Prompt exceeds the Kado API 2 MiB size limit (413). Shorten the prompt before enhancing.',
      { status: 413, code: 'PAYLOAD_TOO_LARGE' }
    );
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (!options.webSearchEnabled) {
    headers['x-kado-web-search'] = 'off';
  }

  let res: Response;
  try {
    res = await fetch(resolveApiUrl(KADO_PROXY_PATH), {
      method: 'POST',
      headers,
      body: serialized,
      signal: options.signal,
    });
  } catch (err: unknown) {
    if (options.signal?.aborted) {
      return {
        text: '',
        model: requestedModel,
        usedOverflowFallback: false,
        latencyMs: Math.round(performance.now() - startedAt),
        aborted: true,
      };
    }
    const reason = err instanceof Error ? err.message : 'Network error';
    throw new KadoApiError(
      `Network error contacting Kado API (${reason}). Verify your internet connection and ensure the Prompt Studio server is running.`,
      { status: 0, code: 'NETWORK' }
    );
  }

  if (!res.ok) {
    const rawErr = await res.text().catch(() => '');
    throw buildErrorFromResponse(res.status, rawErr, res.headers.get('retry-after'));
  }

  let resolvedModel = res.headers.get('x-kado-resolved-model') || requestedModel;
  let usedOverflowFallback = res.headers.get('x-kado-overflow-fallback') === 'true';
  options.onModelResolved?.(resolvedModel, usedOverflowFallback);

  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('application/json')) {
    const data = (await res.json()) as {
      model?: string;
      choices?: Array<{ message?: { content?: string } }>;
    };
    if (data.model) {
      resolvedModel = data.model;
      if (requestedModel === KADO_STANDARD_MODEL && data.model.includes('overflow')) {
        usedOverflowFallback = true;
      }
      options.onModelResolved?.(resolvedModel, usedOverflowFallback);
    }
    const fullText = data.choices?.[0]?.message?.content ?? '';
    if (fullText) {
      options.onToken(fullText, fullText);
    }
    return {
      text: fullText,
      model: resolvedModel,
      usedOverflowFallback,
      latencyMs: Math.round(performance.now() - startedAt),
      aborted: false,
    };
  }

  if (!res.body) {
    throw new KadoApiError('Streaming response body is unavailable from Kado API.', {
      status: 500,
      code: 'API_ERROR',
    });
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  let accumulated = '';
  let aborted = false;

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });

      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';

      for (const rawLine of lines) {
        const line = rawLine.trim();
        if (!line || line.startsWith(':')) continue;
        if (!line.startsWith('data:')) continue;

        const dataStr = line.slice(5).trim();
        if (!dataStr || dataStr === '[DONE]') continue;

        try {
          const parsed = JSON.parse(dataStr) as {
            model?: string;
            error?: { message?: string };
            choices?: Array<{
              delta?: { content?: string | null };
              message?: { content?: string | null };
            }>;
          };

          if (parsed.error?.message) {
            throw new KadoApiError(parsed.error.message, {
              status: 500,
              code: 'API_ERROR',
            });
          }

          if (parsed.model && parsed.model !== resolvedModel) {
            if (parsed.model.includes('overflow')) {
              resolvedModel = parsed.model;
              if (requestedModel === KADO_STANDARD_MODEL) {
                usedOverflowFallback = true;
              }
              options.onModelResolved?.(resolvedModel, usedOverflowFallback);
            } else if (!resolvedModel.includes('overflow')) {
              resolvedModel = parsed.model;
              options.onModelResolved?.(resolvedModel, usedOverflowFallback);
            }
          }

          const delta =
            parsed.choices?.[0]?.delta?.content ??
            parsed.choices?.[0]?.message?.content ??
            '';

          if (delta) {
            accumulated += delta;
            options.onToken(delta, accumulated);
          }
        } catch (parseErr) {
          if (parseErr instanceof KadoApiError) throw parseErr;
        }
      }
    }
  } catch (err: unknown) {
    if (options.signal?.aborted) {
      aborted = true;
    } else if (err instanceof KadoApiError) {
      throw err;
    } else {
      const reason = err instanceof Error ? err.message : 'Stream interrupted';
      throw new KadoApiError(
        `Connection interrupted while streaming from Kado API (${reason}). Check your connection and try again.`,
        { status: 0, code: 'NETWORK' }
      );
    }
  } finally {
    reader.releaseLock();
  }

  return {
    text: accumulated,
    model: resolvedModel,
    usedOverflowFallback,
    latencyMs: Math.round(performance.now() - startedAt),
    aborted,
  };
}

/**
 * Verifies server-side Kado OpenAI SDK connectivity and model reachability.
 */
export async function testKadoConnection(config: KadoConfig): Promise<{
  ok: boolean;
  model: string;
  usedOverflowFallback: boolean;
  latencyMs: number;
  message: string;
}> {
  const startedAt = performance.now();
  const model = resolveKadoModel(config);
  const safetyIdentifier = getOrCreateSafetyIdentifier();

  let res: Response;
  try {
    res = await fetch(resolveApiUrl(KADO_PROXY_PATH), {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-kado-web-search': 'off',
      },
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'Reply with OK.' }],
        safety_identifier: safetyIdentifier,
        stream: false,
        max_tokens: 16,
        autoOverflowFallback: config.autoOverflowFallback,
      }),
    });
  } catch (err: unknown) {
    const reason = err instanceof Error ? err.message : 'Network error';
    throw new KadoApiError(
      `Network error reaching Kado API (${reason}). Verify connectivity and try again.`,
      { status: 0, code: 'NETWORK' }
    );
  }

  if (!res.ok) {
    const rawErr = await res.text().catch(() => '');
    throw buildErrorFromResponse(res.status, rawErr, res.headers.get('retry-after'));
  }

  const resolvedModel = res.headers.get('x-kado-resolved-model') || model;
  const usedOverflowFallback = res.headers.get('x-kado-overflow-fallback') === 'true';

  return {
    ok: true,
    model: resolvedModel,
    usedOverflowFallback,
    latencyMs: Math.round(performance.now() - startedAt),
    message: usedOverflowFallback
      ? `Connected via automatic overflow fallback (${resolvedModel}).`
      : `Connected to Kado (${resolvedModel}) automatically via server.`,
  };
}
