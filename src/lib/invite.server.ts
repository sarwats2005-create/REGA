import 'server-only';
import type { createServerSupabase } from '@/lib/supabase/server';

type Db = Awaited<ReturnType<typeof createServerSupabase>>;

/** When the invite was last opened, or null (also while migration 0018 is not applied: the read then fails quietly). */
export async function loadInvitedAt(supabase: Db, profileId: string): Promise<string | null> {
  const { data, error } = await supabase.from('profiles').select('invited_at').eq('id', profileId).maybeSingle();
  if (error || !data) return null;
  return data.invited_at ?? null;
}
