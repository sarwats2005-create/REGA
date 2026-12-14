import { distanceKm } from '@/lib/driver/geo';
import type { LatLng } from './cities';

/** One location reading from the phone. */
export interface Reading extends LatLng {
  /** The phone's error estimate in metres. */
  accuracy: number;
  /** When it arrived (ms). */
  at: number;
}

/** Readings older than this are forgotten, so the pin stays live. */
export const FUSE_WINDOW_MS = 20_000;
/** A reading more than this many times worse than the best recent one is ignored (a Wi-Fi / cell guess). */
export const FUSE_WORSE = 2;

/**
 * Keep the readings that still count after `next` arrives: recent ones that agree with `next`. A reading that is
 * farther from `next` than both errors together means the phone really moved, so it is dropped (the pin follows).
 */
export function keepReadings(list: readonly Reading[], next: Reading): Reading[] {
  const agree = list.filter(
    (r) => next.at - r.at <= FUSE_WINDOW_MS && distanceKm(r, next) * 1000 <= r.accuracy + next.accuracy,
  );
  return [...agree, next];
}

/**
 * One steady, accurate place from the recent readings (like map apps): weak guesses are ignored and the rest are
 * averaged, a sharper reading counting much more (weight 1 / error²). The error shown is the best reading's.
 */
export function fuse(list: readonly Reading[]): (LatLng & { accuracy: number }) | null {
  if (list.length === 0) return null;
  const best = Math.min(...list.map((r) => r.accuracy));
  const use = list.filter((r) => r.accuracy <= best * FUSE_WORSE);
  let lat = 0;
  let lng = 0;
  let total = 0;
  for (const r of use) {
    const w = 1 / Math.max(1, r.accuracy) ** 2;
    lat += r.lat * w;
    lng += r.lng * w;
    total += w;
  }
  return { lat: lat / total, lng: lng / total, accuracy: Math.max(1, Math.round(best)) };
}
