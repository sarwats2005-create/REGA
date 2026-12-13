import type { LatLng } from '@/lib/map/cities';

// How the navigation map looks (no React): heading-up or north-up, how close the camera is at each
// speed, and day or night colours from the sun at the bus's place (master prompt §5 and §13).

export type CameraMode = 'heading' | 'north';
export type ThemeChoice = 'auto' | 'day' | 'night';

/** Camera for following the bus: closer and flatter in town, further out on fast roads. */
export function followCamera(mode: CameraMode, heading: number | null, speed: number | null): { bearing: number; pitch: number; zoom: number } {
  const v = speed ?? 0;
  const zoom = v < 6 ? 17.2 : v < 12 ? 16.6 : v < 20 ? 15.9 : 15.2;
  return mode === 'north' ? { bearing: 0, pitch: 0, zoom } : { bearing: heading ?? 0, pitch: 50, zoom };
}

const rad = (d: number) => (d * Math.PI) / 180;
const deg = (r: number) => (r * 180) / Math.PI;

/**
 * Sunrise and sunset (ms, UTC) for the day of `when` at `at` (NOAA's short formula, about ±2 minutes;
 * more than good enough to switch map colours). Null in polar day / night (never at Iraqi latitudes).
 */
export function sunTimes(when: Date, at: LatLng): { sunrise: number; sunset: number } | null {
  const start = Date.UTC(when.getUTCFullYear(), 0, 0);
  const day = Math.floor((when.getTime() - start) / 86_400_000);
  const gamma = ((2 * Math.PI) / 365) * (day - 1);
  const eqTime =
    229.18 *
    (0.000075 + 0.001868 * Math.cos(gamma) - 0.032077 * Math.sin(gamma) - 0.014615 * Math.cos(2 * gamma) - 0.040849 * Math.sin(2 * gamma));
  const decl =
    0.006918 -
    0.399912 * Math.cos(gamma) +
    0.070257 * Math.sin(gamma) -
    0.006758 * Math.cos(2 * gamma) +
    0.000907 * Math.sin(2 * gamma) -
    0.002697 * Math.cos(3 * gamma) +
    0.00148 * Math.sin(3 * gamma);
  const cosH = Math.cos(rad(90.833)) / (Math.cos(rad(at.lat)) * Math.cos(decl)) - Math.tan(rad(at.lat)) * Math.tan(decl);
  if (cosH < -1 || cosH > 1) return null;
  const h = deg(Math.acos(cosH));
  const midnight = Date.UTC(when.getUTCFullYear(), when.getUTCMonth(), when.getUTCDate());
  const minutes = (sign: 1 | -1) => 720 - 4 * (at.lng + sign * h) - eqTime;
  return { sunrise: midnight + minutes(1) * 60_000, sunset: midnight + minutes(-1) * 60_000 };
}

/** Night map colours? 'auto' follows the sun (20 minutes of dusk / dawn count as day). */
export function isNight(choice: ThemeChoice, now: Date, at: LatLng): boolean {
  if (choice !== 'auto') return choice === 'night';
  const sun = sunTimes(now, at);
  if (!sun) return false;
  const t = now.getTime();
  return t < sun.sunrise - 20 * 60_000 || t > sun.sunset + 20 * 60_000;
}
