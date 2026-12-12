import test from 'node:test';
import assert from 'node:assert/strict';
import { missingLine, parseUnfillable, unfillableHeading } from '../../src/features/orders/unfillableRules';

test('well-formed entries are kept, anything else is dropped, at most five', () => {
  const good = (n: number) => ({ orderId: `GV-${n}`, reference: `GV-${n}`, placedAt: 1000 + n, missing: [{ title: 'Face Cream', need: 2, have: 0 }] });
  const out = parseUnfillable([good(1), null, 'x', { orderId: '', missing: [] }, { orderId: 'GV-9', missing: [] }, good(2), good(3), good(4), good(5), good(6), good(7)]);
  assert.equal(out.length, 5);
  assert.deepEqual(out[0], { orderId: 'GV-1', reference: 'GV-1', placedAt: 1001, missing: [{ title: 'Face Cream', need: 2, have: 0 }] });
  assert.deepEqual(parseUnfillable(undefined), []);
  assert.deepEqual(parseUnfillable({}), []);
});

test('numbers and text are cleaned and no customer field survives', () => {
  const out = parseUnfillable([{ orderId: 'GV-1', placedAt: -5, customerName: 'A', phone: '9', missing: [{ title: '  Serum ', need: '2', have: 1.9 }, { title: '', need: 1, have: 0 }] }]);
  assert.deepEqual(out, [{ orderId: 'GV-1', reference: 'GV-1', placedAt: 0, missing: [{ title: 'Serum', need: 0, have: 1 }] }]);
  assert.equal(JSON.stringify(out).includes('phone'), false);
});

test('the lines and heading read plainly', () => {
  assert.equal(missingLine({ title: 'Face Cream', need: 2, have: 0 }), 'Face Cream: need 2, you have 0');
  assert.equal(unfillableHeading(0), null);
  assert.equal(unfillableHeading(1), 'An order is waiting that you cannot fill');
  assert.equal(unfillableHeading(3), '3 orders are waiting that you cannot fill');
});
