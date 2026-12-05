'use server';

import { clearTempPasswordFlag } from '@/lib/accounts';
import { getSession } from '@/lib/auth/profile';
import { fail, ok, type ActionResult } from '@/lib/actions/result';
import { createServerSupabase } from '@/lib/supabase/server';
import { PASSWORD_MIN, PasswordInput } from '@/lib/validation';

/** Owner and school admins choose their own password (replaces a temporary one). */
export async function changeMyPassword(raw: { password: string; confirm: string }): Promise<ActionResult> {
  const { userId, profile } = await getSession();
  if (!userId || !profile || (profile.role !== 'owner' && profile.role !== 'admin')) return fail('notAllowed');
  const parsed = PasswordInput.safeParse(raw);
  if (!parsed.success) return fail('passwordShort', 'password', { min: PASSWORD_MIN });
  if (parsed.data.password !== parsed.data.confirm) return fail('passwordMismatch', 'confirm');

  const supabase = await createServerSupabase();
  const { error } = await supabase.auth.updateUser({ password: parsed.data.password });
  if (error) {
    if (error.code === 'weak_password') return fail('passwordShort', 'password', { min: PASSWORD_MIN });
    if (error.code === 'same_password') return fail('passwordMismatch', 'password');
    return fail('generic');
  }
  await clearTempPasswordFlag(userId);
  // New login token without the "temporary password" mark.
  await supabase.auth.refreshSession();
  return ok(null);
}
