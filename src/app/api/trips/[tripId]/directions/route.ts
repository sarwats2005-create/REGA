import { z } from 'zod';
import { createServerSupabase } from '@/lib/supabase/server';
import { roadRoute } from '@/lib/trips/directions';

const point = z.object({ lat: z.number().min(-90).max(90), lng: z.number().min(-180).max(180) });
const body = z.object({ from: point, to: point });

/**
 * POST /api/trips/<id>/directions {from, to}: turn-by-turn road route for the in-app navigation.
 * Only the trip's own driver, while the trip runs (checked by the database). The key stays on the server.
 */
export async function POST(request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  const { tripId } = await params;
  if (!z.guid().safeParse(tripId).success) return Response.json({ error: 'bad_trip' }, { status: 400 });
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'bad_request' }, { status: 400 });

  const supabase = await createServerSupabase();
  const { data: allowed } = await supabase.rpc('driver_owns_running_trip', { p_trip_id: tripId });
  if (allowed !== true) return Response.json({ error: 'not_allowed' }, { status: 403 });

  const route = await roadRoute(parsed.data.from, parsed.data.to, true);
  if (!route) return Response.json({ error: 'no_route' }, { status: 503, headers: { 'Cache-Control': 'no-store' } });
  return Response.json(route, { headers: { 'Cache-Control': 'no-store' } });
}
