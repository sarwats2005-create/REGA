import 'server-only';
import type { createServerSupabase } from '@/lib/supabase/server';

type Db = Awaited<ReturnType<typeof createServerSupabase>>;

/** When the invite was last opened, or null (also while migration 0018 is not applied: the read then fails quietly). */
export async function loadInvitedAt(supabase: Db, profileId: string): Promise<string | null> {
  const { data, error } = await supabase.from('profiles').select('invited_at').eq('id', profileId).maybeSingle();
  if (error || !data) return null;
  return data.invited_at ?? null;
}

export interface ParentLogins {
  linkMadeAt: string | null;
  linkOpenedAt: string | null;
  joinedAt: string | null;
  lastLoginAt: string | null;
}

/** How far each parent of the admin's school got with logging in. Empty while migration 0019 is not applied. */
export async function loadParentLogins(supabase: Db): Promise<Map<string, ParentLogins>> {
  const { data, error } = await supabase.rpc('admin_parent_logins');
  if (error || !data) return new Map();
  return new Map(
    data.map((row) => [
      row.parent_id,
      { linkMadeAt: row.link_made_at, linkOpenedAt: row.link_opened_at, joinedAt: row.joined_at, lastLoginAt: row.last_login_at },
    ]),
  );
}
