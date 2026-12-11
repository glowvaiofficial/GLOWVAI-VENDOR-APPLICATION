import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  filterCounts,
  filterReturns,
  isOpenStatus,
  itemLine,
  normalizeReturns,
  orderRef,
  reasonLabel,
  statusLabel,
  statusTone,
  typeLabel,
  type ReturnStatus,
} from '../../src/services/vendorApi/returnsRules.ts';
import {
  averageText,
  barPercent,
  filledStars,
  normalizeReviews,
  reviewCountText,
} from '../../src/services/vendorApi/reviewsRules.ts';

const mk = (status: ReturnStatus) => normalizeReturns({ returns: [{ returnId: status, orderId: 'o1', status }] })[0];

test('Open and Closed filters split the statuses as agreed', () => {
  const open: ReturnStatus[] = ['REQUESTED', 'APPROVED', 'PICKUP_SCHEDULED', 'RECEIVED', 'REPLACEMENT_SHIPPED'];
  const closed: ReturnStatus[] = ['REJECTED', 'REFUNDED', 'CLOSED'];
  const all = [...open, ...closed].map(mk);
  assert.deepEqual(filterReturns(all, 'open').map(r => r.status), open);
  assert.deepEqual(filterReturns(all, 'closed').map(r => r.status), closed);
  assert.equal(filterReturns(all, 'all').length, 8);
  assert.deepEqual(filterCounts(all), { all: 8, open: 5, closed: 3 });
  assert.equal(isOpenStatus(null), true);
});

test('status, type and reason labels and tones', () => {
  assert.equal(statusTone('REQUESTED'), 'warning');
  assert.equal(statusTone('RECEIVED'), 'warning');
  assert.equal(statusTone('REFUNDED'), 'success');
  assert.equal(statusTone('REPLACEMENT_SHIPPED'), 'success');
  assert.equal(statusTone('CLOSED'), 'success');
  assert.equal(statusTone('REJECTED'), 'danger');
  assert.equal(statusTone(null), 'neutral');
  assert.equal(statusLabel('PICKUP_SCHEDULED'), 'Pickup planned');
  assert.equal(statusLabel(null), 'Being checked');
  assert.equal(typeLabel('RETURN'), 'Return');
  assert.equal(typeLabel('REPLACEMENT'), 'Replacement');
  assert.equal(reasonLabel('DAMAGED'), 'Arrived damaged');
  assert.equal(reasonLabel('WRONG_ITEM'), 'Wrong item sent');
  assert.equal(reasonLabel('EXPIRED_OR_DEFECTIVE'), 'Expired or faulty');
  assert.equal(reasonLabel('NOT_AS_DESCRIBED'), 'Not as described');
  assert.equal(reasonLabel('NO_LONGER_NEEDED'), 'Customer changed their mind');
  assert.equal(itemLine({ productId: 'p', title: 'Face wash', quantity: 2 }), '2 x Face wash');
  assert.equal(orderRef('GV-261204-6E8228'), 'GV-261204-6E8228');
});

test('returns parsing tolerates missing and odd fields', () => {
  assert.deepEqual(normalizeReturns(null), []);
  assert.deepEqual(normalizeReturns({}), []);
  assert.deepEqual(normalizeReturns({ returns: 'x' }), []);
  const r = normalizeReturns({ returns: [null, 5, {}, { returnId: 'r1', orderId: 'o1', type: 'WEIRD', status: 'NEW', items: [{ title: 'A', quantity: 3 }, { quantity: 1 }, null], createdAt: 'x' }] });
  assert.equal(r.length, 2);
  assert.equal(r[1].type, null);
  assert.equal(r[1].status, null);
  assert.equal(r[1].reason, null);
  assert.equal(r[1].createdAt, 0);
  assert.deepEqual(r[1].items, [{ productId: '', title: 'A', quantity: 3 }]);
});

test('review summary text, plural and bar percentages', () => {
  assert.equal(reviewCountText(0), 'No reviews');
  assert.equal(reviewCountText(1), '1 review');
  assert.equal(reviewCountText(2), '2 reviews');
  assert.equal(reviewCountText(12), '12 reviews');
  assert.equal(averageText(4.3), '4.3');
  assert.equal(averageText(4), '4.0');
  assert.equal(averageText(0), '0.0');
  assert.equal(averageText(NaN), '0.0');
  assert.equal(barPercent(3, 12), 25);
  assert.equal(barPercent(0, 12), 0);
  assert.equal(barPercent(5, 0), 0);
  assert.equal(barPercent(20, 12), 100);
  assert.equal(filledStars(4.3), 4);
  assert.equal(filledStars(4.5), 5);
  assert.equal(filledStars(0), 0);
});

test('review parsing tolerates missing fields', () => {
  const empty = normalizeReviews(undefined);
  assert.equal(empty.summary.count, 0);
  assert.equal(empty.summary.average, 0);
  assert.deepEqual(empty.summary.distribution, { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 });
  assert.deepEqual(empty.reviews, []);
  const d = normalizeReviews({
    summary: { count: 2, average: 4.5, distribution: { '5': 1, '4': 1 } },
    reviews: [{ reviewId: 'a', rating: 5, title: ' Nice ', verifiedPurchase: true }, { rating: 9 }, null, { rating: 4 }],
  });
  assert.equal(d.summary.count, 2);
  assert.equal(d.summary.distribution[5], 1);
  assert.equal(d.summary.distribution[1], 0);
  assert.equal(d.reviews.length, 2);
  assert.equal(d.reviews[0].title, 'Nice');
  assert.equal(d.reviews[0].verifiedPurchase, true);
  assert.equal(d.reviews[0].body, '');
  assert.equal(d.reviews[1].displayName, '');
  assert.equal(d.reviews[1].verifiedPurchase, false);
  assert.equal(normalizeReviews({ reviews: [{ rating: 3 }] }).summary.count, 1);
});
