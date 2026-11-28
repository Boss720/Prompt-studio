export type DiffLineType = 'unchanged' | 'added' | 'removed';

export interface DiffLine {
  type: DiffLineType;
  content: string;
  oldLineNumber: number | null;
  newLineNumber: number | null;
}

export interface SideBySideRow {
  left: { lineNumber: number | null; content: string; type: 'unchanged' | 'removed' | 'empty' };
  right: { lineNumber: number | null; content: string; type: 'unchanged' | 'added' | 'empty' };
}

export interface DiffResult {
  lines: DiffLine[];
  sideBySide: SideBySideRow[];
  addedCount: number;
  removedCount: number;
  unchangedCount: number;
}

/**
 * Computes a deterministic line-level diff using Longest Common Subsequence (LCS).
 * Produces both Unified (`lines`) and Side-by-Side (`sideBySide`) representations.
 */
export function computeLineDiff(originalText: string, modifiedText: string): DiffResult {
  const oldLines = originalText === '' ? [] : originalText.split('\n');
  const newLines = modifiedText === '' ? [] : modifiedText.split('\n');
  const m = oldLines.length;
  const n = newLines.length;

  // Build DP table (for very large prompts > 800 lines, fall back to greedy anchor window to keep O(N) snappy)
  const rawOps: Array<{ type: DiffLineType; content: string }> = [];

  if (m * n <= 400_000) {
    const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
    for (let i = m - 1; i >= 0; i--) {
      for (let j = n - 1; j >= 0; j--) {
        if (oldLines[i] === newLines[j]) {
          dp[i][j] = dp[i + 1][j + 1] + 1;
        } else {
          dp[i][j] = dp[i + 1][j] >= dp[i][j + 1] ? dp[i + 1][j] : dp[i][j + 1];
        }
      }
    }

    let i = 0;
    let j = 0;
    while (i < m && j < n) {
      if (oldLines[i] === newLines[j]) {
        rawOps.push({ type: 'unchanged', content: oldLines[i] });
        i++;
        j++;
      } else if (dp[i + 1][j] >= dp[i][j + 1]) {
        rawOps.push({ type: 'removed', content: oldLines[i] });
        i++;
      } else {
        rawOps.push({ type: 'added', content: newLines[j] });
        j++;
      }
    }
    while (i < m) {
      rawOps.push({ type: 'removed', content: oldLines[i++] });
    }
    while (j < n) {
      rawOps.push({ type: 'added', content: newLines[j++] });
    }
  } else {
    // Linear fallback for extremely huge texts
    const maxLen = Math.max(m, n);
    for (let k = 0; k < maxLen; k++) {
      if (k < m && k < n && oldLines[k] === newLines[k]) {
        rawOps.push({ type: 'unchanged', content: oldLines[k] });
      } else {
        if (k < m) rawOps.push({ type: 'removed', content: oldLines[k] });
        if (k < n) rawOps.push({ type: 'added', content: newLines[k] });
      }
    }
  }

  let oldLineNum = 1;
  let newLineNum = 1;
  let addedCount = 0;
  let removedCount = 0;
  let unchangedCount = 0;

  const lines: DiffLine[] = rawOps.map((op) => {
    if (op.type === 'unchanged') {
      unchangedCount++;
      return {
        type: 'unchanged',
        content: op.content,
        oldLineNumber: oldLineNum++,
        newLineNumber: newLineNum++,
      };
    }
    if (op.type === 'removed') {
      removedCount++;
      return {
        type: 'removed',
        content: op.content,
        oldLineNumber: oldLineNum++,
        newLineNumber: null,
      };
    }
    addedCount++;
    return {
      type: 'added',
      content: op.content,
      oldLineNumber: null,
      newLineNumber: newLineNum++,
    };
  });

  // Pair adjacent removed + added blocks into aligned side-by-side rows
  const sideBySide: SideBySideRow[] = [];
  let idx = 0;
  while (idx < lines.length) {
    const line = lines[idx];
    if (line.type === 'unchanged') {
      sideBySide.push({
        left: { lineNumber: line.oldLineNumber, content: line.content, type: 'unchanged' },
        right: { lineNumber: line.newLineNumber, content: line.content, type: 'unchanged' },
      });
      idx++;
    } else {
      const removedBatch: DiffLine[] = [];
      const addedBatch: DiffLine[] = [];
      while (idx < lines.length && lines[idx].type !== 'unchanged') {
        if (lines[idx].type === 'removed') removedBatch.push(lines[idx]);
        else addedBatch.push(lines[idx]);
        idx++;
      }
      const pairCount = Math.max(removedBatch.length, addedBatch.length);
      for (let p = 0; p < pairCount; p++) {
        const rem = removedBatch[p];
        const add = addedBatch[p];
        sideBySide.push({
          left: rem
            ? { lineNumber: rem.oldLineNumber, content: rem.content, type: 'removed' }
            : { lineNumber: null, content: '', type: 'empty' },
          right: add
            ? { lineNumber: add.newLineNumber, content: add.content, type: 'added' }
            : { lineNumber: null, content: '', type: 'empty' },
        });
      }
    }
  }

  return { lines, sideBySide, addedCount, removedCount, unchangedCount };
}
