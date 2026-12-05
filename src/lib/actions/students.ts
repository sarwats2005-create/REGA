'use server';

import { createHash, randomBytes } from 'node:crypto';
import { refresh } from 'next/cache';
import { getFormatter } from 'next-intl/server';
import { z } from 'zod';
import { ensureParentAccount } from '@/lib/accounts';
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

  // New student, maybe with a parent: check/create the parent first, so a wrong number stops everything.
  let parentId: string | null = null;
  if (input.parentPhone) {
    const phone = toE164(input.parentPhone);
    if (!phone) return fail('phoneInvalid', 'parentPhone');
    const parent = await ensureParentAccount({ schoolId: ctx.schoolId, fullName: input.parentName ?? '', phone });
    if (!parent.ok) return fail(parent.error, 'parentPhone');
    parentId = parent.value.id;
  }

  const { data, error } = await ctx.supabase
    .from('students')
    .insert({
      ...base,
      school_id: ctx.schoolId,
      home: input.home ? toWkt(input.home) : null,
      home_set_at: input.home ? now : null,
      home_set_by: input.home ? 'admin' : null,
    })
    .select('id')
    .single();
  if (error || !data) return dbError(error);

  if (parentId) {
    const { error: linkError } = await ctx.supabase
      .from('parent_links')
      .insert({ parent_id: parentId, student_id: data.id, school_id: ctx.schoolId });
    if (linkError) console.error('saveStudent: could not link parent', linkError.message);
  }
  refresh();
  return ok({ id: data.id });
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
