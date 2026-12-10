import test from 'node:test';
import assert from 'node:assert/strict';
import { headerTopInset } from '../../src/theme/safeArea';

test('uses the reported top inset so the header clears the status bar', () => {
  assert.equal(headerTopInset(24), 24);
  assert.equal(headerTopInset(47.3), 48);
});

test('no inset (window already below the status bar) adds no band', () => {
  assert.equal(headerTopInset(0), 0);
  assert.equal(headerTopInset(undefined), 0);
  assert.equal(headerTopInset(NaN), 0);
  assert.equal(headerTopInset(-3), 0);
});
