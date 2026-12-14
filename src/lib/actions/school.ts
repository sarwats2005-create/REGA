'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { getAdminContext } from '@/lib/auth/guards';
import { dbError, fail, ok, type ActionResult } from '@/lib/actions/result';
import { firstIssue, SchoolPlaceInput } from '@/lib/validation';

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

// School pin + stuck trips (owner 2026-12-14, migration 0025). Only a school admin sets the pin of their own school,
// and the database refuses a place outside the school's service circle.
export async function setSchoolPlace(raw: SchoolPlaceInput): Promise<ActionResult> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  const parsed = SchoolPlaceInput.safeParse(raw);
  if (!parsed.success) {
    const issue = firstIssue(parsed.error);
    return fail(issue.error, issue.field);
  }
  const { error } = await ctx.supabase.rpc('admin_set_school_point', { p_lat: parsed.data.lat, p_lng: parsed.data.lng });
  if (error) return dbError(error);
  refresh();
  return ok(null);
}

/** The admin closes a running trip of their own school (the driver's phone broke, no GPS, …). */
export async function endTripAsAdmin(tripId: string): Promise<ActionResult> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  if (!z.guid().safeParse(tripId).success) return fail('generic');
  const { error } = await ctx.supabase.rpc('admin_end_trip', { p_trip_id: tripId });
  if (error) return dbError(error);
  refresh();
  return ok(null);
}
