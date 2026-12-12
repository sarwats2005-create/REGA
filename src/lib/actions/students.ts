'use server';

import { createHash, randomBytes } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import { refresh } from 'next/cache';
import { getFormatter } from 'next-intl/server';
import { z } from 'zod';
import { ensureParentAccount } from '@/lib/accounts';
import { getAdminContext } from '@/lib/auth/guards';
import { dbError, fail, ok, type ActionResult } from '@/lib/actions/result';
import { siteUrl, supabaseAnonKey, supabaseUrl } from '@/lib/env';
import { toE164 } from '@/lib/phone';
import { firstIssue, StudentInput } from '@/lib/validation';

// School admin: students, home pins and the one-time location link.

const LINK_DAYS = 7;

function toWkt(point: { lat: number; lng: number }): string {
  return `SRID=4326;POINT(${point.lng} ${point.lat})`;
}

function samePoint(a: { home_lat: number | null; home_lng: number | null }, b: { lat: number; lng: number } | null): boolean {
  if (!b) return a.home_lat === null;
  if (a.home_lat === null || a.home_lng === null) return false;
  return Math.abs(a.home_lat - b.lat) < 1e-7 && Math.abs(a.home_lng - b.lng) < 1e-7;
}

export async function saveStudent(raw: StudentInput): Promise<ActionResult<{ id: string }>> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  const parsed = StudentInput.safeParse(raw);
  if (!parsed.success) {
    const issue = firstIssue(parsed.error);
    return fail(issue.error, issue.field);
  }
  const input = parsed.data;
  const base = { full_name: input.fullName, grade: input.grade, gender: input.gender, address_note: input.addressNote };
  const now = new Date().toISOString();

  if (input.id) {
    const { data: current } = await ctx.supabase
      .from('students_admin')
      .select('home_lat, home_lng')
      .eq('id', input.id)
      .maybeSingle();
    if (!current) return fail('notAllowed');
    const homeChanged = !samePoint(current, input.home);
    const { error } = await ctx.supabase
      .from('students')
      .update({
        ...base,
        ...(homeChanged
          ? {
              home: input.home ? toWkt(input.home) : null,
              home_set_at: input.home ? now : null,
              home_set_by: input.home ? ('admin' as const) : null,
            }
          : {}),
      })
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
    p_lat: input.home?.lat ?? null,
    p_lng: input.home?.lng ?? null,
    p_parent_id: parentId,
  });
  if (error || !data) return dbError(error);
  refresh();
  return ok({ id: data });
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
    // A student who left: off every route, and old links stop working.
    await ctx.supabase.from('route_stops').delete().eq('student_id', studentId);
    await ctx.supabase.from('location_tokens').delete().eq('student_id', studentId).is('used_at', null);
  }
  refresh();
  return ok(null);
}

/** Makes a one-time link the parent opens to send their home location. Valid for 7 days. */
export async function createLocationLink(studentId: string): Promise<ActionResult<{ url: string; expiresText: string }>> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  if (!z.guid().safeParse(studentId).success) return fail('notAllowed');

  const { data: student } = await ctx.supabase.from('students').select('id, active').eq('id', studentId).maybeSingle();
  if (!student?.active) return fail('notAllowed');
  const { data: school } = await ctx.supabase.from('schools').select('default_locale').eq('id', ctx.schoolId).maybeSingle();

  const token = randomBytes(24).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + LINK_DAYS * 24 * 3600 * 1000).toISOString();

  await ctx.supabase.from('location_tokens').delete().eq('student_id', studentId).is('used_at', null);
  const { error } = await ctx.supabase.from('location_tokens').insert({
    student_id: studentId,
    school_id: ctx.schoolId,
    token_hash: tokenHash,
    expires_at: expiresAt,
  });
  if (error) return dbError(error);

  const locale = school?.default_locale ?? 'ckb';
  // Dates are written on the server: phone browsers often have no Kurdish month names.
  const format = await getFormatter();
  return ok({
    url: `${siteUrl().replace(/\/$/, '')}/${locale}/l/${token}`,
    expiresText: format.dateTime(new Date(expiresAt), { dateStyle: 'medium', timeStyle: 'short' }),
  });
}
