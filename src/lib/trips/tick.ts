import 'server-only';
import { z } from 'zod';
import { sendAlerts, type Alert } from '@/lib/push/send';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { legSeconds, STOP_SECONDS } from './eta';

// One "tick" of a running trip (the driver's phone asks for it every 15 seconds):
//  1. alerts for the trip start and for picked up / absent / dropped off (each sent once);
//  2. at most every 30 seconds: arrival times for the stops still waiting, and the
//     "bus about 5 minutes away" alert. If the last bus position is over 60 s old, the times
//     are "approximate" and no "5 minutes away" alert is sent.
// Call only after checking that the caller is this trip's driver.

const ETA_EVERY_SECONDS = 30;
const FIVE_MINUTES_MS = 5 * 60_000;
/** The bus position is older than this (GPS lost, phone in a pocket): arrival times are only a guess. */
export const STALE_BUS_MS = 60_000;

const eventType = z.enum(['picked_up', 'absent', 'dropped_off']);
const tickState = z.object({
  status: z.enum(['scheduled', 'running', 'finished']),
  school_id: z.string(),
  route_name: z.string(),
  bus: z.object({ lat: z.number(), lng: z.number(), at: z.string() }).nullable(),
  stops: z.array(
    z.object({
      student_id: z.string(),
      name: z.string(),
      lat: z.number().nullable(),
      lng: z.number().nullable(),
      last_event: eventType.nullable(),
      last_event_at: z.string().nullable(),
    }),
  ),
});

export interface TickResult {
  running: boolean;
  etas: number;
  alerts: number;
}

export async function runTick(tripId: string): Promise<TickResult> {
  const admin = createAdminSupabase();
  const { data, error } = await admin.rpc('trip_tick_state', { p_trip_id: tripId });
  const parsed = tickState.safeParse(data);
  if (error || !parsed.success || parsed.data.status !== 'running') return { running: false, etas: 0, alerts: 0 };
  const state = parsed.data;
  const trip = { id: tripId, schoolId: state.school_id, routeName: state.route_name };

  const alerts: Alert[] = state.stops.map((s) => ({ studentId: s.student_id, name: s.name, kind: 'trip_started' }));
  for (const s of state.stops) {
    if (s.last_event) alerts.push({ studentId: s.student_id, name: s.name, kind: s.last_event, at: s.last_event_at });
  }

  let etas = 0;
  const { data: claimed } = state.bus
    ? await admin.rpc('trip_claim_eta', { p_trip_id: tripId, p_every_seconds: ETA_EVERY_SECONDS })
    : { data: false };
  if (state.bus && claimed === true) {
    const done = state.stops.filter((s) => s.last_event).map((s) => s.student_id);
    if (done.length > 0) await admin.from('stop_etas').delete().eq('trip_id', tripId).in('student_id', done);

    const waiting = state.stops.flatMap((s) =>
      !s.last_event && s.lat !== null && s.lng !== null ? [{ ...s, lat: s.lat, lng: s.lng }] : [],
    );
    if (waiting.length > 0) {
      const { seconds, approximate: roughRoute } = await legSeconds([state.bus, ...waiting]);
      const now = Date.now();
      // An old bus position: the times are marked "approximate", and no "5 minutes away" alert
      // is sent from it (the bus may be somewhere else by now).
      const stale = now - Date.parse(state.bus.at) > STALE_BUS_MS;
      const approximate = roughRoute || stale;
      let driving = 0;
      const rows = waiting.map((stop, i) => {
        driving += seconds[i] ?? 0;
        const at = now + (driving + i * STOP_SECONDS) * 1000;
        if (!stale && at - now <= FIVE_MINUTES_MS) alerts.push({ studentId: stop.student_id, name: stop.name, kind: 'five_min' });
        return {
          trip_id: tripId,
          student_id: stop.student_id,
          school_id: state.school_id,
          eta_at: new Date(at).toISOString(),
          approximate,
          updated_at: new Date(now).toISOString(),
        };
      });
      const { error: saveError } = await admin.from('stop_etas').upsert(rows, { onConflict: 'trip_id,student_id' });
      if (saveError) console.warn('ETA: could not save', saveError.message);
      else etas = rows.length;
    }
  }

  const sent = await sendAlerts(admin, trip, alerts);
  return { running: true, etas, alerts: sent };
}
