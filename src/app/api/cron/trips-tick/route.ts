import { sendSilentAlerts } from '@/lib/push/admin-alerts';
import { isCronCall } from '@/lib/push/driver-reminders';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { runPool } from '@/lib/trips/pool';
import { runTick } from '@/lib/trips/tick';

/**
 * POST /api/cron/trips-tick: called by the database timer every 20 seconds while a trip runs
 * (migration 0030, pg_cron + pg_net). Only with the shared secret.
 *  1. runs the ETA / alert tick for up to 25 running trips (the ones waiting longest first), 5 at a time,
 *     and starts no new trip after 15 s, so the next call never piles on top of this one;
 *  2. sends the silent-trip alert to admins (no position from any source for 3 min).
 * Both are safe to run twice: ETAs are claimed every 30 s per trip, each parent alert is sent once.
 * The driver's phone still asks for its own tick every 15 s; that is only an extra nudge now.
 */

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const MAX_TRIPS = 25;
const CONCURRENCY = 5;
const BUDGET_MS = 15_000;

export async function POST(request: Request) {
  if (!isCronCall(request.headers.get('authorization'))) {
    return Response.json({ error: 'not_allowed' }, { status: 401 });
  }
  const admin = createAdminSupabase();
  const { data: trips, error } = await admin
    .from('trips')
    .select('id')
    .eq('status', 'running')
    .order('last_eta_at', { ascending: true, nullsFirst: true })
    .limit(MAX_TRIPS);
  if (error) {
    console.warn('trips-tick: could not read trips', error.message);
    return Response.json({ error: 'read_failed' }, { status: 500 });
  }

  const ticks = await runPool(
    (trips ?? []).map((t) => t.id),
    async (tripId) => {
      try {
        await runTick(tripId);
      } catch (tickError) {
        console.warn('trips-tick: tick failed', tripId, tickError instanceof Error ? tickError.message : tickError);
        throw tickError;
      }
    },
    { concurrency: CONCURRENCY, budgetMs: BUDGET_MS },
  );
  const silent = await sendSilentAlerts(admin);
  console.info(`trips-tick ran=${ticks.ran} failed=${ticks.failed} skipped=${ticks.skipped} silent=${silent}`);
  return Response.json({ ...ticks, silent });
}
