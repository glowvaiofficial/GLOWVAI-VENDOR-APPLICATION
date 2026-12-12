import { strict as assert } from 'node:assert';
import test from 'node:test';
import { attemptTimeout, needsWarm } from '../../src/services/vendorApi/timeouts';

test('repeat-safe calls give up on a silent connection quickly, then allow more time', () => {
  assert.equal(attemptTimeout(true, 0), 5000);
  assert.equal(attemptTimeout(true, 1), 8000);
  assert.equal(attemptTimeout(true, 5), 12000);
  assert.equal(attemptTimeout(false, 0), 12000);
});
test('a write after a quiet spell warms the connection first', () => {
  assert.equal(needsWarm(0, 100_000), true);
  assert.equal(needsWarm(80_000, 100_000), false);
});
