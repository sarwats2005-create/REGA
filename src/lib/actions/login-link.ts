'use server';

import { createHash, randomBytes } from 'node:crypto';
import { refresh } from 'next/cache';
import { getFormatter } from 'next-intl/server';
import { z } from 'zod';
import { setParentPinFromLink } from '@/lib/accounts';
import { authPhone, deriveParentPassword } from '@/lib/auth/driver-credentials';
import { PIN_PATTERN } from '@/lib/auth/driver-login-contract';
import { getAdminContext } from '@/lib/auth/guards';
import { dbError, fail, ok, type ActionResult } from '@/lib/actions/result';
import { siteUrl } from '@/lib/env';
import { driverPinPepper } from '@/lib/env.server';
import { toE164 } from '@/lib/phone';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { createServerSupabase } from '@/lib/supabase/server';

// Parent login without SMS (plan 2026-12-09, Phase B).
// The admin makes a one-time login link; the parent opens it, types their phone and picks a 4-digit PIN.
// The link holds no PIN; the PIN is never stored, never in a URL or a message.

const LINK_DAYS = 7;
const Token = z.string().min(20).max(200);

/** School admin: a new one-time login link for one of their parents (older unused links stop working). */
export async function createParentLoginLink(
  rawParentId: string,
): Promise<ActionResult<{ url: string; expiresText: string }>> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  const id = z.guid().safeParse(rawParentId);
  if (!id.success) return fail('notAllowed');

  const { data: parent } = await ctx.supabase
    .from('profiles')
    .select('id, role, active, locale, phone')
    .eq('id', id.data)
    .maybeSingle();
  if (!parent || parent.role !== 'parent' || !parent.active || !parent.phone) return fail('notAllowed');

  const token = randomBytes(24).toString('base64url');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  const expiresAt = new Date(Date.now() + LINK_DAYS * 24 * 3600 * 1000).toISOString();

  await ctx.supabase.from('login_links').delete().eq('parent_id', parent.id).is('used_at', null);
  const { error } = await ctx.supabase.from('login_links').insert({
    parent_id: parent.id,
    school_id: ctx.schoolId,
    token_hash: tokenHash,
    expires_at: expiresAt,
  });
  if (error) return dbError(error);
  refresh();

  // Dates are written on the server: phone browsers often have no Kurdish month names.
  const format = await getFormatter();
  return ok({
    url: `${siteUrl().replace(/\/$/, '')}/${parent.locale}/join/${token}`,
    expiresText: format.dateTime(new Date(expiresAt), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Baghdad' }),
  });
}

/** Join page, sent from the phone's browser when the page opens: the admin sees "link opened". */
export async function markJoinOpened(raw: string): Promise<void> {
  const token = Token.safeParse(raw);
  if (!token.success) return;
  await createAdminSupabase().rpc('server_login_link_info', { p_token: token.data, p_mark: true });
}

/** Join page, step 1: is this the phone the school saved? A wrong phone counts (5 kill the link). */
export async function checkJoinPhone(raw: { token: string; phone: string }): Promise<ActionResult<{ triesLeft: number }>> {
  const token = Token.safeParse(raw.token);
  if (!token.success) return fail('linkInvalid');
  const phone = toE164(raw.phone);
  if (!phone) return fail('phoneInvalid', 'phone');
  const { data, error } = await createAdminSupabase().rpc('server_login_link_check', { p_token: token.data, p_phone: phone });
  if (error) return fail('linkInvalid');
  if (data < 5) return data > 0 ? fail('joinPhoneWrong', 'phone', { tries: data }) : fail('linkInvalid');
  return ok({ triesLeft: data });
}

/** Join page, step 2: the PIN (typed twice on the screen). Sets it, then logs the parent in on this phone. */
export async function finishJoin(raw: { token: string; phone: string; pin: string }): Promise<ActionResult> {
  const token = Token.safeParse(raw.token);
  if (!token.success) return fail('linkInvalid');
  const phone = toE164(raw.phone);
  if (!phone) return fail('phoneInvalid', 'phone');
  if (!PIN_PATTERN.test(raw.pin)) return fail('pinInvalid', 'pin');
  if (/^(\d)\1{3}$/.test(raw.pin) || raw.pin === '1234' || raw.pin === '4321') return fail('pinTooEasy', 'pin');

  const result = await setParentPinFromLink({ token: token.data, phone, pin: raw.pin });
  if (!result.ok) return fail(result.error);
  if ('triesLeft' in result.value) {
    return result.value.triesLeft > 0 ? fail('joinPhoneWrong', 'phone', { tries: result.value.triesLeft }) : fail('linkInvalid');
  }

  const supabase = await createServerSupabase();
  const { error } = await supabase.auth.signInWithPassword({
    phone: authPhone(phone),
    password: deriveParentPassword(driverPinPepper(), phone, raw.pin),
  });
  // The PIN is set even if this first login fails: the parent can log in with phone + PIN.
  if (error) return fail('joinLoginLater');
  return ok(null);
}
