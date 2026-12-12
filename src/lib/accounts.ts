import 'server-only';
import { randomInt } from 'node:crypto';
import type { ActionError } from '@/lib/actions/result';
import { authPhone, deriveDriverPassword, deriveParentPassword, driverEmail } from '@/lib/auth/driver-credentials';
import { driverPinPepper } from '@/lib/env.server';
import { cleanPersonName, personNameOk } from '@/lib/names';
import { createAdminSupabase } from '@/lib/supabase/admin';
import type { AppLocale } from '@/types/database';

// Creating and changing logins. Uses the SERVICE key, so every caller must first check
// (with getAdminContext / getOwnerContext) that the person may do this for this school.

type Admin = ReturnType<typeof createAdminSupabase>;
export type AccountResult<T> = { ok: true; value: T } | { ok: false; error: ActionError };

const OK_NULL: AccountResult<null> = { ok: true, value: null };
const fail = (error: ActionError): { ok: false; error: ActionError } => ({ ok: false, error });

// No 0/O or 1/I/L, so a password read out on the phone is never mistaken.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** Easy to read and type, e.g. "K7QM-4TX9-PH2W". */
export function generateTempPassword(): string {
  const group = () => Array.from({ length: 4 }, () => ALPHABET.charAt(randomInt(ALPHABET.length))).join('');
  return `${group()}-${group()}-${group()}`;
}

async function findLogin(admin: Admin, email: string | null, phone: string | null): Promise<string | null> {
  const { data, error } = await admin.rpc('server_find_auth_user', { p_email: email, p_phone: phone });
  if (error) throw new Error(`find login: ${error.message}`);
  return data ?? null;
}

async function schoolLocale(admin: Admin, schoolId: string): Promise<AppLocale> {
  const { data } = await admin.from('schools').select('default_locale').eq('id', schoolId).maybeSingle();
  return data?.default_locale ?? 'ckb';
}

// ── drivers: phone + 4-digit PIN ────────────────────────────────────
export async function createDriverAccount(input: {
  schoolId: string;
  fullName: string;
  phone: string;
  pin: string;
}): Promise<AccountResult<string>> {
  const admin = createAdminSupabase();
  const { data: existing } = await admin
    .from('profiles')
    .select('id, school_id')
    .eq('phone', input.phone)
    .eq('role', 'driver')
    .maybeSingle();
  if (existing) return fail(existing.school_id === input.schoolId ? 'driverExists' : 'phoneTaken');

  const email = driverEmail(input.phone);
  const password = deriveDriverPassword(driverPinPepper(), input.phone, input.pin);
  let userId = await findLogin(admin, email, null);
  let created = false;
  if (userId) {
    const { data: other } = await admin.from('profiles').select('id').eq('id', userId).maybeSingle();
    if (other) return fail('phoneTaken');
    const { error } = await admin.auth.admin.updateUserById(userId, { password, email_confirm: true });
    if (error) return fail('generic');
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      app_metadata: { kind: 'driver' },
    });
    if (error || !data.user) return fail('generic');
    userId = data.user.id;
    created = true;
  }

  const { error: profileError } = await admin.from('profiles').insert({
    id: userId,
    school_id: input.schoolId,
    full_name: input.fullName,
    phone: input.phone,
    role: 'driver',
    locale: await schoolLocale(admin, input.schoolId),
  });
  if (profileError) {
    if (created) await admin.auth.admin.deleteUser(userId);
    return fail(profileError.code === '23505' ? 'driverExists' : 'generic');
  }
  await admin.from('login_attempts').delete().eq('phone', input.phone);
  return { ok: true, value: userId };
}

/** New PIN, and optionally a new phone number (the PIN is needed again because it is tied to the phone). */
export async function setDriverLogin(input: {
  userId: string;
  oldPhone: string;
  newPhone: string;
  pin: string;
}): Promise<AccountResult<null>> {
  const admin = createAdminSupabase();
  const phoneChanged = input.newPhone !== input.oldPhone;
  if (phoneChanged) {
    const { data: taken } = await admin
      .from('profiles')
      .select('id')
      .eq('phone', input.newPhone)
      .eq('role', 'driver')
      .neq('id', input.userId)
      .maybeSingle();
    if (taken) return fail('phoneTaken');
    const loginId = await findLogin(admin, driverEmail(input.newPhone), null);
    if (loginId && loginId !== input.userId) return fail('phoneTaken');
  }

  const { error } = await admin.auth.admin.updateUserById(input.userId, {
    email: driverEmail(input.newPhone),
    email_confirm: true,
    password: deriveDriverPassword(driverPinPepper(), input.newPhone, input.pin),
  });
  if (error) return fail('generic');

  if (phoneChanged) {
    const { error: profileError } = await admin.from('profiles').update({ phone: input.newPhone }).eq('id', input.userId);
    if (profileError) return fail(profileError.code === '23505' ? 'phoneTaken' : 'generic');
  }
  await admin.from('login_attempts').delete().in('phone', [input.oldPhone, input.newPhone]);
  return OK_NULL;
}

// ── parents: phone + PIN (set with a one-time link) ───────────────────────────────────────
/** Finds the parent of this school with this phone, or creates them. Never takes a parent from another school. */
export async function ensureParentAccount(input: {
  schoolId: string;
  fullName: string;
  phone: string;
}): Promise<AccountResult<{ id: string; created: boolean }>> {
  // Name rule (migration 0020): UPPERCASE A–Z; an empty name is allowed for a parent.
  const fullName = cleanPersonName(input.fullName);
  if (fullName !== '' && !personNameOk(fullName)) return fail('nameInvalid');
  input = { ...input, fullName };
  const admin = createAdminSupabase();
  const { data: existing } = await admin
    .from('profiles')
    .select('id, school_id, active, full_name')
    .eq('phone', input.phone)
    .eq('role', 'parent')
    .maybeSingle();
  if (existing) {
    if (existing.school_id !== input.schoolId) return fail('phoneTaken');
    const patch: { active?: boolean; full_name?: string } = {};
    if (!existing.active) patch.active = true;
    if (input.fullName && !existing.full_name) patch.full_name = input.fullName;
    if (patch.active !== undefined || patch.full_name !== undefined) {
      const { error } = await admin.from('profiles').update(patch).eq('id', existing.id);
      if (error) return fail('generic');
    }
    return { ok: true, value: { id: existing.id, created: false } };
  }

  let userId = await findLogin(admin, null, input.phone);
  let created = false;
  if (userId) {
    const { data: other } = await admin.from('profiles').select('id').eq('id', userId).maybeSingle();
    if (other) return fail('phoneTaken');
  } else {
    const { data, error } = await admin.auth.admin.createUser({
      phone: authPhone(input.phone),
      phone_confirm: true,
      app_metadata: { kind: 'parent' },
    });
    if (error || !data.user) return fail(error?.code === 'phone_exists' ? 'phoneTaken' : 'generic');
    userId = data.user.id;
    created = true;
  }

  const { error: profileError } = await admin.from('profiles').insert({
    id: userId,
    school_id: input.schoolId,
    full_name: input.fullName,
    phone: input.phone,
    role: 'parent',
    locale: await schoolLocale(admin, input.schoolId),
  });
  if (profileError) {
    if (created) await admin.auth.admin.deleteUser(userId);
    return fail(profileError.code === '23505' ? 'phoneTaken' : 'generic');
  }
  return { ok: true, value: { id: userId, created } };
}

export async function setParentPhone(input: { userId: string; newPhone: string }): Promise<AccountResult<null>> {
  const admin = createAdminSupabase();
  const { data: taken } = await admin
    .from('profiles')
    .select('id')
    .eq('phone', input.newPhone)
    .eq('role', 'parent')
    .neq('id', input.userId)
    .maybeSingle();
  if (taken) return fail('phoneTaken');
  const loginId = await findLogin(admin, null, input.newPhone);
  if (loginId && loginId !== input.userId) return fail('phoneTaken');

  const { error } = await admin.auth.admin.updateUserById(input.userId, {
    phone: authPhone(input.newPhone),
    phone_confirm: true,
  });
  if (error) return fail(error.code === 'phone_exists' ? 'phoneTaken' : 'generic');
  // The PIN is tied to the phone, so the old PIN stops working: the parent needs a new link ("not joined").
  const { error: profileError } = await admin
    .from('profiles')
    .update({ phone: input.newPhone, pin_set_at: null })
    .eq('id', input.userId);
  if (profileError) return fail(profileError.code === '23505' ? 'phoneTaken' : 'generic');
  return OK_NULL;
}

/**
 * Phase B: the parent opened their one-time link, typed the right phone and picked a PIN.
 * Uses the link (once), then sets the PIN as the login's password. If that fails, the link is given back.
 * A wrong phone counts as a try (5 kill the link): then `triesLeft` says how many are left.
 */
export async function setParentPinFromLink(input: {
  token: string;
  phone: string;
  pin: string;
}): Promise<AccountResult<{ userId: string } | { triesLeft: number }>> {
  const admin = createAdminSupabase();
  const { data: left, error: checkError } = await admin.rpc('server_login_link_check', {
    p_token: input.token,
    p_phone: input.phone,
  });
  if (checkError) return fail('linkInvalid');
  if (left < 5) return { ok: true, value: { triesLeft: left } };

  const startedAt = new Date(Date.now() - 1000).toISOString();
  const { data: parentId, error: useError } = await admin.rpc('server_login_link_use', {
    p_token: input.token,
    p_phone: input.phone,
  });
  if (useError || !parentId) return fail('linkInvalid');

  const { error } = await admin.auth.admin.updateUserById(parentId, {
    phone: authPhone(input.phone),
    phone_confirm: true,
    password: deriveParentPassword(driverPinPepper(), input.phone, input.pin),
  });
  if (error) {
    // Give this link back (only the one just used), so the parent can try again.
    await admin.from('login_links').update({ used_at: null }).eq('parent_id', parentId).gte('used_at', startedAt);
    return fail('generic');
  }
  const now = new Date().toISOString();
  await Promise.all([
    admin.from('profiles').update({ pin_set_at: now, last_login_at: now }).eq('id', parentId),
    admin.from('login_attempts').delete().eq('phone', input.phone),
  ]);
  return { ok: true, value: { userId: parentId } };
}

// ── school admins: email + password (made by the platform owner) ────
export async function createSchoolAdminAccount(input: {
  schoolId: string;
  fullName: string;
  email: string;
}): Promise<AccountResult<{ id: string; tempPassword: string }>> {
  const admin = createAdminSupabase();
  const email = input.email.trim().toLowerCase();
  if (await findLogin(admin, email, null)) return fail('emailTaken');

  const tempPassword = generateTempPassword();
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: tempPassword,
    email_confirm: true,
    app_metadata: { kind: 'staff', temp_password: true },
  });
  if (error || !data.user) return fail(error?.code === 'email_exists' ? 'emailTaken' : 'generic');

  const { error: profileError } = await admin.from('profiles').insert({
    id: data.user.id,
    school_id: input.schoolId,
    full_name: input.fullName,
    role: 'admin',
    locale: await schoolLocale(admin, input.schoolId),
  });
  if (profileError) {
    await admin.auth.admin.deleteUser(data.user.id);
    return fail('generic');
  }
  return { ok: true, value: { id: data.user.id, tempPassword } };
}

/** A new temporary password; the admin is asked to choose their own after logging in. */
export async function resetStaffPassword(userId: string): Promise<AccountResult<string>> {
  const admin = createAdminSupabase();
  const tempPassword = generateTempPassword();
  const { error } = await admin.auth.admin.updateUserById(userId, {
    password: tempPassword,
    app_metadata: { temp_password: true },
  });
  if (error) return fail('generic');
  return { ok: true, value: tempPassword };
}

export async function clearTempPasswordFlag(userId: string): Promise<void> {
  const admin = createAdminSupabase();
  await admin.auth.admin.updateUserById(userId, { app_metadata: { temp_password: false } });
}
