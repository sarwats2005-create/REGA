import 'server-only';
import { cityCenter, middleOf, type LatLng } from '@/lib/map/cities';
import type { createServerSupabase } from '@/lib/supabase/server';

type ServerSupabase = Awaited<ReturnType<typeof createServerSupabase>>;

/** Where a school's maps open: the middle of its known homes, else its city, else Erbil. */
export async function schoolMapCenter(supabase: ServerSupabase, schoolId: string): Promise<LatLng> {
  const [{ data: homes }, { data: school }] = await Promise.all([
    supabase.from('students_admin').select('home_lat, home_lng').eq('active', true).not('home_lat', 'is', null).limit(300),
    supabase.from('schools').select('city').eq('id', schoolId).maybeSingle(),
  ]);
  const points = (homes ?? []).flatMap((h) =>
    h.home_lat !== null && h.home_lng !== null ? [{ lat: h.home_lat, lng: h.home_lng }] : [],
  );
  return middleOf(points) ?? cityCenter(school?.city ?? '');
}
