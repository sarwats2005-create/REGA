import { z } from 'zod';
import { createServerSupabase } from '@/lib/supabase/server';
import { roadRoute } from '@/lib/trips/directions';

/**
 * GET /api/parent/route?student=<id>: the road line from the bus to THIS parent's own home, nothing else
 * (no stops, no other homes, no turn list). The bus and home come from parent_child_live with the
 * parent's own login, so the database's privacy checks (consent, own child, bus only while it runs and
 * the child's stop is not done) decide whether there is anything to draw.
 */
export async function GET(request: Request) {
  const student = new URL(request.url).searchParams.get('student') ?? '';
  if (!z.guid().safeParse(student).success) return Response.json({ error: 'bad_student' }, { status: 400 });

  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc('parent_child_live', { p_student_id: student });
  const row = data?.[0];
  const none = Response.json({ line: null }, { headers: { 'Cache-Control': 'no-store' } });
  if (error || !row) return none;
  if (row.bus_lat === null || row.bus_lng === null || row.home_lat === null || row.home_lng === null) return none;
  if (row.last_event === 'dropped_off' || row.last_event === 'absent' || row.last_event === 'picked_up') return none;

  const route = await roadRoute({ lat: row.bus_lat, lng: row.bus_lng }, { lat: row.home_lat, lng: row.home_lng }, false);
  if (!route) return none;
  return Response.json(
    { line: route.line, distance: route.distance, duration: route.duration },
    { headers: { 'Cache-Control': 'no-store' } },
  );
}
