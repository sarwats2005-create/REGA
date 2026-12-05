'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { createSchoolAdminAccount, resetStaffPassword } from '@/lib/accounts';
import { getOwnerContext } from '@/lib/auth/guards';
import { dbError, fail, ok, type ActionResult } from '@/lib/actions/result';
import { firstIssue, SchoolInput, StaffInput } from '@/lib/validation';

// Platform owner: schools and their admins.

export interface NewAdmin {
  email: string;
  tempPassword: string;
}

export async function saveSchool(
  raw: SchoolInput,
  firstAdmin?: { fullName: string; email: string },
): Promise<ActionResult<{ id: string; admin: NewAdmin | null; adminError: string | null }>> {
  const ctx = await getOwnerContext();
  if (!ctx) return fail('notAllowed');
  const parsed = SchoolInput.safeParse(raw);
  if (!parsed.success) {
    const issue = firstIssue(parsed.error);
    return fail(issue.error, issue.field);
  }
  const input = parsed.data;
  const row = {
    name: input.name,
    city: input.city,
    plan: input.plan,
    bus_limit: input.busLimit,
    active: input.active,
    default_locale: input.defaultLocale,
  };

  if (input.id) {
    const { error } = await ctx.supabase.from('schools').update(row).eq('id', input.id).select('id').single();
    if (error) return dbError(error);
    refresh();
    return ok({ id: input.id, admin: null, adminError: null });
  }

  // Check the first admin before creating anything.
  let staff: z.infer<typeof StaffInput> | null = null;
  if (firstAdmin && (firstAdmin.email.trim() || firstAdmin.fullName.trim())) {
    const check = StaffInput.safeParse({ schoolId: '00000000-0000-4000-a000-000000000000', ...firstAdmin, email: firstAdmin.email.trim() });
    if (!check.success) {
      const issue = firstIssue(check.error);
      return fail(issue.error, issue.field === 'fullName' ? 'adminName' : 'adminEmail');
    }
    staff = check.data;
  }

  const { data, error } = await ctx.supabase.from('schools').insert(row).select('id').single();
  if (error || !data) return dbError(error);

  let admin: NewAdmin | null = null;
  let adminError: string | null = null;
  if (staff) {
    const created = await createSchoolAdminAccount({ schoolId: data.id, fullName: staff.fullName, email: staff.email });
    if (created.ok) admin = { email: staff.email.toLowerCase(), tempPassword: created.value.tempPassword };
    else adminError = created.error;
  }
  refresh();
  return ok({ id: data.id, admin, adminError });
}

export async function addSchoolAdmin(raw: { schoolId: string; fullName: string; email: string }): Promise<ActionResult<NewAdmin>> {
  const ctx = await getOwnerContext();
  if (!ctx) return fail('notAllowed');
  const parsed = StaffInput.safeParse({ ...raw, email: raw.email.trim() });
  if (!parsed.success) {
    const issue = firstIssue(parsed.error);
    return fail(issue.error, issue.field);
  }
  const { data: school } = await ctx.supabase.from('schools').select('id').eq('id', parsed.data.schoolId).maybeSingle();
  if (!school) return fail('notAllowed');

  const created = await createSchoolAdminAccount(parsed.data);
  if (!created.ok) return fail(created.error, created.error === 'emailTaken' ? 'email' : undefined);
  refresh();
  return ok({ email: parsed.data.email.toLowerCase(), tempPassword: created.value.tempPassword });
}

async function findSchoolAdmin(ctx: NonNullable<Awaited<ReturnType<typeof getOwnerContext>>>, userId: string) {
  if (!z.guid().safeParse(userId).success) return null;
  const { data } = await ctx.supabase.from('profiles').select('id, role').eq('id', userId).maybeSingle();
  return data?.role === 'admin' ? data : null;
}

export async function resetAdminPassword(userId: string): Promise<ActionResult<{ tempPassword: string }>> {
  const ctx = await getOwnerContext();
  if (!ctx) return fail('notAllowed');
  if (!(await findSchoolAdmin(ctx, userId))) return fail('notAllowed');
  const reset = await resetStaffPassword(userId);
  if (!reset.ok) return fail(reset.error);
  return ok({ tempPassword: reset.value });
}

export async function setAdminActive(userId: string, active: boolean): Promise<ActionResult> {
  const ctx = await getOwnerContext();
  if (!ctx) return fail('notAllowed');
  if (!(await findSchoolAdmin(ctx, userId))) return fail('notAllowed');
  const { error } = await ctx.supabase.from('profiles').update({ active }).eq('id', userId);
  if (error) return dbError(error);
  refresh();
  return ok(null);
}
