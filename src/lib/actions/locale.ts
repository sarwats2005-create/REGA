'use server';

import { isLocale } from '@/i18n/routing';
import { createServerSupabase } from '@/lib/supabase/server';

/** Saves the user's language on their profile, so the app opens in it next time. */
export async function saveMyLocale(next: string): Promise<boolean> {
  if (!isLocale(next)) return false;
  const supabase = await createServerSupabase();
  const { data } = await supabase.auth.getClaims();
  const userId = data?.claims.sub;
  if (typeof userId !== 'string') return false;
  const { error } = await supabase.from('profiles').update({ locale: next }).eq('id', userId);
  return !error;
}
