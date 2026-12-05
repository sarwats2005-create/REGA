import { NextResponse, type NextRequest } from 'next/server';
import { deriveDriverPassword, driverEmail } from '@/lib/auth/driver-credentials';
import { DriverLoginRequest, type DriverLoginResponse } from '@/lib/auth/driver-login-contract';
import { driverPinPepper } from '@/lib/env.server';
import { toE164 } from '@/lib/phone';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { createServerSupabase } from '@/lib/supabase/server';

// Driver login: phone + 4-digit PIN. 5 wrong tries lock that phone for 15 minutes.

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
  const { data: attempt, error: attemptError } = await admin
    .from('login_attempts')
    .select('failed_count, locked_until')
    .eq('phone', phone)
    .maybeSingle();
  if (attemptError) {
    console.error('driver-login: could not read login_attempts', attemptError.message);
    return reply({ ok: false, error: 'server' }, 500);
  }

  const now = Date.now();
  const lockedUntil = attempt?.locked_until ? Date.parse(attempt.locked_until) : 0;
  if (lockedUntil > now) {
    return reply({ ok: false, error: 'locked', minutes: Math.ceil((lockedUntil - now) / 60_000) }, 429);
  }

  const supabase = await createServerSupabase();
  const { data, error } = await supabase.auth.signInWithPassword({
    email: driverEmail(phone),
    password: deriveDriverPassword(driverPinPepper(), phone, parsed.data.pin),
  });

  if (error || !data.user) {
    if (error?.status === 429) return reply({ ok: false, error: 'rate_limited' }, 429);
    const fails = (attempt?.failed_count ?? 0) + 1;
    const lock = fails >= MAX_FAILS;
    const { error: saveError } = await admin.from('login_attempts').upsert({
      phone,
      failed_count: lock ? 0 : fails,
      locked_until: lock ? new Date(now + LOCK_MINUTES * 60_000).toISOString() : null,
      updated_at: new Date(now).toISOString(),
    });
    if (saveError) console.error('driver-login: could not save attempt', saveError.message);
    return lock ? reply({ ok: false, error: 'locked', minutes: LOCK_MINUTES }, 429) : reply({ ok: false, error: 'pin_wrong' }, 401);
  }

  // The PIN was right, but the account must also be an active driver.
  const { data: profile } = await admin.from('profiles').select('role, active').eq('id', data.user.id).maybeSingle();
  if (!profile || profile.role !== 'driver' || !profile.active) {
    await supabase.auth.signOut();
    return reply({ ok: false, error: 'pin_wrong' }, 401);
  }

  if (attempt) await admin.from('login_attempts').delete().eq('phone', phone);
  return reply({ ok: true }, 200);
}
