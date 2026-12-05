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
