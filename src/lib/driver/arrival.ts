import type { LatLng } from '@/lib/map/cities';
import { metres } from './nav';

// "Arrived at the stop" (master prompt §10): suggested automatically, never saved automatically.
// The driver still taps Picked up / Dropped off (and that tap is still checked near the home, on the
// phone AND in the database, migration 0023). Arrival only changes the screen: the big buttons come up
// and the turn banner says "At stop N".

export const ARRIVAL = {
  /** Inside this many metres of the home (plus the GPS error, capped) … */
  RADIUS_M: 45,
  MAX_GPS_ERROR_M: 30,
  /** … and slower than this (≈ 11 km/h) … */
  SLOW_MS: 3,
  /** … for this long: arrived. A bus driving past the house never counts. */
  DWELL_MS: 4000,
  /** Arrived stays on until the bus is this far away again (no flicker at the edge). */
  LEAVE_M: 90,
} as const;

export interface ArrivalState {
  /** When the bus first came inside the circle slowly (ms), null = not inside. */
  insideSince: number | null;
  arrived: boolean;
}

export const NOT_ARRIVED: ArrivalState = { insideSince: null, arrived: false };

export interface ArrivalSample {
  at: LatLng;
  accuracy: number | null;
  speed: number | null;
  /** ms */
  time: number;
}

/** One GPS point in: is the bus at this stop now? */
export function arrivalStep(state: ArrivalState, sample: ArrivalSample, stop: LatLng): ArrivalState {
  const distance = metres(sample.at, stop);
  if (state.arrived) return distance > ARRIVAL.LEAVE_M ? NOT_ARRIVED : state;
  const inside = distance <= ARRIVAL.RADIUS_M + Math.min(sample.accuracy ?? 20, ARRIVAL.MAX_GPS_ERROR_M);
  const slow = sample.speed === null || sample.speed <= ARRIVAL.SLOW_MS;
  if (!inside || !slow) return NOT_ARRIVED;
  const since = state.insideSince ?? sample.time;
  return { insideSince: since, arrived: sample.time - since >= ARRIVAL.DWELL_MS };
}
