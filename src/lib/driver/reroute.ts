import type { LatLng } from '@/lib/map/cities';

// When to ask for a new route, and which new route to take (no React, no network).
// Master prompt §9: no reroute from one bad GPS point, no reroute loops, compare real road time.

export interface OffRouteSample {
  /** Metres between the bus and the route line. */
  off: number;
  /** The phone's own error estimate (m). */
  accuracy: number | null;
  /** m/s */
  speed: number | null;
  /** ms */
  at: number;
}

export interface OffRouteState {
  /** Points in a row that were clearly off the route. */
  count: number;
  /** When the first of them came (ms). */
  since: number | null;
}

export const OFF_ROUTE = {
  /** Off the line by more than this plus the GPS error (capped) counts as off. */
  BASE_M: 35,
  MAX_GPS_ERROR_M: 60,
  /** Points worse than this say nothing either way. */
  USELESS_ACCURACY_M: 100,
  /** Needs this many off points in a row … */
  MIN_POINTS: 3,
  /** … over at least this long. */
  MIN_MS: 6000,
  /** A bus standing still (parking, waiting at a door) is not "off the route" (m/s). */
  MOVING_MS: 1,
} as const;

export const ON_ROUTE: OffRouteState = { count: 0, since: null };

/** One GPS point in: still on the route, or (only after enough evidence) really off it. */
export function offRouteStep(state: OffRouteState, sample: OffRouteSample): { state: OffRouteState; off: boolean } {
  if (sample.accuracy !== null && sample.accuracy > OFF_ROUTE.USELESS_ACCURACY_M) return { state, off: false };
  const limit = OFF_ROUTE.BASE_M + Math.min(sample.accuracy ?? 30, OFF_ROUTE.MAX_GPS_ERROR_M);
  if (sample.off <= limit) return { state: ON_ROUTE, off: false };
  if (sample.speed !== null && sample.speed < OFF_ROUTE.MOVING_MS) return { state, off: false };
  const next: OffRouteState = { count: state.count + 1, since: state.since ?? sample.at };
  const off = next.count >= OFF_ROUTE.MIN_POINTS && sample.at - (next.since ?? sample.at) >= OFF_ROUTE.MIN_MS;
  return { state: next, off };
}

export const REROUTE_LIMIT = {
  /** At least this long between two new routes. */
  GAP_MS: 15_000,
  /** At most this many new routes … */
  MAX: 4,
  /** … in this window; then wait (stops a loop between two roads eating the day's route quota). */
  WINDOW_MS: 180_000,
} as const;

/** May the phone ask for a new route now? `times` = when the last new routes were asked (ms). */
export function rerouteAllowed(times: number[], now: number): { ok: boolean; waitMs: number } {
  const recent = times.filter((t) => now - t < REROUTE_LIMIT.WINDOW_MS).sort((a, b) => a - b);
  const last = recent[recent.length - 1];
  if (last !== undefined && now - last < REROUTE_LIMIT.GAP_MS) return { ok: false, waitMs: REROUTE_LIMIT.GAP_MS - (now - last) };
  const oldest = recent[0];
  if (recent.length >= REROUTE_LIMIT.MAX && oldest !== undefined) return { ok: false, waitMs: REROUTE_LIMIT.WINDOW_MS - (now - oldest) };
  return { ok: true, waitMs: 0 };
}

export type RouteChoice = 'rejoin' | 'direct';

/** Prefer going back to the planned road when it costs at most this much more time (fewer surprises). */
export const REJOIN_MAX_EXTRA = 1.15;
/** … and at most this many extra seconds. */
export const REJOIN_MAX_EXTRA_S = 120;

/**
 * After a real deviation the server prices two road routes: back onto the planned road, and straight
 * to the next stop from here. Rejoin wins when it is not much slower (road time, never straight lines).
 */
export function pickRoute(direct: { duration: number } | null, rejoin: { duration: number } | null): RouteChoice | null {
  if (!direct && !rejoin) return null;
  if (!direct) return 'rejoin';
  if (!rejoin) return 'direct';
  const extra = rejoin.duration - direct.duration;
  return rejoin.duration <= direct.duration * REJOIN_MAX_EXTRA && extra <= REJOIN_MAX_EXTRA_S ? 'rejoin' : 'direct';
}

/** A square of about `half` metres around a reported blocked place (OpenRouteService avoid_polygons). */
export function blockedSquare(at: LatLng, half = 40): [number, number][] {
  const dLat = half / 111_195;
  const dLng = half / (111_195 * Math.cos((at.lat * Math.PI) / 180));
  return [
    [at.lng - dLng, at.lat - dLat],
    [at.lng + dLng, at.lat - dLat],
    [at.lng + dLng, at.lat + dLat],
    [at.lng - dLng, at.lat + dLat],
    [at.lng - dLng, at.lat - dLat],
  ];
}
