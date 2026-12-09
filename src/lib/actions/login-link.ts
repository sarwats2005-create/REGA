'use server';

import { createHash, randomBytes } from 'node:crypto';
import { refresh } from 'next/cache';
import { getFormatter } from 'next-intl/server';
import { z } from 'zod';
import { setParentPin } from '@/lib/accounts';
import { getAdminContext } from '@/lib/auth/guards';
import { PIN_PATTERN } from '@/lib/auth/driver-login-contract';
import { dbError, fail, ok, type ActionResult } from '@/lib/actions/result';
import { siteUrl } from '@/lib/env';
import { toE164 } from '@/lib/phone';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { createServerSupabase } from '@/lib/supabase/server';

// Parent login without SMS (plan 2026-12-09, Phase B).
// 1. The school admin makes a one-time link (7 days, one use) and sends it on WhatsApp.
// 2. The parent opens it, types their phone (must be the number the school saved; 5 wrong = link dead),
//    chooses a 4-digit PIN, and is logged in. Later: phone + PIN on the login page.
// The token is only in the link; the database keeps its SHA-256. The PIN is never stored or sent back.

const LINK_DAYS = 7;

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}

/** Admin: a new login link for one parent of the school. Older unused links of that parent stop working. */
export async function createLoginLink(parentId: string): Promise<ActionResult<{ url: string; expiresText: string; madeAt: string }>> {
  const ctx = await getAdminContext();
  if (!ctx) return fail('notAllowed');
  if (!z.guid().safeParse(parentId).success) return fail('notAllowed');

  // RLS shows only this school's profiles.
  const { data: parent } = await ctx.supabase.from('profiles').select('id, role, active, phone').eq('id', parentId).maybeSingle();
  if (!parent || parent.role !== 'parent' || !parent.active || !parent.phone) return fail('notAllowed');
  const { data: school } = await ctx.supabase.from('schools').select('default_locale').eq('id', ctx.schoolId).maybeSingle();

  const token = randomBytes(24).toString('base64url');
  const now = Date.now();
  const expiresAt = new Date(now + LINK_DAYS * 24 * 3600 * 1000).toISOString();

  await ctx.supabase.from('login_links').delete().eq('parent_id', parentId).is('used_at', null);
  const { error } = await ctx.supabase.from('login_links').insert({
    parent_id: parentId,
    school_id: ctx.schoolId,
    token_hash: hashToken(token),
    expires_at: expiresAt,
  });
  if (error) return dbError(error);

  const locale = school?.default_locale ?? 'ckb';
  const format = await getFormatter();
  refresh();
  return ok({
    url: `${siteUrl().replace(/\/$/, '')}/${locale}/j/${token}`,
    expiresText: format.dateTime(new Date(expiresAt), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Baghdad' }),
    madeAt: new Date(now).toISOString(),
  });
}

export type LinkStepResult =
  | { status: 'ok' }
  | { status: 'wrongPhone'; triesLeft: number }
  | { status: 'dead' }
  | { status: 'phoneInvalid' }
  | { status: 'pinInvalid' }
  | { status: 'pinMismatch' }
  | { status: 'error' }
  /** The PIN is saved but this phone could not log in right away: use the login page. */
  | { status: 'pinSaved' };

const Token = z.string().min(20).max(200);

async function checkLink(token: string, phone: string, consume: boolean) {
  const { data, error } = await createAdminSupabase().rpc('server_login_link_check', {
    p_token: token,
    p_phone: phone,
    p_consume: consume,
  });
  const row = data?.[0];
  if (error || !row) {
    console.error('login-link: check failed', error?.message);
    return null;
  }
  return row;
}

function fromCheck(row: { result: 'ok' | 'wrong_phone' | 'dead'; tries_left: number }): LinkStepResult {
  if (row.result === 'wrong_phone') return { status: 'wrongPhone', triesLeft: row.tries_left };
  if (row.result === 'dead') return { status: 'dead' };
  return { status: 'ok' };
}

/** Public: the page loaded on a phone (scripts ran), so the admin sees "link opened". */
export async function markLinkOpened(rawToken: string): Promise<void> {
  const token = Token.safeParse(rawToken);
  if (!token.success) return;
  await createAdminSupabase().rpc('server_login_link_opened', { p_token: token.data });
}

/** Public, step 1: is this the number the school saved? A wrong number counts against the link. */
export async function checkLinkPhone(rawToken: string, rawPhone: string): Promise<LinkStepResult> {
  const token = Token.safeParse(rawToken);
  if (!token.success) return { status: 'dead' };
  const phone = toE164(rawPhone);
  if (!phone) return { status: 'phoneInvalid' };
  const row = await checkLink(token.data, phone, false);
  return row ? fromCheck(row) : { status: 'error' };
}

/** Public, step 2: the parent's own PIN (typed twice). Uses the link up, sets the PIN, logs the parent in. */
export async function finishLink(rawToken: string, rawPhone: string, pin: string, pinAgain: string): Promise<LinkStepResult> {
  const token = Token.safeParse(rawToken);
  if (!token.success) return { status: 'dead' };
  const phone = toE164(rawPhone);
  if (!phone) return { status: 'phoneInvalid' };
  if (!PIN_PATTERN.test(pin)) return { status: 'pinInvalid' };
  if (pin !== pinAgain) return { status: 'pinMismatch' };

  const row = await checkLink(token.data, phone, true);
  if (!row) return { status: 'error' };
  if (row.result !== 'ok' || !row.parent_id || !row.phone) return fromCheck(row);

  const set = await setParentPin({ userId: row.parent_id, phone: row.phone, pin });
  if (!set.ok) {
    await createAdminSupabase().rpc('server_login_link_release', { p_token: token.data });
    return { status: 'error' };
  }

  // Log in right away on this phone (the session cookie is set by this server action).
  const supabase = await createServerSupabase();
  const { error } = await supabase.auth.signInWithPassword({ email: set.value.email, password: set.value.password });
  if (error) {
    // The PIN is saved; the parent can still log in on the login page.
    console.error('login-link: sign-in after PIN failed', error.code);
    return { status: 'pinSaved' };
  }
  return { status: 'ok' };
}
