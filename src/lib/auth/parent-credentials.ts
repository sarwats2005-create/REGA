import { createHmac } from 'node:crypto';

// How a parent's "phone + 4-digit PIN" becomes a normal Supabase login (no SMS, no cost).
// Like drivers: the real password is a keyed hash of phone + PIN, with the server-only pepper
// (DRIVER_PIN_PEPPER). A "parent:" prefix keeps it different from a driver password, even
// for the same phone and PIN. The login is a hidden email, so no SMS provider is needed.
// No 'server-only' import here, so the privacy test can use it too. Never import from browser code.

export const PARENT_EMAIL_DOMAIN = 'parents.rega-bus.example.com';

export function parentEmail(e164Phone: string): string {
  return `p${e164Phone.replace(/^\+/, '')}@${PARENT_EMAIL_DOMAIN}`;
}

export function deriveParentPassword(pepper: string, e164Phone: string, pin: string): string {
  return createHmac('sha256', pepper).update(`parent:${e164Phone}:${pin}`).digest('base64url');
}

/** The key the PIN lock counts under (separate from a driver with the same phone). */
export function parentLockKey(e164Phone: string): string {
  return `parent:${e164Phone}`;
}
