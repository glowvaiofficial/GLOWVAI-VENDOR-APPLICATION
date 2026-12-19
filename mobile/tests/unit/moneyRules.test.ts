import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  canGoForward, entryLabel, lastDays, monthLabel, monthOf, normalizeLedger, normalizeSettlementDetail, normalizeSettlementList,
  normalizeStatement, payoutStatusLabel, shiftMonth,
} from '../../src/services/vendorApi/moneyRules.ts';

test('settlement list: empty and bad input give no rows', () => {
  assert.deepEqual(normalizeSettlementList({}).settlements, []);
  assert.deepEqual(normalizeSettlementList(null).settlements, []);
  assert.equal(normalizeSettlementList({ settlements: [{ netPayout: 5 }] }).settlements.length, 0);
});

test('settlement list keeps UTR and paid date only as sent', () => {
  const r = normalizeSettlementList({ settlements: [{ id: 'SET-1', status: 'RELEASED', netPayout: 90, utr: ' U1 ', paidAt: 5 }, { id: 'SET-2', status: 'WEIRD', netPayout: 1 }], nextCursor: '20' });
  assert.equal(r.settlements[0].utr, 'U1');
  assert.equal(r.settlements[1].status, null);
  assert.equal(r.settlements[1].utr, null);
  assert.equal(r.nextCursor, '20');
  assert.equal(payoutStatusLabel('RELEASED'), 'Paid');
});

test('settlement detail reads orders and truncation', () => {
  const d = normalizeSettlementDetail({ settlement: { id: 'SET-1', status: 'PENDING' }, orders: [{ orderId: 'A', itemCount: 2, itemsValue: 50 }, {}], ordersTotal: 150, ordersTruncated: true });
  assert.equal(d.orders.length, 1);
  assert.equal(d.ordersTotal, 150);
  assert.equal(d.ordersTruncated, true);
});

test('ledger drops unknown entry types and keeps the balance', () => {
  const l = normalizeLedger({ openingBalance: 10, entries: [{ id: 'sale:A', type: 'SALE', at: 1, amount: 100, orderId: 'A', balance: 110 }, { id: 'x', type: 'FEE', amount: 5 }] });
  assert.equal(l.entries.length, 1);
  assert.equal(l.entries[0].balance, 110);
  assert.equal(entryLabel(l.entries[0]), 'Sale, order A');
  assert.equal(normalizeLedger(undefined).entries.length, 0);
});

test('statement defaults carry the no-tax note', () => {
  const s = normalizeStatement({});
  assert.equal(s.netSales, 0);
  assert.match(s.taxNote, /does not add tax/);
  assert.equal(normalizeStatement({ payoutsReceived: { count: 2, netPaid: 9 } }).payoutsReceived.netPaid, 9);
});

test('month helpers use India time', () => {
  // 18:30 UTC on 30 Nov is already 1 Dec in India.
  assert.equal(monthOf(Date.parse('2026-11-30T18:30:00Z')), '2026-12');
  assert.equal(monthOf(Date.parse('2026-11-30T18:29:00Z')), '2026-11');
  assert.equal(shiftMonth('2026-01', -1), '2025-12');
  assert.equal(shiftMonth('2026-12', 1), '2027-01');
  assert.equal(monthLabel('2026-12'), 'December 2026');
  const now = Date.parse('2026-12-19T00:00:00Z');
  assert.equal(canGoForward('2026-12', now), false);
  assert.equal(canGoForward('2026-11', now), true);
  assert.deepEqual(lastDays(30, now), { from: '2026-11-20', to: '2026-12-19' });
});
