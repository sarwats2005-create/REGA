import { createBrowserClient } from '@supabase/ssr';
import type { Database } from '@/types/database';
import { supabaseAnonKey, supabaseUrl } from '@/lib/env';

/** Supabase in the browser. Uses only the public key; RLS decides what the user may see. */
export function getBrowserSupabase() {
  // createBrowserClient returns the same client every time in the browser.
  return createBrowserClient<Database>(supabaseUrl(), supabaseAnonKey());
}
