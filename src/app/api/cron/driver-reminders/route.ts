import { isCronCall, sendDriverReminders } from '@/lib/push/driver-reminders';
import { createAdminSupabase } from '@/lib/supabase/admin';

/**
 * POST /api/cron/driver-reminders: called by the database timer every 5 minutes while a trip runs
 * (migration 0026, pg_cron + pg_net). Only with the shared secret. Sends "Trip still running" pushes.
 */
export async function POST(request: Request) {
  if (!isCronCall(request.headers.get('authorization'))) {
    return Response.json({ error: 'not_allowed' }, { status: 401 });
  }
  const sent = await sendDriverReminders(createAdminSupabase());
  return Response.json({ sent });
}
