import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  fastLowStockLine, normalizeOffers, normalizeRecommendations, normalizeRestock, restockShareText, soldBeforeLine, validUntilLabel,
} from '../../src/services/vendorApi/insightsRules.ts';

test('recommendations: bad input gives empty, not enough history', () => {
  const r = normalizeRecommendations(null);
  assert.equal(r.enoughHistory, false);
  assert.deepEqual(r.fastLowStock, []);
  assert.deepEqual(r.soldBeforeUnavailable, []);
});

test('recommendations keep sent figures and drop rows without id or name', () => {
  const r = normalizeRecommendations({
    ok: true, ordersConsidered: 40, truncated: true, enoughHistory: true, minOrdersNeeded: 20,
    fastLowStock: [{ productId: 'p1', name: 'Serum', soldLast30: 12, stock: 4, daysCover: 10 }, { name: 'x' }],
    soldBeforeUnavailable: [{ productId: 'p2', name: 'Cream', soldLast30: 5, stock: null, reason: 'not_listed' }, { productId: 'p3', name: 'Gel', soldLast30: 2, stock: 0, reason: 'weird' }],
  });
  assert.equal(r.fastLowStock.length, 1);
  assert.equal(r.truncated, true);
  assert.equal(r.soldBeforeUnavailable[0].stock, null);
  assert.equal(r.soldBeforeUnavailable[1].reason, 'out_of_stock');
  assert.equal(r.soldBeforeUnavailable[1].stock, 0);
});

test('stock lines show the numbers behind them', () => {
  assert.equal(fastLowStockLine({ productId: 'p', name: 'n', soldLast30: 12, stock: 4, daysCover: 10 }), 'Sold 12 in 30 days, 4 left, about 10 days of stock');
  assert.equal(fastLowStockLine({ productId: 'p', name: 'n', soldLast30: 30, stock: 1, daysCover: 0.4 }), 'Sold 30 in 30 days, 1 left, about 1 day of stock');
  assert.equal(soldBeforeLine({ productId: 'p', name: 'n', soldLast30: 3, stock: 0, reason: 'out_of_stock' }), 'Sold 3 in 30 days, out of stock now');
  assert.equal(soldBeforeLine({ productId: 'p', name: 'n', soldLast30: 3, stock: null, reason: 'not_listed' }), 'Sold 3 in 30 days, not on your list now');
});

test('restock list: reads items and builds one share line each', () => {
  const r = normalizeRestock({ defaultThreshold: 5, items: [{ productId: 'a', name: 'Serum', stock: 2, threshold: 5, soldLast30: 9 }, { productId: 'b' }] });
  assert.equal(r.defaultThreshold, 5);
  assert.equal(r.items.length, 1);
  const text = restockShareText(r.items);
  assert.equal(text.split('\n').length, 2);
  assert.ok(text.includes('Serum: 2 left, sold 9 in the last 30 days'));
  assert.equal(restockShareText([]), '');
  assert.deepEqual(normalizeRestock(undefined).items, []);
});

test('offers: tolerant reading, code and date optional', () => {
  const o = normalizeOffers({ offers: [
    { id: 'c1', type: 'COUPON', title: 'Welcome', description: '10% off', code: 'GLOW10', validUntil: '2026-12-31T18:00:00.000Z', appliesToAllProducts: true, yourProducts: [] },
    { id: 'p1', type: 'PROMO', title: 'Sale', description: '', code: null, validUntil: null, appliesToAllProducts: false, yourProducts: [{ productId: 'x', name: 'Serum' }, { productId: '' }] },
    { title: 'no id' },
  ] });
  assert.equal(o.length, 2);
  assert.equal(o[0].code, 'GLOW10');
  assert.equal(o[1].code, null);
  assert.equal(o[1].yourProducts.length, 1);
  assert.deepEqual(normalizeOffers(null), []);
});

test('valid until label uses India date', () => {
  assert.equal(validUntilLabel('2026-12-31T19:00:00.000Z'), 'Valid until 1 Jan 2027');
  assert.equal(validUntilLabel(null), null);
  assert.equal(validUntilLabel('nonsense'), null);
});
