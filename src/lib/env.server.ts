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

export function driverPinPepper(): string {
  const value = need('DRIVER_PIN_PEPPER', process.env.DRIVER_PIN_PEPPER);
  if (value.length < 32) {
    throw new Error('DRIVER_PIN_PEPPER must be at least 32 characters long.');
  }
  return value;
}
