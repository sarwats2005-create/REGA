import 'server-only';
import { cleanEnv } from './env';

// Secret settings. This file can never be bundled into browser code.

function need(name: string, raw: string | undefined): string {
  const value = cleanEnv(raw);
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
  return cleanEnv(process.env.ORS_API_KEY) ?? null;
}

export interface VapidConfig {
  subject: string;
  publicKey: string;
  privateKey: string;
}

/** Keys for phone alerts (Web Push). Optional: without them, no alerts are sent. */
export function vapidConfig(): VapidConfig | null {
  const publicKey = cleanEnv(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY);
  const privateKey = cleanEnv(process.env.VAPID_PRIVATE_KEY);
  const subject = cleanEnv(process.env.VAPID_SUBJECT);
  return publicKey && privateKey && subject ? { subject, publicKey, privateKey } : null;
}

/** Shared secret for the database timer that calls /api/cron/* (migration 0026). Null = those calls are refused. */
export function cronSecret(): string | null {
  const value = cleanEnv(process.env.CRON_SECRET);
  return value && value.length >= 32 ? value : null;
}

export function driverPinPepper(): string {
  // Not cleaned: the PIN key must stay exactly as it was, or every driver PIN stops working.
  const value = process.env.DRIVER_PIN_PEPPER;
  if (!value) throw new Error('Missing DRIVER_PIN_PEPPER. Add it to .env.local (and to Vercel).');
  if (value.length < 32) {
    throw new Error('DRIVER_PIN_PEPPER must be at least 32 characters long.');
  }
  return value;
}
