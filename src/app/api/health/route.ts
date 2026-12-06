import { NextResponse } from 'next/server';
import { supabaseAnonKey, supabaseUrl } from '@/lib/env';

// For an uptime monitor: 200 when the app and the database login service answer, 503 if not.
// It reads no data and shows nothing private.

export const dynamic = 'force-dynamic';

export async function GET() {
  let database = false;
  try {
    const res = await fetch(`${supabaseUrl()}/auth/v1/health`, {
      headers: { apikey: supabaseAnonKey() },
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    database = res.ok;
  } catch {
    database = false;
  }
  return NextResponse.json(
    { ok: database, region: process.env.VERCEL_REGION ?? 'local' },
    { status: database ? 200 : 503, headers: { 'Cache-Control': 'no-store' } },
  );
}
