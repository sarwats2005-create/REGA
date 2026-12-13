'use server';

import { createClient } from '@supabase/supabase-js';
import { refresh } from 'next/cache';
import { authPhone, deriveParentPassword } from '@/lib/auth/driver-credentials';
import { getAdminContext, getParentContext } from '@/lib/auth/guards';
import { dbError, fail, ok, type ActionResult } from '@/lib/actions/result';
import { supabaseAnonKey, supabaseUrl } from '@/lib/env';
import { driverPinPepper } from '@/lib/env.server';
import { loadHomeSetup, type HomeSetup } from '@/lib/parent/home-setup';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { firstIssue, ParentHomeInput, ServiceAreaInput } from '@/lib/validation';

// Home pins (owner rule 2026-12-13, migration 0022). Only the PARENT sets the home: once right after
// choosing their PIN, later in Account → Settings → Change home location. Every save asks for the PIN
// again (5 wrong tries lock the phone for 15 minutes, the same count as the login). One pin is saved for
// all the parent's children, and the database refuses a place outside the school's service area.
// Admins only view homes; they set the service area (a circle) of their own school.

const MAX_FAILS = 5;
const LOCK_MINUTES = 15;

/** For the join link's home step: the parent has just logged in there, so the page asks the server. */
export async function getMyHomeSetup(): Promise<ActionResult<HomeSetup>> {
  const ctx = await getParentContext();
  if (!ctx) return fail('notAllowed');
  return ok(await loadHomeSetup(ctx.supabase));
}

export async function setMyHome(raw: ParentHomeInput): Promise<ActionResult<{ children: number }>> {
  const ctx = await getParentContext();
  if (!ctx?.profile.phone) return fail('notAllowed');
  const parsed = ParentHomeInput.safeParse(raw);
  if (!parsed.success) {
    const issue = firstIssue(parsed.error);
    return fail(issue.error, issue.field);
  }
  const input = parsed.data;
  const phone = ctx.profile.phone;

  // Count the try BEFORE the PIN is checked, like the login does.
  const admin = createAdminSupabase();
  const { data: tryRows, error: tryError } = await admin.rpc('driver_login_try', { p_phone: phone });
  const attempt = tryRows?.[0];
  if (tryError || !attempt) return fail('generic');
  if (!attempt.allowed) return fail('pinLocked', 'pin', { minutes: attempt.locked_minutes });

  // The PIN is checked on a throw-away login that keeps no session and never touches the parent's own login.
  const check = createClient(supabaseUrl(), supabaseAnonKey(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
  const { data: signedIn, error: wrong } = await check.auth.signInWithPassword({
    phone: authPhone(phone),
    password: deriveParentPassword(driverPinPepper(), phone, input.pin),
  });
  if (wrong || signedIn.user?.id !== ctx.profile.id) {
    return attempt.tries >= MAX_FAILS ? fail('pinLocked', 'pin', { minutes: LOCK_MINUTES }) : fail('pinWrong', 'pin');
  }
  await check.auth.signOut({ scope: 'local' });
  await admin.from('login_attempts').delete().eq('phone', phone);

  const { data, error } = await ctx.supabase.rpc('parent_set_home', { p_lat: input.lat, p_lng: input.lng });
  if (error) return dbError(error);
  refresh();
  return ok({ children: data ?? 0 });
}

export async function setServiceArea(raw: ServiceAreaInput): Promise<ActionResult> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  const parsed = ServiceAreaInput.safeParse(raw);
  if (!parsed.success) {
    const issue = firstIssue(parsed.error);
    return fail(issue.error, issue.field);
  }
  const input = parsed.data;
  const { error } = await ctx.supabase.rpc('admin_set_service_area', {
    p_lat: input.lat,
    p_lng: input.lng,
    p_radius_m: Math.round(input.radiusKm * 1000),
  });
  if (error) return dbError(error);
  refresh();
  return ok(null);
}
