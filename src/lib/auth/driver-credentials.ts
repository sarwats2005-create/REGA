import { createHmac } from 'node:crypto';

// How a driver's "phone + 4-digit PIN" becomes a normal Supabase login.
// The real password is a keyed hash of phone + PIN. The key (DRIVER_PIN_PEPPER) lives only
// on the server, so knowing a PIN is useless without going through our login route, which
// locks the account after 5 wrong tries.
// No 'server-only' import here, so the seed and test scripts can use it too.
// Never import this file from browser code.

export const DRIVER_EMAIL_DOMAIN = 'drivers.rega-bus.example.com';

export function driverEmail(e164Phone: string): string {
  return `d${e164Phone.replace(/^\+/, '')}@${DRIVER_EMAIL_DOMAIN}`;
}

export function deriveDriverPassword(pepper: string, e164Phone: string, pin: string): string {
  return createHmac('sha256', pepper).update(`${e164Phone}:${pin}`).digest('base64url');
}

// Parents (plan 2026-12-09, Phase B): the same idea. The parent's phone login gets the password
// HMAC(pepper, "parent:" + phone + ":" + PIN), set only by the server when the parent uses a one-time link.
// The PIN is tied to the phone: a new phone needs a new link.

export function deriveParentPassword(pepper: string, e164Phone: string, pin: string): string {
  return createHmac('sha256', pepper).update(`parent:${e164Phone}:${pin}`).digest('base64url');
}

/** Supabase keeps phone logins without the "+". */
export function authPhone(e164Phone: string): string {
  return e164Phone.replace(/^\+/, '');
}
