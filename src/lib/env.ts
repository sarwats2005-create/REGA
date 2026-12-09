// Public settings (safe in the browser). Each NEXT_PUBLIC_ name must be written out in
// full so Next.js can put its value into the browser code.

/**
 * Removes invisible characters that sneak in when a value is copied (a BOM mark, zero-width spaces,
 * spaces, new lines). A value pasted into Vercel with a BOM broke every login on 2026-12-09.
 */
export function cleanEnv(value: string | undefined): string | undefined {
  const clean = value?.replace(/[\uFEFF\u200B-\u200D\u2060]/g, '').trim();
  return clean || undefined;
}

function need(name: string, raw: string | undefined): string {
  const value = cleanEnv(raw);
  if (!value) {
    throw new Error(`Missing ${name}. Copy .env.example to .env.local and fill it in (see README).`);
  }
  return value;
}

export function supabaseUrl(): string {
  return need('NEXT_PUBLIC_SUPABASE_URL', process.env.NEXT_PUBLIC_SUPABASE_URL);
}

export function supabaseAnonKey(): string {
  return need('NEXT_PUBLIC_SUPABASE_ANON_KEY', process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export function siteUrl(): string {
  return cleanEnv(process.env.NEXT_PUBLIC_SITE_URL) ?? 'http://localhost:3000';
}
