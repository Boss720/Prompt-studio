import type { PromptItem } from '../types/prompt';

const VARIABLE_REGEX = /\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g;

/**
 * Extracts unique {{variable}} placeholder names in first-seen order.
 */
export function extractVariables(text: string): string[] {
  if (!text) return [];
  const seen = new Set<string>();
  const result: string[] = [];
  let match: RegExpExecArray | null;
  const regex = new RegExp(VARIABLE_REGEX.source, 'g');
  while ((match = regex.exec(text)) !== null) {
    const name = match[1].trim();
    if (name && !seen.has(name)) {
      seen.add(name);
      result.push(name);
    }
  }
  return result;
}

/**
 * Converts a placeholder key like "target_audience" or "productName" into
 * a friendly label like "Target Audience" or "Product Name".
 */
export function formatVariableLabel(name: string): string {
  const spaced = name
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[._-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!spaced) return name;
  return spaced
    .split(' ')
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

/**
 * Extracts variables across both system and user prompts when in split mode.
 */
export function extractPromptVariables(
  systemPrompt: string,
  userPrompt: string,
  isSplitMode: boolean
): string[] {
  const combined = isSplitMode ? `${systemPrompt}\n${userPrompt}` : userPrompt;
  return extractVariables(combined);
}

/**
 * Replaces {{variable}} tokens with user-provided values.
 * Leaves placeholder intact if value is empty or undefined.
 */
export function compileTemplate(
  text: string,
  values: Record<string, string>
): string {
  if (!text) return '';
  return text.replace(VARIABLE_REGEX, (fullMatch, rawName: string) => {
    const name = rawName.trim();
    const val = values[name];
    if (val !== undefined && val !== '') {
      return val;
    }
    return fullMatch;
  });
}

/**
 * Estimates token count using a calibrated hybrid character + word heuristic
 * (~4 chars/token for prose, adjusted for punctuation & code syntax).
 */
export function estimateTokens(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  const charEstimate = Math.ceil(trimmed.length / 4);
  const words = trimmed.split(/\s+/).filter(Boolean).length;
  const wordEstimate = Math.ceil(words * 1.33);
  return Math.max(1, Math.round((charEstimate + wordEstimate) / 2));
}

export interface PromptMetrics {
  words: number;
  characters: number;
  estimatedTokens: number;
  lines: number;
  variableCount: number;
  unfilledCount: number;
}

export function getPromptMetrics(
  systemPrompt: string,
  userPrompt: string,
  isSplitMode: boolean,
  variableValues: Record<string, string> = {}
): PromptMetrics {
  const activeText = isSplitMode
    ? [systemPrompt, userPrompt].filter(Boolean).join('\n\n')
    : userPrompt;

  const trimmed = activeText.trim();
  const words = trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
  const characters = activeText.length;
  const lines = activeText ? activeText.split('\n').length : 0;
  const estimatedTokens = estimateTokens(activeText);
  const vars = extractPromptVariables(systemPrompt, userPrompt, isSplitMode);
  const unfilledCount = vars.filter((v) => !variableValues[v]?.trim()).length;

  return {
    words,
    characters,
    estimatedTokens,
    lines,
    variableCount: vars.length,
    unfilledCount,
  };
}

export type CopyExportFormat = 'raw' | 'markdown' | 'api_json';

export function formatPromptForCopy(
  prompt: Pick<PromptItem, 'title' | 'systemPrompt' | 'userPrompt' | 'isSplitMode'>,
  format: CopyExportFormat,
  variableValues?: Record<string, string>
): string {
  const sys = variableValues
    ? compileTemplate(prompt.systemPrompt, variableValues)
    : prompt.systemPrompt;
  const usr = variableValues
    ? compileTemplate(prompt.userPrompt, variableValues)
    : prompt.userPrompt;

  if (format === 'raw') {
    if (prompt.isSplitMode && sys.trim()) {
      return `[SYSTEM]\n${sys.trim()}\n\n[USER]\n${usr.trim()}`;
    }
    return usr;
  }

  if (format === 'markdown') {
    const sections: string[] = [`# ${prompt.title || 'Untitled Prompt'}`];
    if (prompt.isSplitMode && sys.trim()) {
      sections.push(`## System Prompt\n\n${sys.trim()}`);
      sections.push(`## User Prompt\n\n${usr.trim()}`);
    } else {
      sections.push(usr.trim());
    }
    return sections.join('\n\n');
  }

  // api_json
  const messages: Array<{ role: 'system' | 'user'; content: string }> = [];
  if (prompt.isSplitMode && sys.trim()) {
    messages.push({ role: 'system', content: sys.trim() });
  }
  if (usr.trim()) {
    messages.push({ role: 'user', content: usr.trim() });
  }
  return JSON.stringify(
    {
      model: 'kado',
      messages,
    },
    null,
    2
  );
}
