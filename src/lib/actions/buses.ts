'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { getAdminContext } from '@/lib/auth/guards';
import { dbError, fail, ok, type ActionResult } from '@/lib/actions/result';
import { BusInput, firstIssue } from '@/lib/validation';

// School admin: buses. The database refuses more buses than the school's plan allows.

export async function saveBus(raw: BusInput): Promise<ActionResult<{ id: string }>> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  const parsed = BusInput.safeParse(raw);
  if (!parsed.success) {
    const issue = firstIssue(parsed.error);
    return fail(issue.error, issue.field);
  }
  const input = parsed.data;
  const row = { plate: input.plate.toUpperCase(), seats: input.seats };

  const query = input.id
    ? ctx.supabase.from('buses').update(row).eq('id', input.id).select('id').single()
    : ctx.supabase.from('buses').insert({ ...row, school_id: ctx.schoolId }).select('id').single();
  const { data, error } = await query;
  if (error || !data) {
    if (error?.code === '23505') return fail('plateTaken', 'plate');
    if (error?.message.includes('bus_limit_reached')) {
      const { data: school } = await ctx.supabase.from('schools').select('bus_limit').eq('id', ctx.schoolId).maybeSingle();
      return fail('busLimit', undefined, { limit: school?.bus_limit ?? 0 });
    }
    return dbError(error);
  }
  refresh();
  return ok({ id: data.id });
}

export async function deleteBus(busId: string): Promise<ActionResult> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  if (!z.guid().safeParse(busId).success) return fail('notAllowed');
  const { error } = await ctx.supabase.from('buses').delete().eq('id', busId).select('id').single();
  if (error) return dbError(error);
  refresh();
  return ok(null);
}
