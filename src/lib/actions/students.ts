'use server';

import { createClient } from '@supabase/supabase-js';
import { refresh } from 'next/cache';
import { z } from 'zod';
import { ensureParentAccount } from '@/lib/accounts';
import { getAdminContext } from '@/lib/auth/guards';
import { dbError, fail, ok, type ActionResult } from '@/lib/actions/result';
import { supabaseAnonKey, supabaseUrl } from '@/lib/env';
import { toE164 } from '@/lib/phone';
import { firstIssue, StudentInput } from '@/lib/validation';

// School admin: students. The home pin is NOT saved here: only the parent sets it (owner rule 2026-12-13,
// migration 0022 locks it in the database). Admins only view it.

/** The parent of a newly added student, for the "send the invite" screen right after Save. */
export interface AddedParent {
  id: string;
  name: string;
  /** E.164 */
  phone: string;
  invitedAt: string | null;
  joined: boolean;
}

export async function saveStudent(raw: StudentInput): Promise<ActionResult<{ id: string; parent?: AddedParent }>> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  const parsed = StudentInput.safeParse(raw);
  if (!parsed.success) {
    const issue = firstIssue(parsed.error);
    return fail(issue.error, issue.field);
  }
  const input = parsed.data;
  const base = { full_name: input.fullName, grade: input.grade, gender: input.gender, address_note: input.addressNote };

  if (input.id) {
    const { error } = await ctx.supabase
      .from('students')
      .update(base)
      .eq('id', input.id)
      .select('id')
      .single();
    if (error) return dbError(error);
    refresh();
    return ok({ id: input.id });
  }

  // New student: a parent is required. Check/create the parent first, so a wrong number stops everything.
  let parentId: string | null = null;
  let parentName = input.parentName ?? '';
  if (input.parentId) {
    const { data: parent } = await ctx.supabase.from('profiles').select('id, role, full_name').eq('id', input.parentId).maybeSingle();
    if (!parent || parent.role !== 'parent') return fail('notAllowed', 'parentPhone');
    parentId = parent.id;
    parentName = parent.full_name;
  }
  // Same child already here? Say so before any new parent login is made (the database checks again).
  const { data: existing } = await ctx.supabase.rpc('student_duplicate_of', {
    p_school_id: ctx.schoolId,
    p_full_name: input.fullName,
    p_grade: input.grade,
    p_gender: input.gender,
    p_parent_name: parentName,
    p_except: null,
  });
  if (existing) return fail('studentDuplicate', 'fullName', { studentId: existing });
  if (!parentId) {
    const phone = toE164(input.parentPhone ?? '');
    if (!phone) return fail('phoneInvalid', 'parentPhone');
    const parent = await ensureParentAccount({ schoolId: ctx.schoolId, fullName: input.parentName ?? '', phone });
    if (!parent.ok) return fail(parent.error, 'parentPhone');
    parentId = parent.value.id;
  }

  const { data, error } = await ctx.supabase.rpc('admin_create_student', {
    p_full_name: input.fullName,
    p_grade: input.grade,
    p_gender: input.gender,
    p_address_note: input.addressNote,
    p_parent_id: parentId,
  });
  if (error || !data) return dbError(error);
  refresh();
  const { data: p } = await ctx.supabase
    .from('profiles')
    .select('id, full_name, phone, invited_at, pin_set_at')
    .eq('id', parentId)
    .maybeSingle();
  const parent: AddedParent | undefined = p?.phone
    ? { id: p.id, name: p.full_name, phone: p.phone, invitedAt: p.invited_at, joined: Boolean(p.pin_set_at) }
    : undefined;
  return ok({ id: data, ...(parent ? { parent } : {}) });
}

/**
 * Moves a student to another parent of the same school (owner 2026-12-12: a student has ONE parent,
 * and changing it needs the admin's own password). The password is checked on a throw-away login
 * that keeps no session and never touches the admin's own login.
 */
export async function changeStudentParent(raw: {
  studentId: string;
  parentId: string;
  password: string;
}): Promise<ActionResult> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  const parsed = z
    .object({ studentId: z.guid(), parentId: z.guid(), password: z.string().min(1).max(200) })
    .safeParse(raw);
  if (!parsed.success) return fail(parsed.error.issues[0]?.path[0] === 'password' ? 'passwordWrong' : 'notAllowed', 'password');
  const input = parsed.data;

  const { data: me } = await ctx.supabase.auth.getUser();
  const email = me.user?.email;
  if (!email || me.user?.id !== ctx.profile.id) return fail('notAllowed');
  const check = createClient(supabaseUrl(), supabaseAnonKey(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: signedIn, error: wrong } = await check.auth.signInWithPassword({ email, password: input.password });
  if (wrong || signedIn.user?.id !== ctx.profile.id) return fail('passwordWrong', 'password');
  await check.auth.signOut({ scope: 'local' });

  const { error } = await ctx.supabase.rpc('admin_change_student_parent', {
    p_student_id: input.studentId,
    p_parent_id: input.parentId,
  });
  if (error) return dbError(error);
  refresh();
  return ok(null);
}

export async function setStudentActive(studentId: string, active: boolean): Promise<ActionResult> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  if (!z.guid().safeParse(studentId).success) return fail('notAllowed');
  const { error } = await ctx.supabase.from('students').update({ active }).eq('id', studentId).select('id').single();
  if (error) return dbError(error);
  if (!active) {
    // A student who left: off every route.
    await ctx.supabase.from('route_stops').delete().eq('student_id', studentId);
  }
  refresh();
  return ok(null);
}
