import 'server-only';
import type { createServerSupabase } from '@/lib/supabase/server';

type ServerSupabase = Awaited<ReturnType<typeof createServerSupabase>>;

/**
 * Saved avatar keys by id, read with the logged-in client (RLS applies).
 * Asked separately and never fatal: if it fails (for example before migration 0015 is applied)
 * everyone simply shows their default avatar.
 */
export async function loadAvatars(supabase: ServerSupabase, table: 'profiles' | 'students'): Promise<Map<string, string | null>> {
  const { data, error } = await supabase.from(table).select('id, avatar');
  if (error || !data) return new Map();
  return new Map(data.map((row) => [row.id, row.avatar]));
}
