'use server';

import { createHash, randomBytes } from 'node:crypto';
import { refresh } from 'next/cache';
import { getFormatter } from 'next-intl/server';
import { z } from 'zod';
import { ensureParentAccount, undoParentAccount, type ParentAccount } from '@/lib/accounts';
import { getAdminContext } from '@/lib/auth/guards';
import { dbError, fail, ok, type ActionResult } from '@/lib/actions/result';
import { siteUrl } from '@/lib/env';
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
  const base = { full_name: input.fullName, grade: input.grade, address_note: input.addressNote };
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
  // If adding the child then fails, the parent change is undone: all or nothing.
  let parentId: string | null = null;
  let madeParent: ParentAccount | null = null;
  if (input.parentId) {
    const { data: parent } = await ctx.supabase.from('profiles').select('id, role').eq('id', input.parentId).maybeSingle();
    if (!parent || parent.role !== 'parent') return fail('notAllowed', 'parentPhone');
    parentId = parent.id;
  } else {
    const phone = toE164(input.parentPhone ?? '');
    if (!phone) return fail('phoneInvalid', 'parentPhone');
    const parent = await ensureParentAccount({ schoolId: ctx.schoolId, fullName: input.parentName ?? '', phone });
    if (!parent.ok) return fail(parent.error, 'parentPhone');
    parentId = parent.value.id;
    madeParent = parent.value;
  }

  const { data, error } = await ctx.supabase.rpc('admin_create_student', {
    p_full_name: input.fullName,
    p_grade: input.grade,
    p_address_note: input.addressNote,
    p_lat: input.home?.lat ?? null,
    p_lng: input.home?.lng ?? null,
    p_parent_ids: [parentId],
  });
  if (error || !data) {
    if (madeParent) await undoParentAccount(madeParent);
    return dbError(error);
  }
  refresh();
  return ok({ id: data });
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
