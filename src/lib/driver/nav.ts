import type { LatLng } from '@/lib/map/cities';

// Turn-by-turn maths for the in-app navigation (no network, runs on the driver's phone).

export interface NavStep {
  type: number;
  distance: number;
  duration: number;
  name: string;
  start: number;
  end: number;
  exit: number | null;
}

export interface NavRoute {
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

/** The route point nearest the bus, and how far the bus is from it (metres). */
export function nearest(line: [number, number][], at: LatLng): { index: number; off: number } {
  let best = 0;
  let off = Infinity;
  for (let i = 0; i < line.length; i += 1) {
    const d = metres(at, pt(line[i]));
    if (d < off) {
      off = d;
      best = i;
    }
  }
  return { index: best, off };
}

/** Road metres from point index `from` to `to` along the line. */
export function along(line: [number, number][], from: number, to: number): number {
  let sum = 0;
  for (let i = Math.max(0, from); i < Math.min(to, line.length - 1); i += 1) sum += metres(pt(line[i]), pt(line[i + 1]));
  return sum;
}

export interface Progress {
  /** The next turn and the one after it (null at the end). */
  next: NavStep | null;
  then: NavStep | null;
  /** Metres to the next turn and to the end of the route. */
  toNext: number;
  left: number;
  /** Seconds left (route speed, scaled by the distance left). */
  secondsLeft: number;
  /** Metres between the bus and the route line. */
  off: number;
}

export function progress(route: NavRoute, at: LatLng): Progress {
  const { index, off } = nearest(route.line, at);
  const steps = route.steps.filter((s) => s.type !== 11);
  const nextIndex = steps.findIndex((s) => s.start > index);
  const next = nextIndex >= 0 ? (steps[nextIndex] ?? null) : null;
  const then = nextIndex >= 0 ? (steps[nextIndex + 1] ?? null) : null;
  const end = route.line.length - 1;
  const left = along(route.line, index, end);
  return {
    next,
    then,
    toNext: next ? along(route.line, index, next.start) : left,
    left,
    secondsLeft: route.distance > 0 ? (route.duration * left) / route.distance : 0,
    off,
  };
}

/** "200 m", "1.4 km": rounded the way drivers read it. */
export function roundMetres(m: number): { unit: 'm' | 'km'; value: string } {
  if (m < 1000) {
    const step = m < 100 ? 10 : 50;
    return { unit: 'm', value: String(Math.max(step, Math.round(m / step) * step)) };
  }
  return { unit: 'km', value: (m / 1000).toFixed(m < 10_000 ? 1 : 0) };
}
