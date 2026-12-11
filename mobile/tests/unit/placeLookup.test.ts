import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distanceMeters, fillUntouched, movedEnough, parsePlace, placeLabel, reversePath } from '../../src/features/profile/placeLookup.ts';

const place = { line1: '12 MG Road', area: 'Governorpet', landmark: 'Near the clock tower', city: 'Vijayawada', state: 'Andhra Pradesh', pincode: '520002', lat: 16.5062, lng: 80.648, formatted: '12 MG Road, Governorpet, Vijayawada 520002' };

test('reverse path carries the point to six decimals', () => {
  assert.equal(reversePath({ latitude: 16.5, longitude: 80.6 }), '/api/shop/places/reverse?lat=16.500000&lng=80.600000');
});

test('parsePlace accepts a server place and rejects junk', () => {
  assert.deepEqual(parsePlace(place), place);
  assert.equal(parsePlace(null), null);
  assert.equal(parsePlace('x'), null);
  assert.equal(parsePlace({ ...place, lat: 'nope' }), null);
  assert.equal(parsePlace({ lat: 1, lng: 2 }), null);
  assert.equal(parsePlace({ ...place, line1: ' 5 A ', formatted: '' })?.line1, '5 A');
});

test('label prefers the formatted address, else joins the parts', () => {
  assert.equal(placeLabel(place), place.formatted);
  assert.equal(placeLabel({ ...place, formatted: '' }), '12 MG Road, Governorpet, Vijayawada, 520002');
});

test('distance and moved-enough', () => {
  const a = { latitude: 16.5, longitude: 80.6 };
  assert.equal(Math.round(distanceMeters(a, a)), 0);
  const b = { latitude: 16.501, longitude: 80.6 };
  assert.ok(Math.abs(distanceMeters(a, b) - 111) < 3);
  assert.equal(movedEnough(null, a), true);
  assert.equal(movedEnough(a, { latitude: 16.50001, longitude: 80.6 }), false);
  assert.equal(movedEnough(a, b), true);
});

test('fillUntouched fills only empty fields and checks the pincode', () => {
  const empty = { address: '', locality: '', city: '', state: '', pincode: '' };
  assert.deepEqual(fillUntouched(empty, place), { address: '12 MG Road', locality: 'Governorpet', city: 'Vijayawada', state: 'Andhra Pradesh', pincode: '520002' });
  const typed = { address: 'My shop, 1st floor', locality: '', city: 'Vijayawada', state: '', pincode: '  ' };
  const patch = fillUntouched(typed, place);
  assert.equal(patch.address, undefined);
  assert.equal(patch.city, undefined);
  assert.equal(patch.locality, 'Governorpet');
  assert.equal(patch.pincode, '520002');
  assert.equal(fillUntouched(empty, { ...place, pincode: '012345' }).pincode, undefined);
  assert.equal(fillUntouched(empty, { ...place, area: '', landmark: 'Near the clock tower' }).locality, 'Near the clock tower');
});
