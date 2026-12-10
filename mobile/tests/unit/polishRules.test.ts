import { test } from 'node:test';
import assert from 'node:assert/strict';
import { documentsComplete, pinMismatch, verificationView } from '../../src/features/profile/polishRules.ts';
import { contactPrefill } from '../../src/features/onboarding/validation.ts';
import { buildRows } from '../../src/features/catalog/stock.ts';

test('contact mobile prefills from the sign-in phone only when the draft has none', () => {
  assert.equal(contactPrefill('', '+919876543210'), '9876543210');
  assert.equal(contactPrefill(undefined, '+91 98765 43210'), '9876543210');
  assert.equal(contactPrefill('9123456780', '+919876543210'), '9123456780');
  assert.equal(contactPrefill('', ''), '');
  assert.equal(contactPrefill('', '+1234'), '');
});

const base: any = { label: 'Approved', tone: 'success', banner: null };
test('verification never says Approved while documents are missing', () => {
  assert.equal(verificationView(base, 'APPROVED_ACTIVE', true).label, 'Approved');
  assert.equal(verificationView(base, 'APPROVED_ACTIVE', null).label, 'Approved');
  const v = verificationView(base, 'APPROVED_ACTIVE', false);
  assert.notEqual(v.label, 'Approved');
  assert.equal(v.tone, 'warning');
  assert.equal(verificationView({ label: 'Suspended', tone: 'danger', banner: null }, 'SUSPENDED', false).label, 'Suspended');
  assert.ok(documentsComplete([{ status: 'uploaded' }, { status: 'uploaded' }]));
  assert.ok(!documentsComplete([{ status: 'uploaded' }, { status: 'missing' }]));
  assert.ok(!documentsComplete([]));
});

test('pin mismatch only when the pin is clearly in another city', () => {
  assert.ok(!pinMismatch('Bengaluru', { latitude: 12.97, longitude: 77.59 }));
  assert.ok(pinMismatch('Bengaluru', { latitude: 19.07, longitude: 72.87 }));
  assert.ok(!pinMismatch('Smalltown', { latitude: 19.07, longitude: 72.87 }));
  assert.ok(!pinMismatch('', { latitude: 19.07, longitude: 72.87 }));
  assert.ok(!pinMismatch('Mumbai', null));
});

test('buildRows survives missing inventory and malformed products', () => {
  const good: any = { id: 'a', productName: 'A', pictures: undefined };
  const rows = buildRows([good, null as any, { id: '' } as any], null);
  assert.equal(rows.length, 1);
  assert.deepEqual(rows[0].product.pictures, []);
  assert.equal(rows[0].state, 'not_stocked');
  assert.equal(buildRows(undefined, undefined).length, 0);
});
