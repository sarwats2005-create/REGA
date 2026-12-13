import 'server-only';
import { z } from 'zod';
import { orsApiKey } from '@/lib/env.server';
import type { LatLng } from '@/lib/map/cities';

// Road directions for the in-app map (OpenRouteService, server only, the key never leaves the server).
// Drivers get turn-by-turn steps to their next stop; parents get only the road line from the bus to
// their own home. Results are kept a short while so many parents on one bus do not use up the
// OpenRouteService day limit.

const ORS_GEOJSON = 'https://api.heigit.org/openrouteservice/v2/directions/driving-car/geojson';
const KEEP_MS = 90_000;
const MAX_KEPT = 400;

/** One turn. `start` / `end` are indexes into `line`; the turn happens at `start`. */
export interface RouteStep {
  /** OpenRouteService turn type (0 left, 1 right, … 10 arrive, 11 depart). Words come from our messages. */
  type: number;
  distance: number;
  duration: number;
  name: string;
  start: number;
  end: number;
  exit: number | null;
}

export interface RoadRoute {
  /** [lng, lat] points along the road. */
  line: [number, number][];
  /** Metres and seconds for the whole route. */
  distance: number;
  duration: number;
  steps: RouteStep[];
}

const step = z.object({
  type: z.number(),
  distance: z.number(),
  duration: z.number(),
  name: z.string().optional(),
  way_points: z.tuple([z.number(), z.number()]),
  exit_number: z.number().optional(),
});
const answer = z.object({
  features: z
    .array(
      z.object({
        geometry: z.object({ coordinates: z.array(z.tuple([z.number(), z.number()]).rest(z.number())) }),
        properties: z.object({
          summary: z.object({ distance: z.number().optional(), duration: z.number().optional() }),
          segments: z.array(z.object({ steps: z.array(step).optional() })).optional(),
        }),
      }),
    )
    .min(1),
});

const kept = new Map<string, { at: number; route: RoadRoute | null }>();

/** Rounds a point to about 100 m, so nearby requests share one answer. */
const cell = (p: LatLng) => `${p.lat.toFixed(3)},${p.lng.toFixed(3)}`;

export function roadRoute(from: LatLng, to: LatLng, withSteps: boolean): Promise<RoadRoute | null> {
  return roadThrough([from, to], withSteps);
}

/** OpenRouteService takes at most this many points in one route. */
export const MAX_ROAD_POINTS = 50;

/** Closed rings ([lng, lat] … first = last) the route must not drive through (reported blocked roads). */
export type AvoidRings = [number, number][][];

/** Road route through the points in order (first = start, last = end), around `avoid`. */
export async function roadThrough(points: LatLng[], withSteps: boolean, avoid: AvoidRings = []): Promise<RoadRoute | null> {
  const key = orsApiKey();
  if (!key || points.length < 2 || points.length > MAX_ROAD_POINTS) return null;
  const avoidKey = avoid.map((ring) => cell({ lat: ring[0]?.[1] ?? 0, lng: ring[0]?.[0] ?? 0 })).join('|');
  const id = `${withSteps ? 's' : 'l'}:${points.map(cell).join('>')}:${avoidKey}`;
  const hit = kept.get(id);
  if (hit && Date.now() - hit.at < KEEP_MS) return hit.route;

  let route: RoadRoute | null = null;
  try {
    const response = await fetch(ORS_GEOJSON, {
      method: 'POST',
      headers: { Authorization: key, 'Content-Type': 'application/json', Accept: 'application/geo+json' },
      body: JSON.stringify({
        coordinates: points.map((p) => [p.lng, p.lat]),
        instructions: withSteps,
        radiuses: points.map(() => 1000),
        units: 'm',
        ...(avoid.length > 0 ? { options: { avoid_polygons: { type: 'MultiPolygon', coordinates: avoid.map((ring) => [ring]) } } } : {}),
      }),
      signal: AbortSignal.timeout(8000),
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`OpenRouteService ${response.status}`);
    const feature = answer.parse(await response.json()).features[0];
    if (feature) {
      route = {
        line: feature.geometry.coordinates.map((c) => [c[0], c[1]] as [number, number]),
        distance: feature.properties.summary.distance ?? 0,
        duration: feature.properties.summary.duration ?? 0,
        steps: withSteps
          ? (feature.properties.segments ?? []).flatMap((s) =>
              (s.steps ?? []).map((st) => ({
                type: st.type,
                distance: st.distance,
                duration: st.duration,
                name: st.name && st.name !== '-' ? st.name : '',
                start: st.way_points[0],
                end: st.way_points[1],
                exit: st.exit_number ?? null,
              })),
            )
          : [],
      };
    }
  } catch (error) {
    console.warn('Directions: no road route', error instanceof Error ? error.message : error);
  }

  if (kept.size >= MAX_KEPT) kept.delete(kept.keys().next().value ?? '');
  kept.set(id, { at: Date.now(), route });
  return route;
}

const ORS_MATRIX = 'https://api.heigit.org/openrouteservice/v2/matrix/driving-car';
const matrixAnswer = z.object({ durations: z.array(z.array(z.number().nullable())) });

/**
 * Road driving times (seconds) between all the points (OpenRouteService matrix, server only).
 * Unreachable pairs come back as Infinity. Null when there is no key or OpenRouteService fails.
 */
export async function roadMatrix(points: LatLng[]): Promise<number[][] | null> {
  const key = orsApiKey();
  if (!key || points.length < 2 || points.length > MAX_ROAD_POINTS) return null;
  try {
    const response = await fetch(ORS_MATRIX, {
      method: 'POST',
      headers: { Authorization: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ locations: points.map((p) => [p.lng, p.lat]), metrics: ['duration'] }),
      signal: AbortSignal.timeout(10_000),
      cache: 'no-store',
    });
    if (!response.ok) throw new Error(`OpenRouteService matrix ${response.status}`);
    const { durations } = matrixAnswer.parse(await response.json());
    return durations.map((row) => row.map((v) => v ?? Infinity));
  } catch (error) {
    console.warn('Directions: no time matrix', error instanceof Error ? error.message : error);
    return null;
  }
}
