import 'server-only';
import type { SupabaseClient } from '@supabase/supabase-js';
import { metres } from '@/lib/driver/nav';
import { blockedSquare } from '@/lib/driver/reroute';
import type { LatLng } from '@/lib/map/cities';
import type { Database, TripEventType } from '@/types/database';
import type { AvoidRings } from './directions';

// What the driver's own login may route to: the stops of their own running trip (read with THEIR
// login through driver_trip_stops, so the database decides), and the blocked places on that route.

export interface DriverStopRow {
  studentId: string;
  order: number;
  lat: number | null;
  lng: number | null;
  last: TripEventType | null;
}

export type DriverStop = DriverStopRow & LatLng;

/** All stops of the trip (also those without a home pin), in the trip's order. Null = not allowed. */
export async function tripStops(supabase: SupabaseClient<Database>, tripId: string): Promise<DriverStopRow[] | null> {
  const { data: allowed } = await supabase.rpc('driver_owns_running_trip', { p_trip_id: tripId });
  if (allowed !== true) return null;
  const { data, error } = await supabase.rpc('driver_trip_stops', { p_trip_id: tripId });
  if (error || !data) return null;
  return data.map((s) => ({ studentId: s.student_id, order: s.stop_order, lat: s.lat, lng: s.lng, last: s.last_event }));
}

export const hasHome = (s: DriverStopRow): s is DriverStop => s.lat !== null && s.lng !== null;

/** The stop asked for: by id, or (older phones) the stop within 50 m of the place sent. */
export function findStop(stops: DriverStopRow[], studentId: string | undefined, to: LatLng | undefined): DriverStop | null {
  const homes = stops.filter(hasHome);
  if (studentId) return homes.find((s) => s.studentId === studentId) ?? null;
  return to ? (homes.find((s) => metres(s, to) <= 50) ?? null) : null;
}

/** Squares around the blocked roads reported on this route in the last 3 hours. */
export async function avoidRings(supabase: SupabaseClient<Database>, tripId: string): Promise<AvoidRings> {
  const { data } = await supabase.rpc('driver_road_reports', { p_trip_id: tripId });
  return (data ?? []).slice(0, 10).map((r) => blockedSquare({ lat: r.lat, lng: r.lng }));
}
