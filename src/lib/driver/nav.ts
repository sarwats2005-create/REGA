import type { LatLng } from '@/lib/map/cities';

// Turn-by-turn maths for the in-app navigation (no network, runs on the driver's phone).
// Distances to the route are measured to the road LINE (each segment), not to its corner points:
// OpenRouteService draws long straight roads with few points, and measuring to the points made a bus
// driving on the road look 100 m "off the route" (audit 2026-12-13 §6).

export interface NavStep {
  /** OpenRouteService turn type (0 left, 1 right, … 10 arrive, 11 depart). */
  type: number;
  distance: number;
  duration: number;
  name: string;
  /** Indexes into `line`: the turn happens at `start`. */
  start: number;
  end: number;
  exit: number | null;
}

export interface NavRoute {
  /** [lng, lat] points along the road. */
  line: [number, number][];
  distance: number;
  duration: number;
  steps: NavStep[];
}

const R = 6_371_000;
const rad = (d: number) => (d * Math.PI) / 180;

/** Metres between two points. */
export function metres(a: LatLng, b: LatLng): number {
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

const pt = (c: [number, number] | undefined): LatLng => ({ lat: c?.[1] ?? 0, lng: c?.[0] ?? 0 });

/** A route made ready for fast matching: road metres from the start to each point. */
export interface PreparedRoute {
  route: NavRoute;
  /** cum[i] = road metres from the first point to point i. */
  cum: number[];
  total: number;
  /** Turns the driver sees (no "drive off"). */
  turns: NavStep[];
}

export function prepare(route: NavRoute): PreparedRoute {
  const cum = [0];
  for (let i = 1; i < route.line.length; i += 1) cum.push((cum[i - 1] ?? 0) + metres(pt(route.line[i - 1]), pt(route.line[i])));
  return { route, cum, total: cum[cum.length - 1] ?? 0, turns: route.steps.filter((s) => s.type !== 11) };
}

export interface Snap {
  /** The segment the bus is on (from point `segment` to `segment + 1`). */
  segment: number;
  /** Road metres from the start of the route to the bus's place on the line. */
  along: number;
  /** Metres between the bus and the line. */
  off: number;
}

/** Nearest place on one segment a→b (flat maths, fine over a few hundred metres). */
function onSegment(a: LatLng, b: LatLng, p: LatLng): { t: number; off: number } {
  const k = Math.cos(rad(p.lat));
  const ax = (a.lng - p.lng) * k;
  const ay = a.lat - p.lat;
  const bx = (b.lng - p.lng) * k;
  const by = b.lat - p.lat;
  const dx = bx - ax;
  const dy = by - ay;
  const len = dx * dx + dy * dy;
  const t = len === 0 ? 0 : Math.min(1, Math.max(0, -(ax * dx + ay * dy) / len));
  const x = ax + dx * t;
  const y = ay + dy * t;
  return { t, off: Math.sqrt(x * x + y * y) * (Math.PI / 180) * R };
}

/** How far back / ahead of the last known place to look first (a route that passes near itself). */
const BACK_M = 150;
const AHEAD_M = 1500;

/**
 * Where the bus is on the route. With `hint` (the last `along`), only the part of the route near it is
 * searched first, so a road the route uses twice does not make the progress jump; if nothing there is
 * close (or no hint), the whole route is searched.
 */
export function snap(prepared: PreparedRoute, at: LatLng, hint: number | null = null): Snap {
  const { route, cum } = prepared;
  const best = (from: number, to: number): Snap => {
    let result: Snap = { segment: 0, along: 0, off: route.line.length > 0 ? metres(at, pt(route.line[0])) : Infinity };
    for (let i = from; i < Math.min(to, route.line.length - 1); i += 1) {
      const { t, off } = onSegment(pt(route.line[i]), pt(route.line[i + 1]), at);
      if (off < result.off) result = { segment: i, along: (cum[i] ?? 0) + ((cum[i + 1] ?? 0) - (cum[i] ?? 0)) * t, off };
    }
    return result;
  };
  if (route.line.length < 2) return best(0, 0);
  if (hint !== null) {
    let from = 0;
    while (from < cum.length - 1 && (cum[from + 1] ?? 0) < hint - BACK_M) from += 1;
    let to = from;
    while (to < cum.length - 1 && (cum[to] ?? 0) < hint + AHEAD_M) to += 1;
    const near = best(from, to + 1);
    if (near.off <= 80) return near;
  }
  return best(0, route.line.length - 1);
}

/** A turn counts as passed this many metres after it (GPS noise at the corner does not bring it back). */
export const TURN_PASSED_M = 20;

export interface Progress extends Snap {
  /** The next turn and the one after it (null at the end). */
  next: NavStep | null;
  then: NavStep | null;
  /** Index of `next` in `turns` (never goes back while the bus moves on). */
  turnIndex: number;
  /** Metres to the next turn and to the end of the route. */
  toNext: number;
  left: number;
  /** Seconds left (route speed, scaled by the distance left). */
  secondsLeft: number;
  /** The road the bus is on now ('' when OpenRouteService has no name for it). */
  road: string;
}

/**
 * Turn-by-turn progress. `previous` keeps the turn list moving forward only: a turn the bus has passed
 * does not come back because of one jumpy GPS point (only a real drive back of 60+ m reopens it).
 */
export function progress(prepared: PreparedRoute, at: LatLng, previous: Pick<Progress, 'along' | 'turnIndex'> | null = null): Progress {
  const s = snap(prepared, at, previous?.along ?? null);
  const { turns, cum, total, route } = prepared;
  const turnStart = (step: NavStep) => cum[step.start] ?? 0;
  let turnIndex = turns.findIndex((step) => turnStart(step) + TURN_PASSED_M > s.along);
  if (turnIndex < 0) turnIndex = turns.length;
  if (previous && turnIndex < previous.turnIndex && previous.along - s.along < 60) turnIndex = previous.turnIndex;
  const next = turns[turnIndex] ?? null;
  const left = Math.max(0, total - s.along);
  const current = route.steps.find((step) => step.start <= s.segment && s.segment < step.end);
  return {
    ...s,
    next,
    then: turns[turnIndex + 1] ?? null,
    turnIndex,
    toNext: next ? Math.max(0, turnStart(next) - s.along) : left,
    left,
    secondsLeft: total > 0 ? (route.duration * left) / total : 0,
    road: current?.name ?? '',
  };
}

/** A point on the route `ahead` metres past `along` (where a "rejoin the route" request aims). */
export function pointAhead(prepared: PreparedRoute, along: number, ahead: number): LatLng | null {
  const target = along + ahead;
  const { cum, route } = prepared;
  if (route.line.length < 2 || target >= prepared.total) return null;
  let i = 0;
  while (i < cum.length - 2 && (cum[i + 1] ?? 0) < target) i += 1;
  const a = pt(route.line[i]);
  const b = pt(route.line[i + 1]);
  const span = (cum[i + 1] ?? 0) - (cum[i] ?? 0);
  const t = span > 0 ? (target - (cum[i] ?? 0)) / span : 0;
  return { lat: a.lat + (b.lat - a.lat) * t, lng: a.lng + (b.lng - a.lng) * t };
}

/** "200 m", "1.4 km": rounded the way drivers read it. */
export function roundMetres(m: number): { unit: 'm' | 'km'; value: string } {
  if (m < 1000) {
    const step = m < 100 ? 10 : 50;
    return { unit: 'm', value: String(Math.max(step, Math.round(m / step) * step)) };
  }
  return { unit: 'km', value: (m / 1000).toFixed(m < 10_000 ? 1 : 0) };
}
