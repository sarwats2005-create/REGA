import 'server-only';
import { randomInt } from 'node:crypto';
import type { ActionError } from '@/lib/actions/result';
import { deriveDriverPassword, driverEmail } from '@/lib/auth/driver-credentials';
import { driverPinPepper } from '@/lib/env.server';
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

function authPhone(e164: string): string {
  return e164.replace(/^\+/, '');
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

// ── parents: phone + SMS code ───────────────────────────────────────
/** What `ensureParentAccount` changed, so `undoParentAccount` can put it back. */
export interface ParentAccount {
  id: string;
  /** A new parent profile was made just now. */
  created: boolean;
  /** ...and its login too (false when a login without a profile was reused). */
  loginCreated: boolean;
  /** An existing parent that was turned on or given a name: the values before. */
  restore: { active: boolean; full_name: string } | null;
}

/** Finds the parent of this school with this phone, or creates them. Never takes a parent from another school. */
export async function ensureParentAccount(input: {
  schoolId: string;
  fullName: string;
  phone: string;
}): Promise<AccountResult<ParentAccount>> {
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
      return {
        ok: true,
        value: { id: existing.id, created: false, loginCreated: false, restore: { active: existing.active, full_name: existing.full_name } },
      };
    }
    return { ok: true, value: { id: existing.id, created: false, loginCreated: false, restore: null } };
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
  return { ok: true, value: { id: userId, created: true, loginCreated: created, restore: null } };
}

/**
 * Puts back what `ensureParentAccount` did, when the next step (adding the child) failed:
 * a parent made just now is deleted again (only while they have no child), a parent that
 * was turned on or named gets the old values back. So "add student" saves all or nothing.
 */
export async function undoParentAccount(account: ParentAccount): Promise<void> {
  const admin = createAdminSupabase();
  if (account.created) {
    const { count } = await admin
      .from('parent_links')
      .select('student_id', { count: 'exact', head: true })
      .eq('parent_id', account.id);
    if ((count ?? 0) > 0) return;
    await admin.from('profiles').delete().eq('id', account.id).eq('role', 'parent');
    if (account.loginCreated) await admin.auth.admin.deleteUser(account.id);
    return;
  }
  if (account.restore) {
    await admin.from('profiles').update(account.restore).eq('id', account.id).eq('role', 'parent');
  }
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
  const { error: profileError } = await admin.from('profiles').update({ phone: input.newPhone }).eq('id', input.userId);
  if (profileError) return fail(profileError.code === '23505' ? 'phoneTaken' : 'generic');
  return OK_NULL;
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
