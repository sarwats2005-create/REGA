import type { LatLng } from '@/lib/map/cities';

/** Straight-line distance in km between two points (good enough for "how far is the next stop"). */
export function distanceKm(a: LatLng, b: LatLng): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/** Compass direction (0 = north, 90 = east) from a to b, in degrees. */
export function bearingDeg(a: LatLng, b: LatLng): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const y = Math.sin(rad(b.lng - a.lng)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lng - a.lng));
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

/**
 * The driver can mark a child picked up / dropped off only this close to the home (owner 2026-12-11).
 * Big enough for a street with parked cars and a home pin a few houses off.
 */
export const NEAR_HOME_M = 150;
/**
 * GPS error we forgive on top of NEAR_HOME_M (a phone saying "±300 m" does not unlock everything).
 * The database checks the same rule at NEAR_HOME_M + this (200 m) in driver_mark_stop (migration 0023):
 * change both together.
 */
const MAX_FORGIVEN_ERROR_M = 50;

/** Is the bus close enough to the home? `accuracy` = the phone's own error estimate in metres. */
export function nearHome(distanceM: number, accuracy: number | null): boolean {
  const forgiven = Math.min(Math.max(accuracy ?? 0, 0), MAX_FORGIVEN_ERROR_M);
  return distanceM - forgiven <= NEAR_HOME_M;
}

/** "Arrived at school" works within this distance of the school pin (owner 2026-12-14). */
export const NEAR_SCHOOL_M = 100;
/** The morning trip finishes by itself after the bus stayed this long within NEAR_SCHOOL_M of the school. */
export const SCHOOL_STAY_MS = 60_000;

/** Is the bus at the school for the "Arrived at school" button (same GPS error forgiven as for homes)? */
export function nearSchool(distanceM: number, accuracy: number | null): boolean {
  const forgiven = Math.min(Math.max(accuracy ?? 0, 0), MAX_FORGIVEN_ERROR_M);
  return distanceM - forgiven <= NEAR_SCHOOL_M;
}

/** For the automatic finish only the measured place counts (no error forgiven): really inside the 100 m zone. */
export function insideSchoolZone(distanceM: number): boolean {
  return distanceM <= NEAR_SCHOOL_M;
}

export interface MotionFix extends LatLng {
  speed: number | null;
  heading: number | null;
  /** ms */
  at: number;
}

/** The bus must move at least this far between two points before we trust the direction. */
const MIN_MOVE_FOR_HEADING_M = 8;

/** An anchor older than this is forgotten (the bus stood still, or GPS was gone). */
const ANCHOR_MAX_AGE_MS = 30_000;

/**
 * Many Android phones give no heading or speed in the browser. Work them out from an anchor point
 * (the last point the bus clearly moved away from), so the navigation arrow and the map turn with the
 * road even when the bus crawls. Values the phone gives are kept. Returns the filled fix and the next anchor.
 */
export function withMotion<T extends MotionFix>(anchor: T | null, next: T): { fix: T; anchor: T } {
  if (!anchor || next.at - anchor.at > ANCHOR_MAX_AGE_MS || next.at <= anchor.at) return { fix: next, anchor: next };
  if (next.heading !== null && next.speed !== null) return { fix: next, anchor: next };
  const metres = distanceKm(anchor, next) * 1000;
  const seconds = (next.at - anchor.at) / 1000;
  const moved = metres >= MIN_MOVE_FOR_HEADING_M;
  const fix: T = {
    ...next,
    speed: next.speed ?? (moved ? metres / seconds : 0),
    heading: next.heading ?? (moved ? bearingDeg(anchor, next) : anchor.heading),
  };
  return { fix, anchor: moved ? fix : anchor };
}

export type NavApp = 'google' | 'waze';
export const NAV_APPS: NavApp[] = ['google', 'waze'];

/** Opens turn-by-turn directions in the driver's map app (a normal link, not the Google Maps JS API). */
export function navigateUrl(app: NavApp, to: LatLng): string {
  const ll = `${to.lat.toFixed(6)},${to.lng.toFixed(6)}`;
  return app === 'waze'
    ? `https://waze.com/ul?ll=${ll}&navigate=yes`
    : `https://www.google.com/maps/dir/?api=1&destination=${ll}&travelmode=driving`;
}

// The driver's choice is kept on this phone only.
const NAV_KEY = 'rega-nav-app';
const NAV_EVENT = 'rega-nav-app-change';

export function readNavApp(): NavApp {
  try {
    return localStorage.getItem(NAV_KEY) === 'waze' ? 'waze' : 'google';
  } catch {
    return 'google';
  }
}

export function saveNavApp(app: NavApp): void {
  try {
    localStorage.setItem(NAV_KEY, app);
  } catch {
    // Private mode: the choice lasts until the page closes.
  }
  window.dispatchEvent(new Event(NAV_EVENT));
}

export function subscribeNavApp(onChange: () => void): () => void {
  window.addEventListener(NAV_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(NAV_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}
