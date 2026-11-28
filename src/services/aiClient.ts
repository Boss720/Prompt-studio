import type {
  AIConfig,
  CritiqueScorecard,
  ImprovementAction,
  TonePreset,
} from '../types/prompt';

export interface ServerHealth {
  ok: boolean;
  hasDefaultGeminiKey: boolean;
  defaultModel: string;
}

export async function fetchServerHealth(): Promise<ServerHealth> {
  const res = await fetch('/api/health');
  if (!res.ok) {
    throw new Error('Could not reach Prompt Studio backend.');
  }
  return (await res.json()) as ServerHealth;
}

export async function testAIConnection(config: AIConfig): Promise<{
  ok: boolean;
  provider: string;
  model: string;
  latencyMs: number;
  message: string;
}> {
  const res = await fetch('/api/ai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ mode: 'test', config }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Connection test failed.');
  }
  return data;
}

export async function requestPromptImprovement(params: {
  action: ImprovementAction;
  systemPrompt: string;
  userPrompt: string;
  isSplitMode: boolean;
  targetField: 'user' | 'system';
  tone?: TonePreset;
  customInstruction?: string;
  critiqueContext?: string;
  config: AIConfig;
}): Promise<{
  output: string;
  provider: string;
  model: string;
  latencyMs: number;
  estimatedOutputTokens: number;
}> {
  const res = await fetch('/api/ai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: 'improve',
      ...params,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Prompt improvement failed.');
  }
  return data;
}

export async function requestPromptCritique(params: {
  systemPrompt: string;
  userPrompt: string;
  isSplitMode: boolean;
  config: AIConfig;
}): Promise<{
  scorecard: CritiqueScorecard;
  provider: string;
  model: string;
  latencyMs: number;
}> {
  const res = await fetch('/api/ai', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: 'critique',
      ...params,
    }),
  });
  const data = await res.json();
  if (!res.ok) {
    throw new Error(data.error || 'Prompt critique failed.');
  }
  return data;
}

export async function streamPlaygroundPrompt(
  params: {
    systemPrompt: string;
    userPrompt: string;
    isSplitMode: boolean;
    config: AIConfig;
  },
  callbacks: {
    onChunk: (text: string) => void;
    onDone: (meta: {
      text: string;
      provider: string;
      model: string;
      latencyMs: number;
      estimatedOutputTokens: number;
    }) => void;
    onError: (message: string) => void;
  },
  signal?: AbortSignal
): Promise<void> {
  const res = await fetch('/api/ai/stream', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mode: 'run',
      ...params,
    }),
    signal,
  });

  if (!res.ok) {
    let message = 'Playground execution failed.';
    try {
      const errData = await res.json();
      if (errData?.error) message = errData.error;
    } catch {
      // ignore
    }
    callbacks.onError(message);
    return;
  }

  if (!res.body) {
    callbacks.onError('Streaming response body unavailable.');
    return;
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const events = buffer.split('\n\n');
    buffer = events.pop() ?? '';

    for (const rawEvent of events) {
      const line = rawEvent
        .split('\n')
        .find((l) => l.startsWith('data: '));
      if (!line) continue;
      const jsonStr = line.slice(6);
      try {
        const evt = JSON.parse(jsonStr) as
          | { type: 'chunk'; text: string }
          | {
              type: 'done';
              meta: {
                text: string;
                provider: string;
                model: string;
                latencyMs: number;
                estimatedOutputTokens: number;
              };
            }
          | { type: 'error'; error: string };
        if (evt.type === 'chunk') {
          callbacks.onChunk(evt.text);
        } else if (evt.type === 'done') {
          callbacks.onDone(evt.meta);
        } else if (evt.type === 'error') {
          callbacks.onError(evt.error);
        }
      } catch {
        // Ignore malformed partial frame
      }
    }
  }
}
