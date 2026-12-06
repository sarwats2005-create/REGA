'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { getAdminContext } from '@/lib/auth/guards';
import { dbError, fail, ok, type ActionResult } from '@/lib/actions/result';

// School admin: the school's normal school days (0 = Sunday … 6 = Saturday).

const SchoolDays = z.array(z.number().int().min(0).max(6)).max(7);

export async function saveSchoolDays(raw: number[]): Promise<ActionResult<{ days: number[] }>> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  const parsed = SchoolDays.safeParse(raw);
  if (!parsed.success) return fail('generic');
  const { data, error } = await ctx.supabase.rpc('admin_set_school_days', { p_days: parsed.data });
  if (error) return dbError(error);
  refresh();
  return ok({ days: data ?? [] });
}
