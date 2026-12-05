import 'server-only';
import { z } from 'zod';
import { distanceKm } from '@/lib/driver/geo';
import { orsApiKey } from '@/lib/env.server';
import type { LatLng } from '@/lib/map/cities';

// Driving time from the bus through the remaining stops, in stop order.
// OpenRouteService (server only, new address since 2026-11-24). If it fails: straight line at 25 km/h,
// marked "approximate".

const ORS_DIRECTIONS = 'https://api.heigit.org/openrouteservice/v2/directions/driving-car';
/** OpenRouteService takes at most 50 points per request; later stops use the estimate. */
const MAX_POINTS = 50;
const FALLBACK_KMH = 25;
/** Time the bus waits at each stop before going on. */
export const STOP_SECONDS = 60;

const orsAnswer = z.object({
  routes: z.array(z.object({ segments: z.array(z.object({ duration: z.number() })) })).min(1),
});

function straightLine(points: LatLng[]): number[] {
  return points.slice(1).map((point, i) => {
    const from = points[i] ?? point;
    return (distanceKm(from, point) / FALLBACK_KMH) * 3600;
  });
}

/** Seconds for each leg: points[0] → points[1], points[1] → points[2], … */
export async function legSeconds(points: LatLng[]): Promise<{ seconds: number[]; approximate: boolean }> {
  const estimate = straightLine(points);
  const key = orsApiKey();
  if (!key || points.length < 2) return { seconds: estimate, approximate: true };
  const head = points.slice(0, MAX_POINTS);
  try {
    const response = await fetch(ORS_DIRECTIONS, {
      method: 'POST',
      headers: { Authorization: key, 'Content-Type': 'application/json', Accept: 'application/json' },
      // Segments (one per leg) only come with instructions on; the road shape is not needed.
      body: JSON.stringify({ coordinates: head.map((p) => [p.lng, p.lat]), geometry: false, radiuses: head.map(() => 1000) }),
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`OpenRouteService ${response.status}`);
    const parsed = orsAnswer.parse(await response.json());
    const legs = parsed.routes[0]?.segments.map((s) => s.duration) ?? [];
    if (legs.length !== head.length - 1) throw new Error('OpenRouteService: wrong number of legs');
    const rest = estimate.slice(legs.length);
    return { seconds: [...legs, ...rest], approximate: rest.length > 0 };
  } catch (error) {
    console.warn('ETA: using straight-line estimate', error instanceof Error ? error.message : error);
    return { seconds: estimate, approximate: true };
  }
}
