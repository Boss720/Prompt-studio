import test from 'node:test';
import assert from 'node:assert/strict';
import { lintPrompt } from './linter';

test('lintPrompt detects empty prompt', () => {
  const issues = lintPrompt('', '   ', false);
  assert.equal(issues.length, 1);
  assert.equal(issues[0].id, 'empty-prompt');
});

test('lintPrompt flags unfilled variables and vague phrasing', () => {
  const issues = lintPrompt(
    '',
    'Please make it good and cover various things, etc. for {{audience}} about {{topic}}.',
    false,
    { audience: 'engineers' }
  );
  const ids = new Set(issues.map((i) => i.id));
  assert.ok(ids.has('unfilled-vars'));
  assert.ok(ids.has('vague-phrasing'));
  assert.ok(ids.has('missing-constraints'));
  assert.ok(ids.has('missing-format'));
});

test('lintPrompt stays clean on well-structured prompts with filled variables', () => {
  const issues = lintPrompt(
    'You are a Principal Engineer. Never fabricate facts. Return valid JSON.',
    'Analyze {{incident}} and output a JSON summary with max 3 root causes.',
    true,
    { incident: 'API latency spike' }
  );
  assert.equal(issues.length, 0);
});

test('lintPrompt recognizes XML <role>, <constraints>, and <output_format> tags', () => {
  const issues = lintPrompt(
    '<role>Staff Engineer</role><constraints>Never nitpick style.</constraints><output_format>1. Verdict\n2. Blocking issues</output_format>',
    'Review {{language}} code for {{service}}.',
    true,
    { language: 'TypeScript', service: 'Auth API' }
  );
  assert.equal(issues.length, 0);
});
