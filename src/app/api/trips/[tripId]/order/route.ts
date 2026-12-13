import { z } from 'zod';
import { suggestOrder } from '@/lib/driver/order';
import { createServerSupabase } from '@/lib/supabase/server';
import { MAX_ROAD_POINTS, roadMatrix } from '@/lib/trips/directions';
import { hasHome, tripStops } from '@/lib/trips/driver-stops';

const point = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
const body = z.object({ from: point });
const noStore = { headers: { 'Cache-Control': 'no-store' } };

/**
 * POST /api/trips/<id>/order {from}: a quicker order for the stops still to do, from real road times.
 * Only a SUGGESTION: the phone shows it, and only if the driver accepts does it call
 * driver_set_stop_order (saved on the trip, shown to the school admin). Never silent.
 * Answer: { order: student ids (whole trip, done stops first) | null, savedSeconds, currentSeconds }.
 */
export async function POST(request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  const { tripId } = await params;
  if (!z.guid().safeParse(tripId).success) return Response.json({ error: 'bad_trip' }, { status: 400 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'bad_request' }, { status: 400 });

  const supabase = await createServerSupabase();
  const stops = await tripStops(supabase, tripId);
  if (!stops) return Response.json({ error: 'not_allowed' }, { status: 403 });

  const done = stops.filter((s) => s.last !== null);
  const todo = stops.filter((s) => s.last === null);
  const movable = todo.filter(hasHome);
  const noHome = todo.filter((s) => !hasHome(s));
  const none = { order: null, savedSeconds: 0, currentSeconds: 0 };
  if (movable.length < 3 || movable.length + 1 > MAX_ROAD_POINTS) return Response.json(none, noStore);

  const matrix = await roadMatrix([parsed.data.from, ...movable]);
  if (!matrix) return Response.json({ error: 'no_route' }, { status: 503, ...noStore });
  const suggestion = suggestOrder(matrix);
  if (!suggestion) return Response.json(none, noStore);

  const suggested = suggestion.order.flatMap((i) => {
    const stop = movable[i - 1];
    return stop ? [stop.studentId] : [];
  });
  return Response.json(
    {
      order: [...done.map((s) => s.studentId), ...suggested, ...noHome.map((s) => s.studentId)],
      savedSeconds: Math.round(suggestion.savedSeconds),
      currentSeconds: Math.round(suggestion.currentSeconds),
    },
    noStore,
  );
}
