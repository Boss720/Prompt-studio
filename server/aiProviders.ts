import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import type { AIConfig, CritiqueScorecard, ImprovementAction, TonePreset } from '../src/types/prompt';
import { validateExternalEndpointUrl } from './ssrfGuard';

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';
const FALLBACK_GEMINI_MODEL = 'gemini-3.1-flash-lite';

const GEMINI_4_MODELS = new Set([
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gemini-4-argon',
  'gemini-4-carbon',
]);

function isTransientUpstreamError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  return /\b503\b|UNAVAILABLE|high demand|overloaded|temporarily unavailable|ECONNRESET|ETIMEDOUT/i.test(msg);
}

async function sleep(ms: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, ms));
}

export interface AIRequestPayload {
  mode: 'improve' | 'critique' | 'run' | 'test';
  action?: ImprovementAction;
  tone?: TonePreset;
  customInstruction?: string;
  critiqueContext?: string;
  systemPrompt?: string;
  userPrompt?: string;
  isSplitMode?: boolean;
  targetField?: 'user' | 'system';
  config?: Partial<AIConfig>;
}

interface NormalizedConfig {
  provider: AIConfig['provider'];
  apiKey: string;
  model: string;
  baseUrl: string;
  temperature: number;
  maxTokens: number;
}

function normalizeConfig(input?: Partial<AIConfig>): NormalizedConfig {
  const provider: AIConfig['provider'] =
    input?.provider === 'gemini' ||
    input?.provider === 'openai' ||
    input?.provider === 'anthropic' ||
    input?.provider === 'custom_openai'
      ? input.provider
      : 'default_gemini';

  const temperature =
    typeof input?.temperature === 'number' && Number.isFinite(input.temperature)
      ? Math.min(2, Math.max(0, input.temperature))
      : 0.4;

  const maxTokens =
    typeof input?.maxTokens === 'number' && Number.isFinite(input.maxTokens)
      ? Math.min(16384, Math.max(128, Math.round(input.maxTokens)))
      : 2048;

  if (provider === 'default_gemini') {
    const serverKey = process.env.GEMINI_API_KEY || '';
    return {
      provider,
      apiKey: serverKey,
      model: DEFAULT_GEMINI_MODEL,
      baseUrl: '',
      temperature,
      maxTokens,
    };
  }

  const defaultModels: Record<Exclude<AIConfig['provider'], 'default_gemini'>, string> = {
    gemini: DEFAULT_GEMINI_MODEL,
    openai: 'gpt-4o-mini',
    anthropic: 'claude-3-5-sonnet-latest',
    custom_openai: 'openai/gpt-4o-mini',
  };

  return {
    provider,
    apiKey: typeof input?.apiKey === 'string' ? input.apiKey.trim() : '',
    model:
      typeof input?.model === 'string' && input.model.trim()
        ? input.model.trim().slice(0, 120)
        : defaultModels[provider],
    baseUrl: typeof input?.baseUrl === 'string' ? input.baseUrl.trim() : '',
    temperature,
    maxTokens,
  };
}

function estimateTokensServer(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const charEst = Math.ceil(trimmed.length / 4);
  const wordEst = Math.ceil(trimmed.split(/\s+/).filter(Boolean).length * 1.33);
  return Math.max(1, Math.round((charEst + wordEst) / 2));
}

function getImproveMetaInstruction(
  action: ImprovementAction,
  tone?: TonePreset,
  customInstruction?: string,
  critiqueContext?: string
): string {
  const baseRule =
    'You are an expert Staff Prompt Engineer. Return ONLY the rewritten prompt text—no preamble, no conversational commentary, no surrounding markdown code fences unless part of the prompt itself. Preserve all {{variable}} placeholders verbatim unless adding new helpful ones.';

  switch (action) {
    case 'enhance':
      return `${baseRule} Rewrite the prompt for maximum clarity, precision, structure, and LLM execution quality. Tighten ambiguous wording, clarify the goal, establish clear constraints, and specify a clean output format.`;
    case 'system_prompt':
      return `${baseRule} Convert the prompt into a production-ready System Prompt organized clearly into: Role, Objective, Context, Rules & Constraints, and Output Format.`;
    case 'shorten':
      return `${baseRule} Compress and shorten the prompt by 30% to 50% while retaining every essential instruction, constraint, {{variable}}, and output requirement. Eliminate filler and redundancy.`;
    case 'make_specific':
      return `${baseRule} Eliminate ambiguity, replace vague adjectives with concrete acceptance criteria, tighten constraints, and add explicit edge-case handling instructions.`;
    case 'few_shot':
      return `${baseRule} Keep the core instruction intact and append 2 to 3 crisp, high-signal few-shot Input/Output examples tailored precisely to the prompt's domain and format.`;
    case 'chain_of_thought':
      return `${baseRule} Enhance the prompt with clean, structured step-by-step reasoning instructions (Chain-of-Thought) so the model decomposes the problem, verifies assumptions, and checks edge cases before delivering its final answer.`;
    case 'structure_xml':
      return `${baseRule} Reorganize the prompt cleanly into semantic XML tags such as <role>, <objective>, <context>, <instructions>, <constraints>, and <output_format> without losing any original meaning or {{variables}}.`;
    case 'structure_markdown':
      return `${baseRule} Reorganize the prompt into crisp, scannable Markdown with clear ## headings, concise bullet points, and an explicit Output Format section.`;
    case 'adjust_tone':
      return `${baseRule} Adapt the prompt's tone, vocabulary, and target audience framing to be strictly "${tone || 'Technical'}" while preserving all core requirements and {{variables}}.`;
    case 'auto_fix':
      return `${baseRule} Apply every recommendation from the following prompt critique to produce a markedly stronger, high-scoring version of the prompt:\n\nCritique Findings:\n${critiqueContext || 'Improve clarity, specificity, context, constraints, and output format.'}`;
    case 'custom':
      return `${baseRule} Apply this exact refinement request to the prompt:\n"${(customInstruction || 'Improve overall clarity and precision.').slice(0, 1200)}"`;
  }
}

function createGeminiClient(apiKey: string): GoogleGenAI {
  if (!apiKey) {
    throw new Error(
      'Missing Gemini API key. Configure GEMINI_API_KEY in Settings > Secrets or add a custom key in API Settings.'
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function callProviderText(
  cfg: NormalizedConfig,
  systemInstruction: string,
  userMessage: string,
  options?: { jsonSchema?: boolean }
): Promise<{ text: string; provider: string; model: string }> {
  if (cfg.provider === 'default_gemini' || cfg.provider === 'gemini') {
    const ai = createGeminiClient(cfg.apiKey);

    const buildGeminiConfig = (modelName: string) => {
      const isGemini4 = GEMINI_4_MODELS.has(modelName);
      const configObj: Record<string, unknown> = {};
      if (systemInstruction.trim()) {
        configObj.systemInstruction = systemInstruction;
      }
      if (isGemini4) {
        // Use LOW thinking level for responsive prompt transformations & critiques
        configObj.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      } else {
        configObj.temperature = cfg.temperature;
        configObj.maxOutputTokens = cfg.maxTokens;
      }

      if (options?.jsonSchema) {
        configObj.responseMimeType = 'application/json';
        configObj.responseSchema = {
          type: Type.OBJECT,
          properties: {
            overallScore: { type: Type.NUMBER, description: 'Overall prompt quality score from 1 to 10.' },
            dimensions: {
              type: Type.OBJECT,
              properties: {
                clarity: { type: Type.INTEGER, description: 'Score 1-10 for clarity.' },
                specificity: { type: Type.INTEGER, description: 'Score 1-10 for specificity.' },
                context: { type: Type.INTEGER, description: 'Score 1-10 for context completeness.' },
                constraints: { type: Type.INTEGER, description: 'Score 1-10 for guardrails & constraints.' },
                outputFormat: { type: Type.INTEGER, description: 'Score 1-10 for output format clarity.' },
              },
              required: ['clarity', 'specificity', 'context', 'constraints', 'outputFormat'],
            },
            summary: { type: Type.STRING, description: 'Concise 2-sentence engineering assessment.' },
            strengths: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '2-3 specific strengths of the current prompt.',
            },
            recommendations: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: '3-5 concrete, actionable improvements.',
            },
          },
          required: ['overallScore', 'dimensions', 'summary', 'strengths', 'recommendations'],
        };
      }
      return configObj;
    };

    const modelsToTry =
      cfg.provider === 'default_gemini' && cfg.model === DEFAULT_GEMINI_MODEL
        ? [DEFAULT_GEMINI_MODEL, DEFAULT_GEMINI_MODEL, FALLBACK_GEMINI_MODEL]
        : [cfg.model, cfg.model];

    let lastErr: unknown = null;
    for (let attempt = 0; attempt < modelsToTry.length; attempt++) {
      const activeModel = modelsToTry[attempt];
      const configObj = buildGeminiConfig(activeModel);
      try {
        const response = await ai.models.generateContent({
          model: activeModel,
          contents: userMessage,
          config: Object.keys(configObj).length > 0 ? configObj : undefined,
        });
        const text = (response.text ?? '').trim();
        if (!text) {
          throw new Error('Model returned an empty response.');
        }
        return {
          text,
          provider: cfg.provider === 'default_gemini' ? 'Default Gemini' : 'Google Gemini (BYOK)',
          model: activeModel,
        };
      } catch (err: unknown) {
        lastErr = err;
        if (!isTransientUpstreamError(err) || attempt === modelsToTry.length - 1) {
          throw err;
        }
        await sleep(500 * (attempt + 1));
      }
    }
    throw lastErr ?? new Error('Gemini request failed.');
  }

  if (!cfg.apiKey) {
    throw new Error(`API key is required for provider "${cfg.provider}". Open API Settings to configure your key.`);
  }

  if (cfg.provider === 'openai' || cfg.provider === 'custom_openai') {
    let endpoint = 'https://api.openai.com/v1/chat/completions';
    if (cfg.provider === 'custom_openai') {
      const safeBase = await validateExternalEndpointUrl(cfg.baseUrl);
      endpoint = safeBase.endsWith('/chat/completions') ? safeBase : `${safeBase}/chat/completions`;
    }

    const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
    if (systemInstruction.trim()) {
      messages.push({ role: 'system', content: systemInstruction });
    }
    messages.push({ role: 'user', content: userMessage });

    const bodyPayload: Record<string, unknown> = {
      model: cfg.model,
      messages,
      temperature: cfg.temperature,
      max_tokens: cfg.maxTokens,
    };
    if (options?.jsonSchema) {
      bodyPayload.response_format = { type: 'json_object' };
    }

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify(bodyPayload),
      redirect: 'error',
      signal: AbortSignal.timeout(45000),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(formatUpstreamError(res.status, errBody, cfg.provider));
    }

    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim() ?? '';
    if (!text) {
      throw new Error('Upstream provider returned an empty completion.');
    }
    return {
      text,
      provider: cfg.provider === 'openai' ? 'OpenAI (BYOK)' : 'Custom OpenAI-Compatible (BYOK)',
      model: cfg.model,
    };
  }

  // Anthropic Claude
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': cfg.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: cfg.model,
      max_tokens: cfg.maxTokens,
      temperature: cfg.temperature,
      ...(systemInstruction.trim() ? { system: systemInstruction } : {}),
      messages: [{ role: 'user', content: userMessage }],
    }),
    redirect: 'error',
    signal: AbortSignal.timeout(45000),
  });

  if (!res.ok) {
    const errBody = await res.text().catch(() => '');
    throw new Error(formatUpstreamError(res.status, errBody, 'Anthropic'));
  }

  const data = (await res.json()) as {
    content?: Array<{ type?: string; text?: string }>;
  };
  const text = (data.content ?? [])
    .filter((c) => c.type === 'text' && typeof c.text === 'string')
    .map((c) => c.text)
    .join('')
    .trim();

  if (!text) {
    throw new Error('Anthropic returned an empty response.');
  }

  return {
    text,
    provider: 'Anthropic Claude (BYOK)',
    model: cfg.model,
  };
}

function formatUpstreamError(status: number, body: string, providerLabel: string): string {
  let detail = '';
  try {
    const parsed = JSON.parse(body) as { error?: { message?: string } | string; message?: string };
    if (typeof parsed.error === 'string') detail = parsed.error;
    else if (parsed.error?.message) detail = parsed.error.message;
    else if (parsed.message) detail = parsed.message;
  } catch {
    detail = body.slice(0, 200);
  }
  if (status === 401 || status === 403) {
    return `${providerLabel} authentication failed (${status}). Check your API key in Settings.${detail ? ` ${detail}` : ''}`;
  }
  if (status === 429) {
    return `${providerLabel} rate limit or quota exceeded (429). Wait a moment or check your billing plan.`;
  }
  return `${providerLabel} request failed (${status})${detail ? `: ${detail}` : '.'}`;
}

export async function handleAIRequest(payload: AIRequestPayload) {
  const startedAt = Date.now();
  const cfg = normalizeConfig(payload.config);

  if (payload.mode === 'test') {
    const result = await callProviderText(
      cfg,
      'Reply with the single word: OK',
      'Connection check.'
    );
    return {
      ok: true,
      provider: result.provider,
      model: result.model,
      latencyMs: Date.now() - startedAt,
      message: `Connected to ${result.provider} (${result.model})`,
    };
  }

  const rawSystem = typeof payload.systemPrompt === 'string' ? payload.systemPrompt.slice(0, 60000) : '';
  const rawUser = typeof payload.userPrompt === 'string' ? payload.userPrompt.slice(0, 60000) : '';
  const combinedSource = payload.isSplitMode
    ? [
        rawSystem.trim() ? `<system_prompt>\n${rawSystem.trim()}\n</system_prompt>` : '',
        rawUser.trim() ? `<user_prompt>\n${rawUser.trim()}\n</user_prompt>` : '',
      ]
        .filter(Boolean)
        .join('\n\n')
    : rawUser.trim();

  if (payload.mode === 'critique') {
    if (!combinedSource) {
      throw new Error('Write a prompt before running Critique & Score.');
    }

    const critiqueSystem =
      'You are a Principal Prompt Engineering Auditor. Evaluate the user prompt objectively on a 1–10 scale across Clarity, Specificity, Context, Constraints, and Output Format. Return strictly valid JSON with keys: overallScore (number 1-10), dimensions ({ clarity, specificity, context, constraints, outputFormat } integers 1-10), summary (string), strengths (string[]), recommendations (string[]).';

    const result = await callProviderText(
      cfg,
      critiqueSystem,
      `Evaluate this prompt:\n\n${combinedSource}`,
      { jsonSchema: true }
    );

    const parsed = parseCritiqueJson(result.text);
    const scorecard: CritiqueScorecard = {
      ...parsed,
      latencyMs: Date.now() - startedAt,
      model: result.model,
    };
    return {
      scorecard,
      provider: result.provider,
      model: result.model,
      latencyMs: Date.now() - startedAt,
    };
  }

  if (payload.mode === 'improve') {
    const targetText =
      payload.targetField === 'system' ? rawSystem.trim() : rawUser.trim() || rawSystem.trim();
    if (!targetText) {
      throw new Error('Enter a prompt before running an improvement action.');
    }
    const action: ImprovementAction = payload.action || 'enhance';
    const metaPrompt = getImproveMetaInstruction(
      action,
      payload.tone,
      payload.customInstruction,
      payload.critiqueContext
    );

    const result = await callProviderText(
      cfg,
      metaPrompt,
      `Original Prompt:\n\n${targetText}`
    );

    const cleanedOutput = stripOuterCodeFence(result.text);
    return {
      output: cleanedOutput,
      provider: result.provider,
      model: result.model,
      latencyMs: Date.now() - startedAt,
      estimatedOutputTokens: estimateTokensServer(cleanedOutput),
    };
  }

  // mode === 'run'
  if (!rawUser.trim() && !rawSystem.trim()) {
    throw new Error('Provide a prompt to run in the Playground.');
  }

  const result = await callProviderText(
    cfg,
    payload.isSplitMode ? rawSystem : '',
    rawUser.trim() || rawSystem.trim()
  );

  return {
    output: result.text,
    provider: result.provider,
    model: result.model,
    latencyMs: Date.now() - startedAt,
    estimatedOutputTokens: estimateTokensServer(result.text),
  };
}

/**
 * Streams Playground output chunks via callback. Uses native streaming for Gemini
 * and falls back cleanly for BYOK providers while reporting latency and tokens.
 */
export async function streamPlaygroundRun(
  payload: AIRequestPayload,
  onChunk: (chunkText: string) => void
): Promise<{
  text: string;
  provider: string;
  model: string;
  latencyMs: number;
  estimatedOutputTokens: number;
}> {
  const startedAt = Date.now();
  const cfg = normalizeConfig(payload.config);
  const rawSystem = typeof payload.systemPrompt === 'string' ? payload.systemPrompt.slice(0, 60000) : '';
  const rawUser = typeof payload.userPrompt === 'string' ? payload.userPrompt.slice(0, 60000) : '';

  if (!rawUser.trim() && !rawSystem.trim()) {
    throw new Error('Provide a prompt to run in the Playground.');
  }

  if (cfg.provider === 'default_gemini' || cfg.provider === 'gemini') {
    const ai = createGeminiClient(cfg.apiKey);
    const modelsToTry =
      cfg.provider === 'default_gemini' && cfg.model === DEFAULT_GEMINI_MODEL
        ? [DEFAULT_GEMINI_MODEL, FALLBACK_GEMINI_MODEL]
        : [cfg.model];

    let lastErr: unknown = null;
    for (let attempt = 0; attempt < modelsToTry.length; attempt++) {
      const activeModel = modelsToTry[attempt];
      const isGemini4 = GEMINI_4_MODELS.has(activeModel);
      const configObj: Record<string, unknown> = {};
      if (payload.isSplitMode && rawSystem.trim()) {
        configObj.systemInstruction = rawSystem;
      }
      if (isGemini4) {
        configObj.thinkingConfig = { thinkingLevel: ThinkingLevel.LOW };
      } else {
        configObj.temperature = cfg.temperature;
        configObj.maxOutputTokens = cfg.maxTokens;
      }

      try {
        const stream = await ai.models.generateContentStream({
          model: activeModel,
          contents: rawUser.trim() || rawSystem.trim(),
          config: Object.keys(configObj).length > 0 ? configObj : undefined,
        });

        let fullText = '';
        for await (const chunk of stream) {
          const piece = chunk.text ?? '';
          if (piece) {
            fullText += piece;
            onChunk(piece);
          }
        }

        return {
          text: fullText,
          provider: cfg.provider === 'default_gemini' ? 'Default Gemini' : 'Google Gemini (BYOK)',
          model: activeModel,
          latencyMs: Date.now() - startedAt,
          estimatedOutputTokens: estimateTokensServer(fullText),
        };
      } catch (err: unknown) {
        lastErr = err;
        if (!isTransientUpstreamError(err) || attempt === modelsToTry.length - 1) {
          throw err;
        }
        await sleep(500);
      }
    }
    throw lastErr ?? new Error('Streaming failed.');
  }

  // Non-Gemini BYOK providers: invoke callProviderText and emit result
  const res = await callProviderText(
    cfg,
    payload.isSplitMode ? rawSystem : '',
    rawUser.trim() || rawSystem.trim()
  );
  onChunk(res.text);
  return {
    text: res.text,
    provider: res.provider,
    model: res.model,
    latencyMs: Date.now() - startedAt,
    estimatedOutputTokens: estimateTokensServer(res.text),
  };
}

function stripOuterCodeFence(text: string): string {
  const trimmed = text.trim();
  const match = trimmed.match(/^```(?:markdown|md|xml|text|prompt)?\n([\s\S]*?)\n```$/i);
  return match ? match[1].trim() : trimmed;
}

function clampScore(value: unknown, fallback = 6): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return fallback;
  return Math.min(10, Math.max(1, Math.round(num * 10) / 10));
}

function parseCritiqueJson(rawText: string): Omit<CritiqueScorecard, 'latencyMs' | 'model'> {
  let cleaned = rawText.trim();
  const fenceMatch = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (fenceMatch) {
    cleaned = fenceMatch[1].trim();
  }
  const firstBrace = cleaned.indexOf('{');
  const lastBrace = cleaned.lastIndexOf('}');
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    cleaned = cleaned.slice(firstBrace, lastBrace + 1);
  }

  let parsed: Record<string, unknown>;
  try {
    parsed = JSON.parse(cleaned) as Record<string, unknown>;
  } catch {
    throw new Error('Could not parse structured critique JSON from model output. Please retry.');
  }

  const dims = (parsed.dimensions ?? {}) as Record<string, unknown>;
  const clarity = Math.round(clampScore(dims.clarity, 6));
  const specificity = Math.round(clampScore(dims.specificity, 6));
  const context = Math.round(clampScore(dims.context, 6));
  const constraints = Math.round(clampScore(dims.constraints, 5));
  const outputFormat = Math.round(clampScore(dims.outputFormat, 5));
  const avg = Math.round(((clarity + specificity + context + constraints + outputFormat) / 5) * 10) / 10;

  return {
    overallScore: clampScore(parsed.overallScore, avg),
    dimensions: { clarity, specificity, context, constraints, outputFormat },
    summary:
      typeof parsed.summary === 'string' && parsed.summary.trim()
        ? parsed.summary.trim()
        : 'Prompt evaluated across key clarity, constraint, and structure criteria.',
    strengths: Array.isArray(parsed.strengths)
      ? parsed.strengths.filter((s): s is string => typeof s === 'string').slice(0, 5)
      : [],
    recommendations: Array.isArray(parsed.recommendations)
      ? parsed.recommendations.filter((s): s is string => typeof s === 'string').slice(0, 6)
      : [],
  };
}
