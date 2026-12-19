'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { getAdminContext } from '@/lib/auth/guards';
import { dbError, fail, ok, type ActionResult } from '@/lib/actions/result';
import { MAX_ROAD_POINTS, roadThrough } from '@/lib/trips/directions';
import { firstIssue, RouteInput, RouteLegsInput, RouteStopsInput } from '@/lib/validation';

// School admin: routes (name, morning + afternoon start, bus, driver, afternoon bus / driver) and their stops.

export async function saveRoute(raw: RouteInput): Promise<ActionResult<{ id: string }>> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  const parsed = RouteInput.safeParse(raw);
  if (!parsed.success) {
    const issue = firstIssue(parsed.error);
    return fail(issue.error, issue.field);
  }
  const input = parsed.data;
  // An afternoon bus / driver equal to the morning one is saved as "same" (null).
  const row = {
    name: input.name,
    start_time: input.startTime,
    afternoon_start: input.afternoonStart,
    bus_id: input.busId,
    driver_id: input.driverId,
    pm_bus_id: input.pmBusId && input.pmBusId !== input.busId ? input.pmBusId : null,
    pm_driver_id: input.pmDriverId && input.pmDriverId !== input.driverId ? input.pmDriverId : null,
  };
  // routes.type is only the default leg for an old app; start_time is always the morning start now.
  const query = input.id
    ? ctx.supabase.from('routes').update(row).eq('id', input.id).select('id').single()
    : ctx.supabase.from('routes').insert({ ...row, type: 'morning', school_id: ctx.schoolId }).select('id').single();
  const { data, error } = await query;
  if (error || !data) {
    // The database refuses a bus or driver of another school.
    if (error?.code === '23514') return fail('notAllowed');
    return dbError(error);
  }
  refresh();
  return ok({ id: data.id });
}

/**
 * Road directions through the route's stops in the order shown on the admin's screen (before saving).
 * Takes student ids only: the homes are read with the admin's own login (RLS), so only this school's
 * pins are used. Returns the road line plus total metres and seconds, or null (no key, ORS busy, > 50 stops).
 */
export async function routeRoadLine(
  studentIds: string[],
): Promise<ActionResult<{ line: [number, number][]; distance: number; duration: number } | null>> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  const parsed = z.array(z.guid()).min(2).max(MAX_ROAD_POINTS).safeParse(studentIds);
  if (!parsed.success) return ok(null);
  const { data, error } = await ctx.supabase.from('students_admin').select('id, home_lat, home_lng').in('id', parsed.data);
  if (error) return dbError(error);
  const homes = new Map((data ?? []).map((s) => [s.id, s]));
  const points = parsed.data.flatMap((id) => {
    const s = homes.get(id);
    return s && s.id && s.home_lat !== null && s.home_lng !== null ? [{ lat: s.home_lat, lng: s.home_lng }] : [];
  });
  const route = await roadThrough(points, false);
  return ok(route ? { line: route.line, distance: route.distance, duration: route.duration } : null);
}

export async function setRouteActive(routeId: string, active: boolean): Promise<ActionResult> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  if (!z.guid().safeParse(routeId).success) return fail('notAllowed');
  const { error } = await ctx.supabase.from('routes').update({ active }).eq('id', routeId).select('id').single();
  if (error) return dbError(error);
  refresh();
  return ok(null);
}

/** Saves the whole stop list in order (1, 2, 3 …) in one step. */
export async function saveRouteStops(raw: { routeId: string; studentIds: string[] }): Promise<ActionResult<{ count: number }>> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  const parsed = RouteStopsInput.safeParse(raw);
  if (!parsed.success) return fail(firstIssue(parsed.error).error);
  const { data, error } = await ctx.supabase.rpc('admin_set_route_stops', {
    p_route_id: parsed.data.routeId,
    p_student_ids: parsed.data.studentIds,
  });
  if (error) return dbError(error);
  refresh();
  return ok({ count: data ?? 0 });
}

/**
 * Which trips each child rides (both / morning only / afternoon only), then the afternoon order:
 * the ids in order, or null = the morning order reversed. Run after saveRouteStops.
 */
export async function saveRouteLegs(raw: RouteLegsInput): Promise<ActionResult> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  const parsed = RouteLegsInput.safeParse(raw);
  if (!parsed.success) return fail(firstIssue(parsed.error).error);
  const { routeId, rides, afternoonOrder } = parsed.data;
  for (const kind of ['both', 'morning', 'afternoon'] as const) {
    const ids = rides.filter((r) => r.rides === kind).map((r) => r.studentId);
    if (ids.length === 0) continue;
    // RLS: an admin writes only their own school's stops.
    const { error } = await ctx.supabase.from('route_stops').update({ rides: kind }).eq('route_id', routeId).in('student_id', ids);
    if (error) return dbError(error);
  }
  const { error } = await ctx.supabase.rpc('admin_set_afternoon_order', {
    p_route_id: routeId,
    p_student_ids: afternoonOrder,
  });
  if (error) return dbError(error);
  refresh();
  return ok(null);
}
