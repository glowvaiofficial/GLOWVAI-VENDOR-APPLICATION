import { test } from 'node:test';
import assert from 'node:assert/strict';
import { decodePolyline, readApproachLine } from '../../src/features/orders/approachLine.ts';

// Google's documented example polyline.
const GOOGLE = '_p~iF~ps|U_ulLnnqC_mqNvxq`@';

test('decodes a Google polyline', () => {
  const pts = decodePolyline(GOOGLE);
  assert.equal(pts.length, 3);
  assert.ok(Math.abs(pts[0]!.latitude - 38.5) < 1e-6 && Math.abs(pts[0]!.longitude + 120.2) < 1e-6);
  assert.deepEqual(decodePolyline('~'), []);
});

test('readApproachLine needs a polyline, the rider point and the store point', () => {
  const ok = readApproachLine({ polyline: GOOGLE, rider: { lat: 17.385, lng: 78.486 }, store: { lat: 17.39, lng: 78.49 } });
  assert.ok(ok && ok.points.length === 3 && ok.rider.latitude === 17.385);
  assert.equal(readApproachLine({ polyline: GOOGLE, rider: { lat: 'x', lng: 1 }, store: { lat: 1, lng: 1 } }), null);
  assert.equal(readApproachLine(null), null);
  assert.equal(readApproachLine({ polyline: '', rider: { lat: 1, lng: 1 }, store: { lat: 1, lng: 1 } }), null);
});
