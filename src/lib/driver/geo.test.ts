import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  bearingDeg,
  distanceKm,
  insideSchoolZone,
  NEAR_HOME_M,
  NEAR_SCHOOL_M,
  nearHome,
  nearSchool,
  withMotion,
  type MotionFix,
} from './geo';

const ERBIL = { lat: 36.19, lng: 44.01 };
/** A point `m` metres north of ERBIL (1° latitude ≈ 111.2 km). */
const north = (m: number) => ({ lat: ERBIL.lat + m / 111_195, lng: ERBIL.lng });
const fix = (p: { lat: number; lng: number }, at: number, extra: Partial<MotionFix> = {}): MotionFix => ({
  ...p,
  speed: null,
  heading: null,
  at,
  ...extra,
});

test('bearing points the right way', () => {
  assert.ok(Math.abs(bearingDeg(ERBIL, north(100)) - 0) < 0.5);
  assert.ok(Math.abs(bearingDeg(ERBIL, { lat: ERBIL.lat, lng: ERBIL.lng + 0.01 }) - 90) < 0.5);
  assert.ok(Math.abs(bearingDeg(north(100), ERBIL) - 180) < 0.5);
});

test('near the home: inside 150 m, a little GPS error forgiven, never a big one', () => {
  assert.ok(nearHome(NEAR_HOME_M, null));
  assert.ok(!nearHome(NEAR_HOME_M + 1, null));
  assert.ok(nearHome(190, 40));
  // ±300 m forgives only 50 m.
  assert.ok(!nearHome(250, 300));
  assert.ok(nearHome(200, 300));
  assert.ok(nearHome(0, 0));
});

test('test helper: north(m) is m metres away', () => {
  assert.ok(Math.abs(distanceKm(ERBIL, north(150)) * 1000 - 150) < 1);
});

test('heading and speed are worked out when the phone gives none', () => {
  const a = fix(ERBIL, 0);
  const first = withMotion(null, a);
  assert.equal(first.fix, a);
  const moved = withMotion(first.anchor, fix(north(20), 2000));
  assert.ok(moved.fix.heading !== null && Math.abs(moved.fix.heading) < 1);
  assert.ok(moved.fix.speed !== null && Math.abs(moved.fix.speed - 10) < 0.2);
  // The anchor moves on once the bus moved 8 m or more.
  assert.equal(moved.anchor, moved.fix);
});

test('a crawling bus keeps the anchor until it has moved 8 m', () => {
  const start = withMotion(null, fix(ERBIL, 0)).anchor;
  const step1 = withMotion(start, fix(north(3), 1000));
  assert.equal(step1.anchor, start);
  assert.equal(step1.fix.speed, 0);
  const step3 = withMotion(step1.anchor, fix(north(9), 3000));
  assert.ok(step3.fix.heading !== null && Math.abs(step3.fix.heading) < 1);
  assert.equal(step3.anchor, step3.fix);
});

test('values from the phone are kept, and an old anchor is forgotten', () => {
  const start = withMotion(null, fix(ERBIL, 0)).anchor;
  const own = withMotion(start, fix(north(50), 1000, { heading: 270, speed: 4 }));
  assert.equal(own.fix.heading, 270);
  assert.equal(own.fix.speed, 4);
  const late = withMotion(start, fix(north(50), 60_000));
  assert.equal(late.fix.heading, null);
  assert.equal(late.anchor, late.fix);
});

test('at the school: the button forgives a little GPS error, the automatic finish none', () => {
  assert.equal(NEAR_SCHOOL_M, 100);
  assert.ok(nearSchool(100, null));
  assert.ok(!nearSchool(101, null));
  assert.ok(nearSchool(140, 40));
  assert.ok(!nearSchool(160, 300));
  assert.ok(insideSchoolZone(distanceKm(ERBIL, north(99)) * 1000));
  assert.ok(!insideSchoolZone(distanceKm(ERBIL, north(101)) * 1000));
});
