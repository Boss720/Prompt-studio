import test from 'node:test';
import assert from 'node:assert/strict';
import {
  compileTemplate,
  estimateTokens,
  extractPromptVariables,
  extractVariables,
  formatPromptForCopy,
  getPromptMetrics,
} from './templateEngine';

test('extractVariables deduplicates while preserving order and trimming whitespace', () => {
  const vars = extractVariables('Hello {{ user_name }}, review {{language}} for {{user_name}} in {{env.name}}.');
  assert.deepEqual(vars, ['user_name', 'language', 'env.name']);
});

test('extractPromptVariables respects split mode vs single mode', () => {
  const sys = 'You are an expert in {{domain}}.';
  const usr = 'Explain {{topic}} to {{audience}}.';
  assert.deepEqual(extractPromptVariables(sys, usr, true), ['domain', 'topic', 'audience']);
  assert.deepEqual(extractPromptVariables(sys, usr, false), ['topic', 'audience']);
});

test('compileTemplate substitutes filled variables and preserves unfilled placeholders', () => {
  const result = compileTemplate('Write {{tone}} copy for {{product}} targeting {{icp}}.', {
    tone: 'concise',
    product: 'Prompt Studio',
    icp: '',
  });
  assert.equal(result, 'Write concise copy for Prompt Studio targeting {{icp}}.');
});

test('estimateTokens and getPromptMetrics calculate live telemetry accurately', () => {
  assert.equal(estimateTokens(''), 0);
  const metrics = getPromptMetrics(
    'You are a {{role}}.',
    'Review {{code}} carefully.',
    true,
    { role: 'Staff Engineer' }
  );
  assert.equal(metrics.variableCount, 2);
  assert.equal(metrics.unfilledCount, 1);
  assert.ok(metrics.words >= 7);
  assert.ok(metrics.estimatedTokens > 0);
});

test('formatPromptForCopy outputs valid API JSON with system and user messages', () => {
  const jsonStr = formatPromptForCopy(
    {
      title: 'Test Prompt',
      isSplitMode: true,
      systemPrompt: 'Role: {{role}}',
      userPrompt: 'Task: {{task}}',
    },
    'api_json',
    { role: 'Editor', task: 'Polish draft' }
  );
  const parsed = JSON.parse(jsonStr);
  assert.equal(parsed.messages.length, 2);
  assert.equal(parsed.messages[0].role, 'system');
  assert.equal(parsed.messages[0].content, 'Role: Editor');
  assert.equal(parsed.messages[1].content, 'Task: Polish draft');
});
