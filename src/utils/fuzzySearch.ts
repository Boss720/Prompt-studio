import type { PromptItem } from '../types/prompt';

/**
 * Computes a lightweight fuzzy match score for a single query token against a target string.
 * Higher score = stronger match. Returns 0 when token does not match.
 */
function scoreTokenAgainstText(token: string, text: string): number {
  if (!token || !text) return 0;
  const hay = text.toLowerCase();
  const needle = token.toLowerCase();

  // Exact match
  if (hay === needle) return 100;
  // Prefix match
  if (hay.startsWith(needle)) return 85;
  // Word boundary prefix match
  const wordBoundaryIdx = hay.indexOf(` ${needle}`);
  if (wordBoundaryIdx !== -1) return 75;
  // Substring match
  const subIdx = hay.indexOf(needle);
  if (subIdx !== -1) return Math.max(45, 65 - Math.min(20, Math.floor(subIdx / 6)));

  // Ordered subsequence fuzzy match (handles typos / abbreviations like "cdrv" -> "code review")
  let tIdx = 0;
  let consecutive = 0;
  let maxConsecutive = 0;
  let firstMatchIdx = -1;
  for (let i = 0; i < hay.length && tIdx < needle.length; i++) {
    if (hay[i] === needle[tIdx]) {
      if (firstMatchIdx === -1) firstMatchIdx = i;
      tIdx++;
      consecutive++;
      if (consecutive > maxConsecutive) maxConsecutive = consecutive;
    } else {
      consecutive = 0;
    }
  }

  if (tIdx === needle.length && needle.length >= 2) {
    const densityBonus = Math.round((maxConsecutive / needle.length) * 20);
    const proximityBonus = firstMatchIdx < 20 ? 10 : 0;
    return 15 + densityBonus + proximityBonus;
  }

  return 0;
}

/**
 * Scores a PromptItem against a multi-word fuzzy search query across title, tags, category,
 * description, and prompt body. Every token must match at least one field.
 */
export function scorePromptFuzzy(prompt: PromptItem, rawQuery: string): number {
  const tokens = rawQuery
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean);

  if (tokens.length === 0) return 1;

  let totalScore = 0;
  const tagsJoined = prompt.tags.join(' ');
  const body = prompt.isSplitMode
    ? `${prompt.systemPrompt}\n${prompt.userPrompt}`
    : prompt.userPrompt;

  for (const token of tokens) {
    const titleScore = scoreTokenAgainstText(token, prompt.title) * 3.0;
    const tagScore = scoreTokenAgainstText(token, tagsJoined) * 2.4;
    const catScore = scoreTokenAgainstText(token, prompt.category) * 1.8;
    const descScore = scoreTokenAgainstText(token, prompt.description) * 1.4;
    const bodyScore = scoreTokenAgainstText(token, body.slice(0, 2500)) * 0.8;

    const bestFieldScore = Math.max(titleScore, tagScore, catScore, descScore, bodyScore);
    if (bestFieldScore === 0) {
      return 0;
    }
    totalScore += bestFieldScore;
  }

  return totalScore;
}

export function fuzzyFilterPrompts(prompts: PromptItem[], query: string): PromptItem[] {
  const trimmed = query.trim();
  if (!trimmed) return prompts;

  const scored: Array<{ item: PromptItem; score: number }> = [];
  for (const item of prompts) {
    const score = scorePromptFuzzy(item, trimmed);
    if (score > 0) {
      scored.push({ item, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.map((entry) => entry.item);
}
