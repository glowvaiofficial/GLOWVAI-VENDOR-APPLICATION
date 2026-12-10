import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shouldShowOffer, markHandled, pruneHandled, HANDLED_TTL_MS } from '../../src/features/orders/offerGuard';
import { tabForPath, SECTION_OF } from '../../src/components/tabSections';
import { loadFailureCopy } from '../../src/services/failureCopy';

const offer = (extra: object = {}) => ({ orderId: 'o1', status: 'PLACED', isOffer: true, cancelled: false, ...extra });

test('offer sheet: opens only for a PLACED offer not yet handled', () => {
  assert.equal(shouldShowOffer(offer(), {}), true);
  for (const status of ['VENDOR_ACCEPTED', 'PREPARING', 'PACKED', 'READY_FOR_PICKUP', 'OUT_FOR_DELIVERY', 'DELIVERED', 'CANCELLED']) {
    assert.equal(shouldShowOffer(offer({ status }), {}), false, status);
  }
  assert.equal(shouldShowOffer(offer({ isOffer: false }), {}), false);
  assert.equal(shouldShowOffer(offer({ cancelled: true }), {}), false);
  assert.equal(shouldShowOffer(null, {}), false);
});

test('offer sheet: handled ids block reopening for 24 hours, then clear', () => {
  const t = 1_000_000;
  const h = markHandled({}, 'o1', t);
  assert.equal(shouldShowOffer(offer(), h, t + 1000), false);
  assert.equal(shouldShowOffer(offer(), h, t + HANDLED_TTL_MS - 1), false);
  assert.equal(shouldShowOffer(offer(), h, t + HANDLED_TTL_MS), true);
  assert.deepEqual(pruneHandled(h, t + HANDLED_TTL_MS), {});
  assert.deepEqual(Object.keys(markHandled(h, 'o2', t + 10)).sort(), ['o1', 'o2']);
});

test('bottom tab: Profile-launched screens highlight Profile, others keep their tab', () => {
  for (const r of ['promotions', 'recommended-skus', 'procurement', 'returns', 'payout-detail', 'tax-documents', 'notifications', 'team', 'multi-store', 'reviews']) {
    assert.equal(tabForPath(`/(vendor)/${r}`), 'profile', r);
  }
  assert.equal(tabForPath('/(vendor)/orders'), 'orders');
  assert.equal(tabForPath('/(vendor)/order-detail?orderId=1'), 'orders');
  assert.equal(tabForPath('/(vendor)/pack-order'), 'orders');
  assert.equal(tabForPath('/(vendor)/catalog'), 'catalog');
  assert.equal(tabForPath('/(vendor)/earnings'), 'earnings');
  assert.equal(tabForPath('/(vendor)/home'), 'home');
  assert.ok(Object.keys(SECTION_OF).length > 0);
});

test('failure copy: saved-data wording only when offline', () => {
  assert.equal(loadFailureCopy('stale', 'your orders', true).title, 'Showing saved data');
  assert.equal(loadFailureCopy('offline', 'your orders', false).title, "You're offline");
  const on = loadFailureCopy('online', 'your orders', false, 'Try later');
  assert.equal(on.offline, false);
  assert.ok(!/saved data|offline/i.test(on.title + (on.body ?? '')));
  assert.equal(loadFailureCopy('online', 'your orders', true).offline, false);
});
