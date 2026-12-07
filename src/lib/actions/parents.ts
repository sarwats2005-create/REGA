'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { ensureParentAccount, setParentPhone } from '@/lib/accounts';
import { getAdminContext, type AdminContext } from '@/lib/auth/guards';
import { dbError, fail, ok, type ActionResult } from '@/lib/actions/result';
import { toE164 } from '@/lib/phone';
import { firstIssue, ParentInput } from '@/lib/validation';

// School admin: parents (log in with phone + SMS code) and which children they see.

function linkError(error: { code?: string; message?: string }): ActionResult {
  const failed = dbError(error);
  return failed.error === 'childNeedsParent' ? fail('childNeedsParent', 'children') : failed;
}

async function setLinks(ctx: AdminContext, parentId: string, studentIds: string[], replace: boolean): Promise<ActionResult> {
  if (replace) {
    let remove = ctx.supabase.from('parent_links').delete().eq('parent_id', parentId);
    if (studentIds.length > 0) remove = remove.not('student_id', 'in', `(${studentIds.join(',')})`);
    const { error } = await remove;
    if (error) return linkError(error);
  }
  if (studentIds.length > 0) {
    const { error } = await ctx.supabase
      .from('parent_links')
      .upsert(
        studentIds.map((student_id) => ({ parent_id: parentId, student_id, school_id: ctx.schoolId })),
        { onConflict: 'parent_id,student_id', ignoreDuplicates: true },
      );
    if (error) return linkError(error);
  }
  return ok(null);
}

export async function saveParent(raw: ParentInput): Promise<ActionResult<{ id: string }>> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  const parsed = ParentInput.safeParse(raw);
  if (!parsed.success) {
    const issue = firstIssue(parsed.error);
    return fail(issue.error, issue.field);
  }
  const input = parsed.data;
  const phone = toE164(input.phone);
  if (!phone) return fail('phoneInvalid', 'phone');
  if (input.studentIds.length === 0) return fail('childRequired', 'children');

  // Every chosen child must be a student of this school (RLS shows only this school).
  const { data: students } = await ctx.supabase.from('students').select('id').in('id', input.studentIds);
  if ((students ?? []).length !== new Set(input.studentIds).size) return fail('notAllowed');

  if (input.id) {
    const { data: parent } = await ctx.supabase
      .from('profiles')
      .select('id, phone, role')
      .eq('id', input.id)
      .maybeSingle();
    if (!parent || parent.role !== 'parent') return fail('notAllowed');
    const { error } = await ctx.supabase.from('profiles').update({ full_name: input.fullName }).eq('id', input.id);
    if (error) return dbError(error);
    if (phone !== parent.phone) {
      const changed = await setParentPhone({ userId: input.id, newPhone: phone });
      if (!changed.ok) return fail(changed.error, 'phone');
    }
    const links = await setLinks(ctx, input.id, input.studentIds, true);
    if (!links.ok) return links;
    refresh();
    return ok({ id: input.id });
  }

  const account = await ensureParentAccount({ schoolId: ctx.schoolId, fullName: input.fullName, phone });
  if (!account.ok) return fail(account.error, 'phone');
  // Adding a number that is already a parent here: just add these children.
  const links = await setLinks(ctx, account.value.id, input.studentIds, false);
  if (!links.ok) return links;
  refresh();
  return ok({ id: account.value.id });
}

export async function setParentActive(parentId: string, active: boolean): Promise<ActionResult> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  if (!z.guid().safeParse(parentId).success) return fail('notAllowed');
  const { data: parent } = await ctx.supabase.from('profiles').select('role').eq('id', parentId).maybeSingle();
  if (parent?.role !== 'parent') return fail('notAllowed');
  const { error } = await ctx.supabase.from('profiles').update({ active }).eq('id', parentId);
  if (error) return dbError(error);
  refresh();
  return ok(null);
}
