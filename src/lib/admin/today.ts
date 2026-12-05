import type { Tone } from '@/components/ui/Card';
import type { Database, TripEventType } from '@/types/database';

// The school admin's "Today" dashboard. Rows come from admin_today / admin_route_today only.

export type TodayRow = Database['public']['Functions']['admin_today']['Returns'][number];
export type RouteStopToday = Database['public']['Functions']['admin_route_today']['Returns'][number];

/** running = on the road; late = start time passed 15+ min ago and no trip yet; later = starts later today. */
export type RouteState = 'running' | 'finished' | 'late' | 'later';

/** A bus without a new position for this long is shown as "no GPS". */
export const NO_GPS_AFTER_MS = 60_000;
/** A trip that has not started this long after its start time is shown as late. */
const LATE_AFTER_MIN = 15;

export const ROUTE_STATE_TONE: Record<RouteState, Tone> = {
  running: 'orange',
  finished: 'green',
  late: 'red',
  later: 'gray',
};

function minutesOf(hhmm: string): number {
  const [h = '0', m = '0'] = hhmm.split(':');
  return Number(h) * 60 + Number(m);
}

/** `nowHHMM` is the Baghdad time of day (routes.start_time is a Baghdad time). */
export function routeState(row: Pick<TodayRow, 'trip_status' | 'start_time'>, nowHHMM: string): RouteState {
  if (row.trip_status === 'running') return 'running';
  if (row.trip_status === 'finished') return 'finished';
  return minutesOf(nowHHMM) - minutesOf(row.start_time) >= LATE_AFTER_MIN ? 'late' : 'later';
}

/** Stops with a pickup, absence or drop-off on today's trip. */
export function stopsDone(row: Pick<TodayRow, 'picked_up' | 'absent' | 'dropped_off'>): number {
  return row.picked_up + row.absent + row.dropped_off;
}

export function hasNoGps(row: Pick<TodayRow, 'trip_status' | 'bus_at'>, now: number): boolean {
  if (row.trip_status !== 'running') return false;
  return !row.bus_at || now - new Date(row.bus_at).getTime() > NO_GPS_AFTER_MS;
}

export const EVENT_TONE: Record<TripEventType, Tone> = {
  picked_up: 'green',
  absent: 'red',
  dropped_off: 'green',
};
