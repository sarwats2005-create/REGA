'use server';

import { fail, ok, type ActionResult } from '@/lib/actions/result';
import { createServerSupabase } from '@/lib/supabase/server';
import { LocationLinkInput } from '@/lib/validation';

/** The parent's "Save my home" on the one-time link page. No login: the link itself is the key. */
export async function saveHomeFromLink(raw: { token: string; lat: number; lng: number }): Promise<ActionResult> {
  const parsed = LocationLinkInput.safeParse(raw);
  if (!parsed.success) return fail('locationInvalid');
  const supabase = await createServerSupabase();
  const { error } = await supabase.rpc('location_link_save', {
    p_token: parsed.data.token,
    p_lat: parsed.data.lat,
    p_lng: parsed.data.lng,
  });
  if (error) return fail(error.message.includes('invalid_location') ? 'locationInvalid' : 'linkInvalid');
  return ok(null);
}
