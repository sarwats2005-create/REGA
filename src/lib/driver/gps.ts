import type { LatLng } from '@/lib/map/cities';
import { metres } from './nav';

// The GPS engine's rules (no React, no network): which phone points to trust, how good the GPS is,
// and a steady direction of travel. Three layers stay apart (master prompt §6.3):
//   raw point from the phone → validated point (this file) → smoothed marker on the map (display only).
// Only validated points are sent to the server or used for arrival and pickup; the smoothed marker never is.

export interface GpsPoint extends LatLng {
  /** The phone's own error estimate in metres (null = unknown). */
  accuracy: number | null;
  /** m/s */
  speed: number | null;
  /** 0–360, 0 = north */
  heading: number | null;
  /** When the phone measured it (ms). */
  at: number;
}

export const GPS_RULES = {
  /** A point older than this when it arrives is not "now" (a phone waking up hands out old points). */
  MAX_AGE_MS: 15_000,
  /** Faster than this is not a school bus (≈160 km/h): a jump, not a drive. */
  MAX_SPEED_MS: 45,
  /** Extra metres forgiven on top of both points' error before a move counts as a jump. */
  JUMP_SLACK_M: 30,
  /** After this long without a trusted point, a far point is accepted (tunnel, phone asleep). */
  JUMP_RESET_MS: 60_000,
  /** This many jumps in a row: the bus really is there (the old point was the wrong one). */
  JUMPS_TO_ACCEPT: 3,
} as const;

export type Rejection = 'invalid' | 'stale' | 'old' | 'jump';

/** Can this point be trusted as the bus position? `prev` = the last trusted point. */
export function checkPoint(prev: GpsPoint | null, next: GpsPoint, now: number): Rejection | null {
  const finite = [next.lat, next.lng, next.at].every(Number.isFinite);
  if (!finite || Math.abs(next.lat) > 90 || Math.abs(next.lng) > 180 || (next.lat === 0 && next.lng === 0)) return 'invalid';
  if (now - next.at > GPS_RULES.MAX_AGE_MS) return 'stale';
  if (!prev) return null;
  if (next.at <= prev.at) return 'old';
  if (next.at - prev.at > GPS_RULES.JUMP_RESET_MS) return null;
  const seconds = (next.at - prev.at) / 1000;
  const forgiven = Math.min(prev.accuracy ?? 30, 200) + Math.min(next.accuracy ?? 30, 200) + GPS_RULES.JUMP_SLACK_M;
  return metres(prev, next) - forgiven > GPS_RULES.MAX_SPEED_MS * seconds ? 'jump' : null;
}

export type GpsQuality = 'good' | 'fair' | 'poor' | 'lost';

/** No trusted point for this long: GPS lost. */
export const GPS_LOST_MS = 30_000;

/** Badge limits in metres. Phones often report 30–65 m on a clear road (65 m = Wi-Fi/cell help), which is fine for a bus. */
export const GPS_GOOD_M = 25;
export const GPS_FAIR_M = 65;

/** How good the GPS is right now, for the badge on the map. */
export function gpsQuality(point: Pick<GpsPoint, 'accuracy' | 'at'> | null, now: number): GpsQuality {
  if (!point || now - point.at > GPS_LOST_MS) return 'lost';
  const accuracy = point.accuracy ?? GPS_FAIR_M;
  return accuracy <= GPS_GOOD_M ? 'good' : accuracy <= GPS_FAIR_M ? 'fair' : 'poor';
}

/**
 * How old a phone point really is. The phone's clock and the GPS clock can differ by seconds or minutes, so
 * "now − timestamp" made every good point look old (then "Weak" / "Lost" while the GPS was fine). `skew` =
 * arrival time − point timestamp; the smallest skew seen is the clock difference, the rest is real age.
 */
export function pointAge(skew: number, smallestSkew: number): number {
  return Math.max(0, skew - smallestSkew);
}

/** A standing phone sends no new points; after this long without one, ask the phone for a fresh reading. */
export const STILL_ASK_MS = 8_000;

/** Slower than this (≈5 km/h) the phone's direction is mostly noise: keep the last good one. */
export const HEADING_MIN_SPEED_MS = 1.5;
/** Smaller changes than this are ignored, so the map does not wobble on a straight road. */
const HEADING_DEAD_BAND = 4;
/** How much of a real change is taken per point (the rest follows on the next points). */
const HEADING_FOLLOW = 0.6;

/** Shortest signed turn from a to b in degrees (−180…180). */
export function turnBetween(a: number, b: number): number {
  return ((((b - a) % 360) + 540) % 360) - 180;
}

const normal = (deg: number) => ((deg % 360) + 360) % 360;

/** A steady direction of travel: unchanged while the bus stands or crawls, smoothed while it moves. */
export function steadyHeading(previous: number | null, point: Pick<GpsPoint, 'heading' | 'speed'>): number | null {
  if (point.heading === null || !Number.isFinite(point.heading)) return previous;
  if (point.speed !== null && point.speed < HEADING_MIN_SPEED_MS) return previous;
  if (previous === null) return normal(point.heading);
  const turn = turnBetween(previous, point.heading);
  if (Math.abs(turn) < HEADING_DEAD_BAND) return previous;
  return normal(previous + turn * HEADING_FOLLOW);
}

/** A point part-way from a to b (0…1): only for drawing the bus marker between two GPS points. */
export function between(a: LatLng, b: LatLng, t: number): LatLng {
  const k = Math.min(1, Math.max(0, t));
  return { lat: a.lat + (b.lat - a.lat) * k, lng: a.lng + (b.lng - a.lng) * k };
}

/** An angle part-way from a to b along the shortest turn (0…1). */
export function angleBetween(a: number, b: number, t: number): number {
  return normal(a + turnBetween(a, b) * Math.min(1, Math.max(0, t)));
}
