'use server';

import { z } from 'zod';
import { getAdminContext } from '@/lib/auth/guards';
import { dbError, fail, ok, type ActionResult } from '@/lib/actions/result';

// School admin: records that an invite was opened in WhatsApp or Viber (Phase E2).
// It never sends anything; the admin presses Send in the messaging app.

/** Returns the time saved, or null while migration 0018 is not applied yet (the invite still works). */
export async function markInvited(rawProfileId: string): Promise<ActionResult<string | null>> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  const id = z.guid().safeParse(rawProfileId);
  if (!id.success) return fail('notAllowed');
  const { data, error } = await ctx.supabase.rpc('admin_mark_invited', { p_profile_id: id.data });
  if (error?.code === 'PGRST202' || error?.code === '42883') return ok(null);
  if (error) return dbError(error);
  return ok(data);
}
