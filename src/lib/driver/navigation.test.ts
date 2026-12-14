import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arrivalStep, NOT_ARRIVED } from './arrival';
import { angleBetween, checkPoint, gpsQuality, pointAge, steadyHeading, turnBetween, type GpsPoint } from './gps';
import { metres, pointAhead, prepare, progress, snap, type NavRoute } from './nav';
import { bestOrder, pathSeconds, suggestOrder } from './order';
import { blockedSquare, offRouteStep, ON_ROUTE, pickRoute, rerouteAllowed, REROUTE_LIMIT } from './reroute';
import { followCamera, isNight, sunTimes } from './view';

const ERBIL = { lat: 36.19, lng: 44.01 };
/** A point `n` metres north and `e` metres east of ERBIL. */
const at = (n: number, e = 0) => ({ lat: ERBIL.lat + n / 111_195, lng: ERBIL.lng + e / (111_195 * Math.cos((ERBIL.lat * Math.PI) / 180)) });
const ll = (p: { lat: number; lng: number }): [number, number] => [p.lng, p.lat];
const point = (p: { lat: number; lng: number }, time: number, extra: Partial<GpsPoint> = {}): GpsPoint => ({
  ...p,
  accuracy: 10,
  speed: null,
  heading: null,
  at: time,
  ...extra,
});

// A 2 km straight road north with only TWO points (like OpenRouteService on a long straight road),
// then a right turn and 500 m east.
const ROUTE: NavRoute = {
  line: [ll(at(0)), ll(at(2000)), ll(at(2000, 500))],
  distance: 2500,
  duration: 300,
  steps: [
    { type: 11, distance: 2000, duration: 240, name: 'Gulan St', start: 0, end: 1, exit: null },
    { type: 1, distance: 500, duration: 60, name: '60m Rd', start: 1, end: 2, exit: null },
    { type: 10, distance: 0, duration: 0, name: '', start: 2, end: 2, exit: null },
  ],
};
const R = prepare(ROUTE);

test('a bus in the middle of a long straight road is ON the route (old vertex bug)', () => {
  const s = snap(R, at(1000, 8));
  assert.ok(s.off < 12, `off ${s.off}`);
  assert.ok(Math.abs(s.along - 1000) < 5);
});

test('progress: next turn, distance to it, time and road name', () => {
  const p = progress(R, at(1500));
  assert.equal(p.next?.type, 1);
  assert.ok(Math.abs(p.toNext - 500) < 5);
  assert.ok(Math.abs(p.left - 1000) < 5);
  assert.ok(Math.abs(p.secondsLeft - 120) < 2);
  assert.equal(p.road, 'Gulan St');
  assert.equal(p.then?.type, 10);
});

test('a passed turn does not come back from one GPS point just behind it', () => {
  const after = progress(R, at(2000, 40));
  assert.equal(after.next?.type, 10);
  const jitter = progress(R, at(1985), after);
  assert.equal(jitter.next?.type, 10);
});

test('pointAhead walks along the road', () => {
  const p = pointAhead(R, 1000, 1200);
  assert.ok(p);
  assert.ok(metres(p, at(2000, 200)) < 5);
  assert.equal(pointAhead(R, 2400, 500), null);
});

test('GPS: a teleport is a jump, a normal drive is not, a stale point is stale', () => {
  const a = point(at(0), 0);
  assert.equal(checkPoint(a, point(at(40), 3000), 3000), null);
  assert.equal(checkPoint(a, point(at(900), 3000), 3000), 'jump');
  assert.equal(checkPoint(a, point(at(900), 120_000), 120_000), null);
  assert.equal(checkPoint(null, point(at(0), 0), 20_000), 'stale');
  assert.equal(checkPoint(a, point({ lat: 0, lng: 0 }, 3000), 3000), 'invalid');
  assert.equal(checkPoint(a, point(at(10), 0), 0), 'old');
});

test('GPS quality and steady heading', () => {
  assert.equal(gpsQuality({ accuracy: 8, at: 0 }, 1000), 'good');
  assert.equal(gpsQuality({ accuracy: 40, at: 0 }, 1000), 'fair');
  assert.equal(gpsQuality({ accuracy: 90, at: 0 }, 1000), 'poor');
  assert.equal(gpsQuality({ accuracy: 60, at: 0 }, 1000), 'fair');
  // A phone clock 3 minutes off: points that arrive at once are not "old".
  assert.equal(pointAge(180_000, 180_000), 0);
  assert.equal(pointAge(200_000, 180_000), 20_000);
  assert.equal(gpsQuality({ accuracy: 8, at: 0 }, 40_000), 'lost');
  assert.equal(steadyHeading(90, { heading: 270, speed: 0.5 }), 90);
  assert.equal(steadyHeading(90, { heading: 92, speed: 10 }), 90);
  assert.equal(turnBetween(350, 10), 20);
  assert.ok(Math.abs(angleBetween(350, 10, 0.5) - 0) < 1e-9 || Math.abs(angleBetween(350, 10, 0.5) - 360) < 1e-9);
});

test('off route needs 3 points over 6 s while moving; one bad point is ignored', () => {
  let s = ON_ROUTE;
  let r = offRouteStep(s, { off: 200, accuracy: 10, speed: 8, at: 0 });
  assert.equal(r.off, false);
  s = r.state;
  r = offRouteStep(s, { off: 20, accuracy: 10, speed: 8, at: 3000 });
  assert.deepEqual(r.state, ON_ROUTE);
  s = ON_ROUTE;
  for (const time of [0, 3000, 6000]) {
    r = offRouteStep(s, { off: 120, accuracy: 10, speed: 8, at: time });
    s = r.state;
  }
  assert.equal(r.off, true);
  // Poor GPS says nothing; a standing bus is never off.
  assert.equal(offRouteStep(ON_ROUTE, { off: 300, accuracy: 150, speed: 8, at: 0 }).state.count, 0);
  assert.equal(offRouteStep(ON_ROUTE, { off: 300, accuracy: 10, speed: 0.2, at: 0 }).state.count, 0);
});

test('reroute limits stop loops', () => {
  assert.equal(rerouteAllowed([], 0).ok, true);
  assert.equal(rerouteAllowed([0], 5000).ok, false);
  const many = [0, 20_000, 40_000, 60_000];
  assert.equal(rerouteAllowed(many, 80_000).ok, false);
  assert.equal(rerouteAllowed(many, REROUTE_LIMIT.WINDOW_MS + 1).ok, true);
});

test('rejoin wins only when it is not much slower', () => {
  assert.equal(pickRoute({ duration: 300 }, { duration: 320 }), 'rejoin');
  assert.equal(pickRoute({ duration: 300 }, { duration: 500 }), 'direct');
  assert.equal(pickRoute(null, { duration: 1 }), 'rejoin');
  assert.equal(pickRoute(null, null), null);
  const square = blockedSquare(ERBIL, 40);
  assert.equal(square.length, 5);
  assert.deepEqual(square[0], square[4]);
});

test('arrival needs the bus inside the circle, slow, for 4 s', () => {
  const home = at(0);
  let s = arrivalStep(NOT_ARRIVED, { at: at(20), accuracy: 10, speed: 12, time: 0 }, home);
  assert.equal(s.arrived, false);
  s = arrivalStep(s, { at: at(15), accuracy: 10, speed: 1, time: 1000 }, home);
  assert.equal(s.arrived, false);
  s = arrivalStep(s, { at: at(10), accuracy: 10, speed: 0, time: 5500 }, home);
  assert.equal(s.arrived, true);
  s = arrivalStep(s, { at: at(70), accuracy: 10, speed: 2, time: 7000 }, home);
  assert.equal(s.arrived, true);
  s = arrivalStep(s, { at: at(150), accuracy: 10, speed: 8, time: 9000 }, home);
  assert.equal(s.arrived, false);
});

test('stop order: finds the quicker path, suggests only real savings', () => {
  // Bus at 0; stops on a line at 3, 1, 2 km: planned order 1,2,3 zig-zags.
  const pos = [0, 3, 1, 2];
  const m = pos.map((a) => pos.map((b) => Math.abs(a - b) * 120));
  assert.deepEqual(bestOrder(m), [2, 3, 1]);
  assert.equal(pathSeconds(m, [2, 3, 1]), 360);
  const s = suggestOrder(m);
  assert.ok(s);
  assert.equal(s.savedSeconds, pathSeconds(m, [1, 2, 3]) - 360);
  const good = [0, 1, 2, 3].map((a) => [0, 1, 2, 3].map((b) => Math.abs(a - b) * 120));
  assert.equal(suggestOrder(good), null);
});

test('camera and day / night', () => {
  assert.deepEqual(followCamera('north', 90, 10), { bearing: 0, pitch: 0, zoom: 16.6 });
  assert.equal(followCamera('heading', 90, 25).bearing, 90);
  const sun = sunTimes(new Date(Date.UTC(2026, 11, 13, 9)), ERBIL);
  assert.ok(sun);
  // Erbil in mid December: sunrise about 06:50, sunset about 16:40 Iraq time (UTC+3).
  const local = (ms: number) => new Date(ms + 3 * 3_600_000).getUTCHours() + new Date(ms).getUTCMinutes() / 60;
  assert.ok(Math.abs(local(sun.sunrise) - 6.8) < 0.4, `sunrise ${local(sun.sunrise)}`);
  assert.ok(Math.abs(local(sun.sunset) - 16.65) < 0.4, `sunset ${local(sun.sunset)}`);
  assert.equal(isNight('auto', new Date(Date.UTC(2026, 11, 13, 9)), ERBIL), false);
  assert.equal(isNight('auto', new Date(Date.UTC(2026, 11, 13, 17)), ERBIL), true);
  assert.equal(isNight('day', new Date(Date.UTC(2026, 11, 13, 17)), ERBIL), false);
});
