import { NextResponse, type NextRequest } from 'next/server';
import { authPhone, deriveParentPassword } from '@/lib/auth/driver-credentials';
import { DriverLoginRequest, type DriverLoginResponse } from '@/lib/auth/driver-login-contract';
import { driverPinPepper } from '@/lib/env.server';
import { toE164 } from '@/lib/phone';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { createServerSupabase } from '@/lib/supabase/server';

// Parent login after the first time (plan 2026-12-09, Phase B): phone + the 4-digit PIN the parent picked
// on their one-time link. Same safety as drivers: 5 wrong tries lock that phone for 15 minutes
// (counted by driver_login_try BEFORE the PIN is checked).

const MAX_FAILS = 5;
const LOCK_MINUTES = 15;

function reply(body: DriverLoginResponse, status: number) {
  return NextResponse.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: NextRequest) {
  const raw: unknown = await request.json().catch(() => null);
  const parsed = DriverLoginRequest.safeParse(raw);
  if (!parsed.success) return reply({ ok: false, error: 'invalid' }, 400);

  const phone = toE164(parsed.data.phone);
  if (!phone) return reply({ ok: false, error: 'invalid' }, 400);

  const admin = createAdminSupabase();
  const { data: tryRows, error: tryError } = await admin.rpc('driver_login_try', { p_phone: phone });
  const attempt = tryRows?.[0];
  if (tryError || !attempt) {
    console.error('parent-login: could not count the try', tryError?.message);
    return reply({ ok: false, error: 'server' }, 500);
  }
  if (!attempt.allowed) return reply({ ok: false, error: 'locked', minutes: attempt.locked_minutes }, 429);

  const supabase = await createServerSupabase();
  const { data, error } = await supabase.auth.signInWithPassword({
    phone: authPhone(phone),
    password: deriveParentPassword(driverPinPepper(), phone, parsed.data.pin),
  });

  if (error || !data.user) {
    if (error?.status === 429) return reply({ ok: false, error: 'rate_limited' }, 429);
    return attempt.tries >= MAX_FAILS
      ? reply({ ok: false, error: 'locked', minutes: LOCK_MINUTES }, 429)
      : reply({ ok: false, error: 'pin_wrong' }, 401);
  }

  // The PIN was right, but the account must also be an active parent.
  const { data: profile } = await admin.from('profiles').select('role, active').eq('id', data.user.id).maybeSingle();
  if (!profile || profile.role !== 'parent' || !profile.active) {
    await supabase.auth.signOut();
    return reply({ ok: false, error: 'pin_wrong' }, 401);
  }

  await Promise.all([
    admin.from('login_attempts').delete().eq('phone', phone),
    admin.from('profiles').update({ last_login_at: new Date().toISOString() }).eq('id', data.user.id),
  ]);
  return reply({ ok: true }, 200);
}
