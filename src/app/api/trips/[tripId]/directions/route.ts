import { z } from 'zod';
import { pickRoute } from '@/lib/driver/reroute';
import { createServerSupabase } from '@/lib/supabase/server';
import { roadThrough } from '@/lib/trips/directions';
import { avoidRings, findStop, tripStops } from '@/lib/trips/driver-stops';

const point = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
const body = z.object({
  from: point,
  /** The stop to drive to (a student on this trip). */
  stopId: z.guid().optional(),
  /** Older phones send the stop's place instead; it must be one of the trip's stops. */
  to: point.optional(),
  /** After a real deviation: a point further along the old route, to price "back onto the route". */
  rejoin: point.optional(),
  /** false = no turn steps (the trip map's road line only needs the line). */
  steps: z.boolean().optional(),
});

/**
 * POST /api/trips/<id>/directions: road route for the driver's map and turn-by-turn navigation.
 * Only the trip's own driver while it runs, and only to a stop of that trip (checked with the driver's
 * login, so the database decides). Avoids blocked roads reported on this route. With `rejoin` it prices
 * both "back onto the planned road" and "straight to the stop" by road time and returns the better one.
 */
export async function POST(request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  const { tripId } = await params;
  if (!z.guid().safeParse(tripId).success) return Response.json({ error: 'bad_trip' }, { status: 400 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'bad_request' }, { status: 400 });
  const { from, stopId, to, rejoin, steps } = parsed.data;

  const supabase = await createServerSupabase();
  const stops = await tripStops(supabase, tripId);
  if (!stops) return Response.json({ error: 'not_allowed' }, { status: 403 });
  const stop = findStop(stops, stopId, to);
  if (!stop) return Response.json({ error: 'not_a_stop' }, { status: 400 });

  const avoid = await avoidRings(supabase, tripId);
  const withSteps = steps !== false;
  const [direct, viaRoute] = await Promise.all([
    roadThrough([from, stop], withSteps, avoid),
    rejoin ? roadThrough([from, rejoin, stop], withSteps, avoid) : Promise.resolve(null),
  ]);
  const choice = pickRoute(direct, viaRoute);
  const route = choice === 'rejoin' ? viaRoute : direct;
  if (!route) return Response.json({ error: 'no_route' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  return Response.json({ ...route, stopId: stop.studentId, choice, avoided: avoid.length }, { headers: { 'Cache-Control': 'no-store' } });
}
