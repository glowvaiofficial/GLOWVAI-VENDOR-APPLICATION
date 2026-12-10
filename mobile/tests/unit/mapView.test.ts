import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isMapLocked, locatePlan, mapTouch, resetMapTouches, showAllPlan, subscribeMapLock } from '../../src/features/profile/mapView.ts';

const A = { latitude: 12.97, longitude: 77.59 };
const B = { latitude: 12.95, longitude: 77.61 };

test('show everyone: none, one, many; missing points dropped', () => {
  assert.deepEqual(showAllPlan([{ kind: 'me', point: null }, { kind: 'store', point: undefined }]), { type: 'none' });
  assert.equal(showAllPlan([{ kind: 'store', point: A }, { kind: 'me', point: { latitude: NaN, longitude: 1 } }]).type, 'center');
  const p = showAllPlan([{ kind: 'store', point: A }, { kind: 'me', point: B }]);
  assert.equal(p.type, 'fit');
  assert.equal(p.type === 'fit' ? p.points.length : 0, 2);
});

test('locate me needs a real fix', () => {
  assert.equal(locatePlan(null).type, 'none');
  assert.equal(locatePlan({ latitude: 999, longitude: 0 }).type, 'none');
  assert.deepEqual(locatePlan(A), { type: 'center', point: A, delta: 0.004 });
});

test('scroll lock follows touches and never goes negative', () => {
  resetMapTouches();
  const seen: boolean[] = [];
  const off = subscribeMapLock(l => seen.push(l));
  mapTouch(1);
  mapTouch(1);
  mapTouch(-1);
  assert.ok(isMapLocked());
  mapTouch(-1);
  mapTouch(-1);
  assert.ok(!isMapLocked());
  assert.deepEqual(seen, [true, false]);
  off();
});
