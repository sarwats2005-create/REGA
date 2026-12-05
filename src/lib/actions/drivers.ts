'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { createDriverAccount, setDriverLogin } from '@/lib/accounts';
import { getAdminContext } from '@/lib/auth/guards';
import { dbError, fail, ok, type ActionResult } from '@/lib/actions/result';
import { toE164 } from '@/lib/phone';
import { DriverInput, firstIssue } from '@/lib/validation';

// School admin: drivers (log in with phone + 4-digit PIN).

export async function saveDriver(raw: DriverInput): Promise<ActionResult<{ id: string }>> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  const parsed = DriverInput.safeParse(raw);
  if (!parsed.success) {
    const issue = firstIssue(parsed.error);
    return fail(issue.error, issue.field);
  }
  const input = parsed.data;
  const phone = toE164(input.phone);
  if (!phone) return fail('phoneInvalid', 'phone');

  if (!input.id) {
    if (!input.pin) return fail('pinInvalid', 'pin');
    const created = await createDriverAccount({ schoolId: ctx.schoolId, fullName: input.fullName, phone, pin: input.pin });
    if (!created.ok) return fail(created.error, created.error === 'generic' ? undefined : 'phone');
    refresh();
    return ok({ id: created.value });
  }

  const { data: driver } = await ctx.supabase.from('profiles').select('id, role, phone').eq('id', input.id).maybeSingle();
  if (!driver || driver.role !== 'driver' || !driver.phone) return fail('notAllowed');

  const { error } = await ctx.supabase.from('profiles').update({ full_name: input.fullName }).eq('id', input.id);
  if (error) return dbError(error);

  const phoneChanged = phone !== driver.phone;
  if (phoneChanged && !input.pin) return fail('pinInvalid', 'pin');
  if (phoneChanged || input.pin) {
    const changed = await setDriverLogin({ userId: input.id, oldPhone: driver.phone, newPhone: phone, pin: input.pin });
    if (!changed.ok) return fail(changed.error, changed.error === 'phoneTaken' ? 'phone' : undefined);
  }
  refresh();
  return ok({ id: input.id });
}

export async function setDriverActive(driverId: string, active: boolean): Promise<ActionResult> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  if (!z.guid().safeParse(driverId).success) return fail('notAllowed');
  const { data: driver } = await ctx.supabase.from('profiles').select('role').eq('id', driverId).maybeSingle();
  if (driver?.role !== 'driver') return fail('notAllowed');
  const { error } = await ctx.supabase.from('profiles').update({ active }).eq('id', driverId);
  if (error) return dbError(error);
  refresh();
  return ok(null);
}
