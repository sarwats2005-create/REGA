import 'server-only';
import { createClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import { supabaseUrl } from '@/lib/env';
import { serviceRoleKey } from '@/lib/env.server';

/**
 * Supabase with the SERVICE key: skips RLS. Use only in server routes, only after you have
 * checked who is asking, and never send its results to the browser without filtering.
 */
export function createAdminSupabase() {
  return createClient<Database>(supabaseUrl(), serviceRoleKey(), {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
