import type { LinterIssue } from '../types/prompt';
import { estimateTokens, extractPromptVariables } from './templateEngine';

const VAGUE_PHRASES: Array<{ pattern: RegExp; term: string }> = [
  { pattern: /\b(make it good|do a good job|be good)\b/i, term: 'good' },
  { pattern: /\b(something nice|nice and|looks nice)\b/i, term: 'nice' },
  { pattern: /\b(etc\.?|and so on|and more)\b/i, term: 'etc. / open-ended list' },
  { pattern: /\b(some stuff|some things|various things)\b/i, term: 'vague nouns (stuff/things)' },
  { pattern: /\b(maybe|perhaps|sort of|kind of)\b/i, term: 'hedging language' },
  { pattern: /\b(asap|very detailed|super clean)\b/i, term: 'subjective intensifier' },
];

const CONSTRAINT_SIGNALS =
  /(?:<constraints>|<rules>|\b(?:must not|do not|don't|never|avoid|only|strictly|limit|maximum|minimum|at most|at least|no more than|constraint|constraints|rule|rules|guardrail|guardrails)\b)/i;

const OUTPUT_FORMAT_SIGNALS =
  /(?:<output_format>|<output>|<format>|\b(?:json|markdown|table|bullet|yaml|xml|csv|schema|format|structure|sections|headings|return only|output format|deliverables)\b)/i;

const ROLE_SIGNALS =
  /(?:<role>|\b(?:you are|act as|role|persona|expert|engineer|editor|analyst|tutor|architect|strategist|specialist)\b)/i;

/**
 * Instant, zero-API-cost offline prompt linter.
 * Flags unfilled variables, vague phrasing, missing constraints, missing output format,
 * excessive length, and missing persona in split system mode.
 */
export function lintPrompt(
  systemPrompt: string,
  userPrompt: string,
  isSplitMode: boolean,
  variableValues: Record<string, string> = {}
): LinterIssue[] {
  const issues: LinterIssue[] = [];
  const combined = isSplitMode
    ? `${systemPrompt}\n${userPrompt}`.trim()
    : userPrompt.trim();

  if (!combined) {
    issues.push({
      id: 'empty-prompt',
      severity: 'info',
      category: 'clarity',
      title: 'Prompt is empty',
      detail: 'Start typing instructions or load a template from the Prompt Library.',
    });
    return issues;
  }

  // 1. Unfilled {{variables}}
  const vars = extractPromptVariables(systemPrompt, userPrompt, isSplitMode);
  const unfilled = vars.filter((v) => !variableValues[v]?.trim());
  if (unfilled.length > 0) {
    issues.push({
      id: 'unfilled-vars',
      severity: 'warning',
      category: 'variables',
      title: `${unfilled.length} unfilled variable${unfilled.length === 1 ? '' : 's'}`,
      detail: `Fill ${unfilled.slice(0, 4).map((v) => `{{${v}}}`).join(', ')}${unfilled.length > 4 ? '…' : ''} in the Variables tab before running or copying compiled output.`,
    });
  }

  // 2. Very short prompt
  const tokens = estimateTokens(combined);
  if (tokens < 12) {
    issues.push({
      id: 'too-brief',
      severity: 'warning',
      category: 'clarity',
      title: 'Very brief instruction',
      detail: 'Prompts under ~12 tokens often produce generic results. Add goal, audience, or format details.',
    });
  }

  // 3. Overly long instructions
  if (tokens > 1800) {
    issues.push({
      id: 'too-long',
      severity: 'warning',
      category: 'length',
      title: `Long prompt (~${tokens.toLocaleString()} tokens)`,
      detail: 'Dense instructions can dilute model attention. Try "Shorten & Compress" or split into XML sections.',
    });
  }

  // 4. Vague phrasing detection
  const matchedVague: string[] = [];
  for (const { pattern, term } of VAGUE_PHRASES) {
    if (pattern.test(combined)) {
      matchedVague.push(term);
    }
  }
  if (matchedVague.length > 0) {
    issues.push({
      id: 'vague-phrasing',
      severity: 'warning',
      category: 'clarity',
      title: 'Vague phrasing detected',
      detail: `Found ambiguous wording (${matchedVague.slice(0, 3).join(', ')}). Replace with concrete, measurable criteria.`,
    });
  }

  // 5. Missing explicit constraints (only flag when prompt has real substance >= 20 tokens)
  if (tokens >= 20 && !CONSTRAINT_SIGNALS.test(combined)) {
    issues.push({
      id: 'missing-constraints',
      severity: 'info',
      category: 'constraints',
      title: 'No explicit constraints',
      detail: 'Specify what to avoid, word/length bounds, or edge-case behavior to tighten reliability.',
    });
  }

  // 6. Missing output format specification
  if (tokens >= 20 && !OUTPUT_FORMAT_SIGNALS.test(combined)) {
    issues.push({
      id: 'missing-format',
      severity: 'info',
      category: 'format',
      title: 'Output format unspecified',
      detail: 'Define the desired response shape (e.g., Markdown sections, JSON schema, table, or concise bullets).',
    });
  }

  // 7. Split mode system prompt checks
  if (isSplitMode) {
    if (!systemPrompt.trim()) {
      issues.push({
        id: 'empty-system',
        severity: 'warning',
        category: 'structure',
        title: 'System prompt is empty',
        detail: 'In Split Mode, define the role, rules, and output contract inside the System Prompt pane.',
      });
    } else if (!ROLE_SIGNALS.test(systemPrompt)) {
      issues.push({
        id: 'missing-role',
        severity: 'info',
        category: 'structure',
        title: 'No explicit role in System Prompt',
        detail: 'Opening with a clear role or persona anchors tone and domain expertise.',
      });
    }
  }

  return issues;
}
