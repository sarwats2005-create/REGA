import type { SupabaseClient } from '@supabase/supabase-js';
import type { ServiceArea } from '@/components/map/PinPicker';
import type { Database, HomeSetBy } from '@/types/database';

export interface MyHome {
  lat: number;
  lng: number;
  setAt: string | null;
  setBy: HomeSetBy | null;
}

export interface HomeSetup {
  /** The school's service circle, or null when it cannot be read. */
  area: ServiceArea | null;
  /** The parent's current home pin (the newest of their children), or null. */
  home: MyHome | null;
}

/** What the parent's home screens need (owner rule 2026-12-13): their own pin and their school's circle. */
export async function loadHomeSetup(supabase: SupabaseClient<Database>): Promise<HomeSetup> {
  const [{ data: areaRows }, { data: homeRows }] = await Promise.all([supabase.rpc('school_service_area'), supabase.rpc('parent_home')]);
  const a = areaRows?.[0];
  const h = homeRows?.[0];
  return {
    area: a ? { lat: a.lat, lng: a.lng, radiusM: a.radius_m } : null,
    home: h ? { lat: h.lat, lng: h.lng, setAt: h.set_at, setBy: h.set_by } : null,
  };
}
