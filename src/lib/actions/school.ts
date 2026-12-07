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

// School admin: the school's start and end time (hints for routes). 'HH:MM', start before end.
const Time = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/);
const SchoolHours = z.object({ start: Time, end: Time }).refine((h) => h.start < h.end);

export async function saveSchoolHours(raw: { start: string; end: string }): Promise<ActionResult<{ start: string; end: string }>> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  const parsed = SchoolHours.safeParse(raw);
  if (!parsed.success) return fail('hoursInvalid');
  const { error } = await ctx.supabase.rpc('admin_set_school_hours', { p_start: parsed.data.start, p_end: parsed.data.end });
  if (error) return dbError(error);
  refresh();
  return ok(parsed.data);
}
