import test from 'node:test';
import assert from 'node:assert/strict';
import { computeLineDiff } from './diff';

test('computeLineDiff detects added, removed, and unchanged lines accurately', () => {
  const before = ['Line A', 'Line B', 'Line C'].join('\n');
  const after = ['Line A', 'Line B edited', 'Line C', 'Line D'].join('\n');

  const diff = computeLineDiff(before, after);
  assert.equal(diff.unchangedCount, 2);
  assert.equal(diff.removedCount, 1);
  assert.equal(diff.addedCount, 2);
  assert.ok(diff.sideBySide.length >= 4);
});

test('computeLineDiff handles identical text with zero additions or removals', () => {
  const diff = computeLineDiff('Same line\nSecond line', 'Same line\nSecond line');
  assert.equal(diff.addedCount, 0);
  assert.equal(diff.removedCount, 0);
  assert.equal(diff.unchangedCount, 2);
});
