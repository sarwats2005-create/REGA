import assert from 'node:assert/strict';
import test from 'node:test';
import { fuse, FUSE_WINDOW_MS, keepReadings, type Reading } from './fuse';

const HOME = { lat: 36.19, lng: 44.01 };
/** A reading `n` metres north of HOME. */
const r = (n: number, accuracy: number, at: number): Reading => ({ lat: HOME.lat + n / 111_195, lng: HOME.lng, accuracy, at });
const metresNorth = (p: { lat: number }) => (p.lat - HOME.lat) * 111_195;

test('a rough Wi-Fi guess does not pull the pin away from good GPS readings', () => {
  let list: Reading[] = [];
  for (const x of [r(40, 120, 0), r(2, 10, 1000), r(-2, 10, 2000), r(0, 8, 3000)]) list = keepReadings(list, x);
  const place = fuse(list);
  assert.ok(place);
  assert.ok(Math.abs(metresNorth(place)) < 2, `pin ${metresNorth(place)} m off`);
  assert.equal(place.accuracy, 8);
});

test('sharper readings count more than weaker ones', () => {
  const place = fuse([r(0, 5, 0), r(9, 10, 0)]);
  assert.ok(place);
  assert.ok(metresNorth(place) < 2.5);
});

test('when the phone really moves, the pin follows at once', () => {
  let list: Reading[] = [];
  for (const x of [r(0, 5, 0), r(0, 5, 1000), r(100, 5, 2000)]) list = keepReadings(list, x);
  const place = fuse(list);
  assert.ok(place);
  assert.ok(Math.abs(metresNorth(place) - 100) < 0.5);
});

test('old readings are forgotten', () => {
  const list = keepReadings([r(3, 5, 0)], r(0, 5, FUSE_WINDOW_MS + 1));
  assert.equal(list.length, 1);
  assert.equal(fuse([]), null);
});
