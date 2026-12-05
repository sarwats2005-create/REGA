import 'server-only';

// Secret settings. This file can never be bundled into browser code.

function need(name: string, value: string | undefined): string {
  if (!value) {
    throw new Error(`Missing ${name}. Add it to .env.local (and to Vercel → Settings → Environment Variables).`);
  }
  return value;
}

export function serviceRoleKey(): string {
  return need('SUPABASE_SERVICE_ROLE_KEY', process.env.SUPABASE_SERVICE_ROLE_KEY);
}

/** OpenRouteService key (driving times). Optional: without it, ETAs are straight-line estimates. */
export function orsApiKey(): string | null {
  return process.env.ORS_API_KEY || null;
}

export interface VapidConfig {
  subject: string;
  publicKey: string;
  privateKey: string;
}

/** Keys for phone alerts (Web Push). Optional: without them, no alerts are sent. */
export function vapidConfig(): VapidConfig | null {
  const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
  const privateKey = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT;
  return publicKey && privateKey && subject ? { subject, publicKey, privateKey } : null;
}

export function driverPinPepper(): string {
  const value = need('DRIVER_PIN_PEPPER', process.env.DRIVER_PIN_PEPPER);
  if (value.length < 32) {
    throw new Error('DRIVER_PIN_PEPPER must be at least 32 characters long.');
  }
  return value;
}
