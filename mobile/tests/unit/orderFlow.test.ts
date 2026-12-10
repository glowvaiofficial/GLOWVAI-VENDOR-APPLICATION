// Order flow rules: state map, countdown colours, pack timer, tab counts, timeline, defensive fallbacks, keys read.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  OrderStateStyles,
  buildTimeline,
  customerAreaLine,
  dispatchView,
  earningsView,
  formatRupees,
  offerTimer,
  orderStateKey,
  packTimer,
  progressFive,
  tabCounts,
  tabOf,
} from '../../src/features/orders/stateStyle';
import { normalizeOrder } from '../../src/store/orderModel';

const base = { isOffer: false, cancelled: false, placedAt: 1000, acceptedAt: undefined, packedAt: undefined };
const o = (status: string, extra: object = {}) => ({ ...base, status, ...extra }) as any;

test('state map: one entry per state with the agreed colours', () => {
  assert.equal(OrderStateStyles.OFFER.color, '#0057FB');
  assert.equal(OrderStateStyles.PREPARING.color, '#4F46E5');
  assert.equal(OrderStateStyles.PACKED.color, '#0D9488');
  assert.equal(OrderStateStyles.READY.color, '#0D9488');
  assert.equal(OrderStateStyles.RIDER_ASSIGNED.color, '#0057FB');
  assert.equal(OrderStateStyles.OUT_FOR_DELIVERY.solid, true);
  assert.equal(OrderStateStyles.OUT_FOR_DELIVERY.bg, '#0057FB');
  assert.equal(OrderStateStyles.DELIVERED.color, '#16A34A');
  assert.equal(OrderStateStyles.CANCELLED.color, '#DC2626');
  assert.equal(OrderStateStyles.DECLINED.color, '#64748B');
  assert.equal(OrderStateStyles.DECLINED.label, 'Declined by you');
  assert.equal(OrderStateStyles.PREPARING.bg, '#E8ECFF');
  assert.equal(OrderStateStyles.DELIVERED.tint, '#EAF8F0');
  assert.equal(OrderStateStyles.EXPIRED.color, '#64748B');
});

test('orderStateKey follows status, offer flag, cancelled flag and dispatch', () => {
  assert.equal(orderStateKey(o('PLACED', { isOffer: true })), 'OFFER');
  assert.equal(orderStateKey(o('VENDOR_ACCEPTED')), 'PREPARING');
  assert.equal(orderStateKey(o('PACKED')), 'PACKED');
  assert.equal(orderStateKey(o('READY_FOR_PICKUP')), 'READY');
  assert.equal(orderStateKey(o('READY_FOR_PICKUP', { dispatch: { state: 'RIDER_ASSIGNED' } })), 'RIDER_ASSIGNED');
  assert.equal(orderStateKey(o('OUT_FOR_DELIVERY')), 'OUT_FOR_DELIVERY');
  assert.equal(orderStateKey(o('DELIVERED')), 'DELIVERED');
  assert.equal(orderStateKey(o('PACKED', { cancelled: true })), 'CANCELLED');
  assert.equal(orderStateKey(o('WHATEVER')), 'UPDATING');
  assert.equal(orderStateKey(null), 'UPDATING');
});

test('offer countdown: blue, red in the last 30 s, red when overdue, null without a deadline', () => {
  const start = 0;
  const end = 600_000;
  assert.equal(offerTimer(end, 100_000, start)!.tone, 'normal');
  assert.equal(offerTimer(end, 100_000, start)!.color, '#0057FB');
  assert.equal(offerTimer(end, end - 30_000, start)!.tone, 'urgent');
  assert.equal(offerTimer(end, end - 30_000, start)!.color, '#DC2626');
  assert.equal(offerTimer(end, end - 31_000, start)!.tone, 'normal');
  assert.equal(offerTimer(end, end + 1, start)!.tone, 'overdue');
  assert.equal(offerTimer(end, end - 65_000, start)!.text, '1:05');
  assert.equal(offerTimer(undefined, 1), null);
  assert.equal(offerTimer(end, 300_000, start)!.fraction, 0.5);
});

test('pack-by timer: green above 5 min, blue 5 to 2, red under 2 or overdue', () => {
  const by = 1_000_000;
  assert.equal(packTimer(by, by - 6 * 60_000)!.tone, 'comfortable');
  assert.equal(packTimer(by, by - 5 * 60_000)!.tone, 'soon');
  assert.equal(packTimer(by, by - 2 * 60_000)!.tone, 'soon');
  assert.equal(packTimer(by, by - 60_000)!.tone, 'soon');
  assert.equal(packTimer(by, by + 1)!.tone, 'overdue');
  assert.equal(packTimer(by, by - 6 * 60_000)!.color, '#136C3A');
  assert.equal(packTimer(by, by - 3 * 60_000)!.color, '#0B3B8F');
  assert.equal(packTimer(by, by + 1)!.color, '#B42318');
  assert.match(packTimer(by, by + 90_000)!.text, /^Overdue by 1:30$/);
  assert.equal(packTimer(by, by + (6*3600+9*60+3)*1000)!.text, 'Overdue by 6h 9m');
  assert.equal(packTimer(null, 1), null);
});

test('tab counts: four tabs, completed holds out for delivery, delivered and cancelled', () => {
  const list = [
    o('PLACED', { isOffer: true }), o('PLACED', { isOffer: true }), o('VENDOR_ACCEPTED'),
    o('PACKED'), o('READY_FOR_PICKUP'), o('READY_FOR_PICKUP', { dispatch: { state: 'RIDER_AT_STORE' } }),
    o('OUT_FOR_DELIVERY'), o('DELIVERED'), o('CANCELLED', { cancelled: true }), o('UNKNOWN'),
  ];
  assert.deepEqual(tabCounts(list), { offers: 2, preparing: 1, packed: 3, completed: 3 });
  assert.equal(tabOf(o('UNKNOWN')), null);
});

test('timeline: delivered has no pending steps, with times', () => {
  const steps = buildTimeline(o('DELIVERED', { stamps: { placedAt: 1, acceptedAt: 2, packedAt: 3, readyAt: 4, riderAssignedAt: 5, pickedUpAt: 6, deliveredAt: 7, cancelledAt: null } }));
  assert.deepEqual(steps.map(s => s.state), Array(7).fill('done'));
  assert.deepEqual(steps.map(s => s.at), [1, 2, 3, 4, 5, 6, 7]);
});

test('timeline: preparing shows the next step as current and the rest pending', () => {
  const steps = buildTimeline(o('VENDOR_ACCEPTED', { acceptedAt: 50, placedAt: 10 }));
  assert.deepEqual(steps.map(s => s.state), ['done', 'done', 'current', 'pending', 'pending', 'pending', 'pending']);
  assert.equal(steps[1].at, 50);
});

test('timeline: cancelled shows only reached steps then a red Cancelled step', () => {
  const steps = buildTimeline(o('CANCELLED', { cancelled: true, acceptedAt: 20, stamps: { cancelledAt: 99 } }));
  assert.deepEqual(steps.map(s => s.key), ['placed', 'accepted', 'cancelled']);
  assert.equal(steps[2].state, 'failed');
  assert.equal(steps[2].color, '#DC2626');
  assert.equal(steps[2].at, 99);
});

test('timeline falls back to the older array form for pickup time', () => {
  const steps = buildTimeline(o('OUT_FOR_DELIVERY', { timeline: [{ stage: 'HANDED_TO_RIDER', at: 77 }] }));
  assert.equal(steps.find(s => s.key === 'pickedUp')!.at, 77);
});

test('five-step progress follows the order status', () => {
  assert.deepEqual(progressFive(o('VENDOR_ACCEPTED')).map(s => s.state), ['done', 'current', 'pending', 'pending', 'pending']);
  assert.deepEqual(progressFive(o('READY_FOR_PICKUP')).map(s => s.state), ['done', 'done', 'done', 'current', 'pending']);
  assert.deepEqual(progressFive(o('OUT_FOR_DELIVERY')).map(s => s.state), ['done', 'done', 'done', 'done', 'current']);
});

test('dispatch card text is driven by dispatch.state with safe fallbacks', () => {
  assert.equal(dispatchView(o('READY_FOR_PICKUP')).title, 'Finding a rider...');
  assert.equal(dispatchView(o('READY_FOR_PICKUP', { dispatch: { state: 'RIDER_ASSIGNED' }, rider: { firstName: 'ravi', vehicle: 'bike' } })).title, 'Rider assigned: Ravi · Bike');
  assert.equal(dispatchView(o('READY_FOR_PICKUP', { dispatch: { state: 'RIDER_AT_STORE' } })).title, 'Rider is at the store');
  assert.equal(dispatchView(o('OUT_FOR_DELIVERY')).title, 'Picked up');
  assert.equal(dispatchView(o('READY_FOR_PICKUP', { dispatch: { state: 'EXHAUSTED' } })).title, 'No rider found yet');
});

test('defensive fallbacks: area line, earnings and rupee grouping', () => {
  assert.equal(customerAreaLine({} as any), '');
  assert.equal(customerAreaLine({ customer: { area: 'Indiranagar', pincode: '560038' }, distanceKm: 2.44 } as any), 'Indiranagar · 560038 · 2.4 km');
  assert.equal(earningsView({ itemsValue: 1000 }).isNet, false);
  assert.equal(earningsView({ itemsValue: 1000, earnings: { orderValue: 1000, commissionPct: 10, net: null } }).value, '₹900');
  assert.equal(earningsView({ itemsValue: 1000, earnings: { orderValue: 1000, commissionPct: 10, net: 850 } }).value, '₹850');
  assert.equal(formatRupees(123456), '₹1,23,456');
  assert.equal(formatRupees(999), '₹999');
  assert.equal(formatRupees(1000), '₹1,000');
});

test('normalizeOrder: old payload still works, new fields are optional', () => {
  const old = normalizeOrder({ orderId: 'a', status: 'VENDOR_ACCEPTED', items: [], timeline: [{ stage: 'ACCEPTED', at: 5 }] });
  assert.equal(old.paymentMethod, undefined);
  assert.equal(old.stamps, undefined);
  assert.equal(normalizeOrder({ orderId: 'z', status: 'PACKED', stageTimes: { acceptedAt: 8 }, timeline: [], items: [] }).stamps?.acceptedAt, 8);
  assert.equal(old.timeline.length, 1);
  const fresh = normalizeOrder({
    orderId: 'b', status: 'READY_FOR_PICKUP', paymentMethod: 'COD', distanceKm: 3,
    customer: { firstName: 'Asha Rao', area: 'HSR', pincode: '560102', phone: '999' },
    timeline: { placedAt: 1, acceptedAt: 2, packedAt: 3, readyAt: 4, riderAssignedAt: null, pickedUpAt: null, deliveredAt: null, cancelledAt: null },
    rider: { firstName: 'Ravi Kumar', vehicle: 'bike' }, dispatch: { state: 'RIDER_ASSIGNED' },
    sla: { packBy: 9, packMinutes: 10 }, earnings: { orderValue: 100, commissionPct: 10, net: 90 }, items: [],
  });
  assert.equal(fresh.paymentMethod, 'COD');
  assert.equal(fresh.customer?.area, 'HSR');
  assert.equal(fresh.customerFirstName, 'Asha');
  assert.equal(fresh.stamps?.acceptedAt, 2);
  assert.equal(fresh.stamps?.deliveredAt, null);
  assert.equal(fresh.rider?.firstName, 'Ravi');
  assert.equal(fresh.dispatch?.state, 'RIDER_ASSIGNED');
  assert.equal(fresh.earnings?.net, 90);
  assert.equal((fresh as any).customer.phone, undefined);
  const bad = normalizeOrder({ orderId: 'c', status: 'PACKED', paymentMethod: 'X', dispatch: { state: 'NOPE' }, rider: {}, items: [] });
  assert.equal(bad.paymentMethod, undefined);
  assert.equal(bad.dispatch, undefined);
  assert.equal(bad.rider, null);
  const offer = normalizeOrder({ orderId: 'd', status: 'PLACED', isOffer: true, customer: { firstName: 'Asha', area: 'HSR' }, items: [] });
  assert.equal(offer.customerFirstName, undefined);
  assert.equal(offer.customer?.firstName, undefined);
});

test('snapshot: the keys normalizeOrder reads from the order view', () => {
  const src = fs.readFileSync(path.resolve(__dirname, '../../src/store/orderModel.ts'), 'utf8');
  const body = src.slice(src.indexOf('export function normalizeOrder'), src.indexOf('export interface OrdersPageInput'));
  const keys = [...new Set([...body.matchAll(/\br\.(\w+)/g)].map(m => m[1]))].sort();
  assert.deepEqual(keys, [
    'acceptedAt', 'cancellationReason', 'cancelled', 'customer', 'customerFirstName', 'dispatch', 'distanceKm', 'earnings',
    'isOffer', 'itemCount', 'items', 'itemsValue', 'offerExpiresAt', 'orderId', 'packedAt', 'paymentMethod', 'placedAt',
    'reference', 'rider', 'sla', 'stageTimes', 'status', 'substitutionPreference', 'timeline', 'updatedAt', 'vendorStatus',
  ]);
});
