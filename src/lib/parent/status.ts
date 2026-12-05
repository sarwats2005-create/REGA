import type { Tone } from '@/components/ui/Card';
import type { LatLng } from '@/lib/map/cities';
import type { Database, RouteType, TripEventType, TripStatus } from '@/types/database';

// What a parent sees about one child today. Used by the parent home (server) and the live
// screen (phone). Everything here comes from parent_children / parent_child_live only.

export type ChildStatus = 'waiting' | 'on_the_way' | 'picked_up' | 'absent' | 'dropped_off' | 'finished';

/** Colour = meaning: orange on the way, green done, red absent, gray nothing yet. */
export const STATUS_TONE: Record<ChildStatus, Tone> = {
  waiting: 'gray',
  on_the_way: 'orange',
  picked_up: 'green',
  absent: 'red',
  dropped_off: 'green',
  finished: 'gray',
};

export function childStatus(tripStatus: TripStatus | null, last: TripEventType | null): ChildStatus {
  if (last) return last;
  if (tripStatus === 'running') return 'on_the_way';
  if (tripStatus === 'finished') return 'finished';
  return 'waiting';
}

type ChildRow = Database['public']['Functions']['parent_children']['Returns'][number];

export interface ChildRoute {
  routeId: string;
  routeName: string;
  routeType: RouteType;
  /** HH:MM, Baghdad time. */
  startTime: string;
  tripId: string | null;
  tripStatus: TripStatus | null;
  lastEvent: TripEventType | null;
}

export interface Child {
  id: string;
  name: string;
  routes: ChildRoute[];
}

/** parent_children gives one row per child and route; this makes one entry per child. */
export function groupChildren(rows: ChildRow[]): Child[] {
  const children = new Map<string, Child>();
  for (const row of rows) {
    const child = children.get(row.student_id) ?? { id: row.student_id, name: row.full_name, routes: [] };
    if (row.route_id && row.route_name && row.route_type && row.start_time) {
      child.routes.push({
        routeId: row.route_id,
        routeName: row.route_name,
        routeType: row.route_type,
        startTime: row.start_time.slice(0, 5),
        tripId: row.trip_id,
        tripStatus: row.trip_status,
        lastEvent: row.last_event,
      });
    }
    children.set(row.student_id, child);
  }
  return [...children.values()];
}

export interface NextTrip {
  time: string;
  /** False when today's trips are over (the next one is on another day). */
  today: boolean;
}

export interface ChildDay {
  /** The route to show: the running one, else the last one used today, else the next one. */
  route: ChildRoute | null;
  status: ChildStatus;
  running: boolean;
  next: NextTrip | null;
}

const byStart = (a: ChildRoute, b: ChildRoute) => a.startTime.localeCompare(b.startTime);

export function childDay(routes: ChildRoute[], nowHHMM: string): ChildDay {
  const running = routes.find((r) => r.tripStatus === 'running') ?? null;
  const used = routes.filter((r) => r.tripStatus === 'finished' || r.lastEvent).sort(byStart).at(-1) ?? null;
  const laterToday = routes.filter((r) => !r.tripStatus || r.tripStatus === 'scheduled').filter((r) => r.startTime > nowHHMM).sort(byStart)[0] ?? null;
  const earliest = [...routes].sort(byStart)[0] ?? null;

  const next: NextTrip | null = running
    ? null
    : laterToday
      ? { time: laterToday.startTime, today: true }
      : earliest
        ? { time: earliest.startTime, today: false }
        : null;

  if (running) return { route: running, status: childStatus('running', running.lastEvent), running: true, next };
  if (used) return { route: used, status: childStatus(used.tripStatus, used.lastEvent), running: false, next };
  return { route: laterToday ?? earliest, status: 'waiting', running: false, next };
}

/** Time of day in Baghdad as HH:MM (routes.start_time is a Baghdad time). */
export function baghdadClock(date: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Baghdad',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).format(date);
}

// ── live screen ──────────────────────────────────────────────────────

export interface BusFix extends LatLng {
  /** When the driver's phone measured it (ms). */
  at: number;
}

export interface Eta {
  /** When the bus should reach the home (ms). */
  at: number;
  /** Straight-line estimate (road data was not available). */
  approximate: boolean;
}

export interface LiveState {
  tripId: string | null;
  home: LatLng | null;
  bus: BusFix | null;
  eta: Eta | null;
  lastEvent: TripEventType | null;
}

type LiveRow = Database['public']['Functions']['parent_child_live']['Returns'][number];

export function liveFromRow(row: LiveRow | undefined): LiveState {
  if (!row) return { tripId: null, home: null, bus: null, eta: null, lastEvent: null };
  const at = row.bus_at ? Date.parse(row.bus_at) : NaN;
  const etaAt = row.eta_at ? Date.parse(row.eta_at) : NaN;
  return {
    tripId: row.trip_id,
    home: row.home_lat !== null && row.home_lng !== null ? { lat: row.home_lat, lng: row.home_lng } : null,
    bus: row.bus_lat !== null && row.bus_lng !== null && Number.isFinite(at) ? { lat: row.bus_lat, lng: row.bus_lng, at } : null,
    eta: Number.isFinite(etaAt) ? { at: etaAt, approximate: row.eta_approximate === true } : null,
    lastEvent: row.last_event,
  };
}

/** The bus is shown only while the trip runs and this child's own stop is not done yet. */
export function busVisible(state: Pick<LiveState, 'tripId' | 'lastEvent'>): boolean {
  return state.tripId !== null && state.lastEvent !== 'dropped_off' && state.lastEvent !== 'absent';
}
