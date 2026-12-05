import 'server-only';
import { cache } from 'react';
import { createServerSupabase } from '@/lib/supabase/server';
import type { Tables } from '@/types/database';

export type Profile = Tables<'profiles'>;
export type SchoolSummary = Pick<Tables<'schools'>, 'id' | 'name' | 'active'>;

export interface Session {
  userId: string | null;
  profile: Profile | null;
  school: SchoolSummary | null;
  /** Logged in with a temporary password the owner made; should choose their own. */
  tempPassword: boolean;
}

/** Who is logged in, their profile and their school. Read once per request. */
export const getSession = cache(async (): Promise<Session> => {
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const sub = data?.claims.sub;
  const userId = typeof sub === 'string' ? sub : null;
  if (!userId) return { userId: null, profile: null, school: null, tempPassword: false };
  const appMeta: unknown = data?.claims.app_metadata;
  const tempPassword =
    typeof appMeta === 'object' && appMeta !== null && (appMeta as { temp_password?: unknown }).temp_password === true;

  const { data: profile } = await supabase.from('profiles').select('*').eq('id', userId).maybeSingle();
  if (!profile) return { userId, profile: null, school: null, tempPassword };

  let school: SchoolSummary | null = null;
  if (profile.school_id) {
    const { data: row } = await supabase
      .from('schools')
      .select('id, name, active')
      .eq('id', profile.school_id)
      .maybeSingle();
    school = row ?? null;
  }
  return { userId, profile, school, tempPassword };
});
