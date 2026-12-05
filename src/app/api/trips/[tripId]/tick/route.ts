import { createClient } from '@supabase/supabase-js';
import { z } from 'zod';
import { supabaseAnonKey, supabaseUrl } from '@/lib/env';
import { createServerSupabase } from '@/lib/supabase/server';
import { runTick } from '@/lib/trips/tick';
import type { Database } from '@/types/database';

/**
 * POST /api/trips/<id>/tick: the driver's phone calls this every 15 s during a trip.
 * Only the trip's own driver (checked by the database) may call it. Updates ETAs and sends alerts.
 * Login: the app's cookie, or "Authorization: Bearer <token>" (used by the tests).
 */
export async function POST(request: Request, { params }: { params: Promise<{ tripId: string }> }) {
  const { tripId } = await params;
  if (!z.guid().safeParse(tripId).success) {
    return Response.json({ error: 'bad_trip' }, { status: 400 });
  }
  const bearer = request.headers.get('authorization');
  const supabase = bearer?.startsWith('Bearer ')
    ? createClient<Database>(supabaseUrl(), supabaseAnonKey(), {
        global: { headers: { Authorization: bearer } },
        auth: { persistSession: false, autoRefreshToken: false },
      })
    : await createServerSupabase();

  const { data: allowed } = await supabase.rpc('driver_owns_running_trip', { p_trip_id: tripId });
  if (allowed !== true) {
    return Response.json({ error: 'not_allowed' }, { status: 403 });
  }
  const result = await runTick(tripId);
  return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
}
