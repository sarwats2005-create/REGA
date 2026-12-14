'use client';

import { get, update } from 'idb-keyval';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, TripEventType } from '@/types/database';

/** Why the driver's phone ends the trip (the database refuses until every child is done). */
export type DriverEndReason = 'driver' | 'school_arrival' | 'school_auto';

// The driver's "outbox", saved on the phone (IndexedDB). Every bus position, every
// Picked up / Absent / Dropped off and the End trip go in here first, then are sent.
// With no internet they wait here (even if the app is closed) and are sent when it is back.
// A tap the server refuses is never thrown away silently: it goes to the "not saved" list,
// which the driver sees until they tap OK.

export type QueueItem =
  | {
      id: string;
      kind: 'position';
      tripId: string;
      lat: number;
      lng: number;
      speed: number | null;
      heading: number | null;
      accuracy: number | null;
      at: string;
    }
  | {
      id: string;
      kind: 'event';
      tripId: string;
      studentId: string;
      type: TripEventType;
      lat: number | null;
      lng: number | null;
      at: string;
      /** Not sent before this time (ms): the 10-second Undo window. */
      sendAfter: number;
    }
  /** `reason` (migration 0025): driver, school_arrival (the button) or school_auto (1 minute at the school). Older items have none. */
  | { id: string; kind: 'end'; tripId: string; reason?: DriverEndReason };

export type EventItem = Extract<QueueItem, { kind: 'event' }>;

/** A tap the server refused (e.g. the trip was already closed, or the child was taken off the route). */
export interface FailedTap {
  id: string;
  tripId: string;
  studentId: string;
  type: TripEventType;
  at: string;
}

const KEY = 'rega-driver-queue';
const FAILED_KEY = 'rega-driver-failed';
const MAX_POSITIONS = 1000; // about 50 minutes at one position every 3 s

type Client = SupabaseClient<Database>;
export type Outcome = 'sent' | 'retry' | 'refused';

export async function readQueue(): Promise<QueueItem[]> {
  return (await get<QueueItem[]>(KEY)) ?? [];
}

export async function readFailed(): Promise<FailedTap[]> {
  return (await get<FailedTap[]>(FAILED_KEY)) ?? [];
}

/** The driver has seen the "not saved" list (and told the office). */
export async function clearFailed(): Promise<void> {
  await update<FailedTap[]>(FAILED_KEY, () => []);
}

/** Saves an item on the phone. Throws if the phone cannot save it (the screen must say so). */
export async function enqueue(item: QueueItem): Promise<void> {
  await update<QueueItem[]>(KEY, (current = []) => {
    const next = [...current, item];
    // Very long offline: keep the newest positions, never drop taps.
    let extra = next.filter((i) => i.kind === 'position').length - MAX_POSITIONS;
    return extra > 0 ? next.filter((i) => !(i.kind === 'position' && extra-- > 0)) : next;
  });
}

/** Undo: take a tap out before it was sent. True if it was still waiting. */
export async function cancel(id: string): Promise<boolean> {
  let found = false;
  await update<QueueItem[]>(KEY, (current = []) =>
    current.filter((item) => {
      if (item.id === id && item.kind === 'event') found = true;
      return item.id !== id;
    }),
  );
  return found;
}

/** Ending the trip: taps still in their Undo window are sent now. */
export async function releaseWaiting(tripId: string): Promise<void> {
  await update<QueueItem[]>(KEY, (current = []) =>
    current.map((item) => (item.kind === 'event' && item.tripId === tripId ? { ...item, sendAfter: 0 } : item)),
  );
}

/** What is still on the phone for one trip: taps not sent yet, and whether "End trip" is waiting. */
export function pendingFor(items: QueueItem[], tripId: string): { taps: EventItem[]; ended: boolean } {
  return {
    taps: items.filter((i): i is EventItem => i.kind === 'event' && i.tripId === tripId),
    ended: items.some((i) => i.kind === 'end' && i.tripId === tripId),
  };
}

/**
 * What to do with an answer from the server.
 *  - no error → sent
 *  - no code (no internet, server gateway hiccup) → retry
 *  - "permission denied" from Postgres = the phone's login was not ready (e.g. right after being
 *    offline a long time) → retry
 *  - our own clear refusals: 42501 not_allowed / student_not_on_route, 22xxx bad data,
 *    23xxx trip or child no longer there, P0001 → refused
 *  - anything else (database busy, timeout, login expired: PGRST…, 08…, 40…, 53…, 57…) → retry
 */
export function classify(error: { code?: string | null; message?: string | null } | null): Outcome {
  if (!error) return 'sent';
  const code = error.code ?? '';
  if (!code) return 'retry';
  if ((error.message ?? '').toLowerCase().includes('permission denied')) return 'retry';
  if (code === '42501' || code === 'P0001' || code.startsWith('22') || code.startsWith('23')) return 'refused';
  return 'retry';
}

async function send(supabase: Client, item: QueueItem): Promise<Outcome> {
  const { error } =
    item.kind === 'position'
      ? await supabase.rpc('driver_post_position', {
          p_trip_id: item.tripId,
          p_lat: item.lat,
          p_lng: item.lng,
          p_speed: item.speed,
          p_heading: item.heading,
          p_accuracy: item.accuracy,
          p_at: item.at,
        })
      : item.kind === 'event'
        ? await supabase.rpc('driver_mark_stop', {
            p_trip_id: item.tripId,
            p_student_id: item.studentId,
            p_type: item.type,
            p_lat: item.lat,
            p_lng: item.lng,
            p_at: item.at,
            p_event_id: item.id,
          })
        : await supabase.rpc('driver_end_trip', { p_trip_id: item.tripId, p_reason: item.reason ?? 'driver' });
  return classify(error);
}

let flushing = false;

/**
 * Sends everything that is due, in order. Stops at the first temporary problem (it tries again
 * next time). Refused positions / End trip are dropped (the trip is already closed); refused taps
 * move to the "not saved" list.
 */
export async function flush(supabase: Client): Promise<{ left: number }> {
  if (flushing) return { left: (await readQueue()).length };
  flushing = true;
  try {
    const items = await readQueue();
    if (items.length === 0) return { left: 0 };
    // Never send without a working login: the server would refuse, and the item would be lost.
    const { data: auth } = await supabase.auth.getSession();
    if (!auth.session) return { left: items.length };

    const done = new Set<string>();
    const refusedTaps: FailedTap[] = [];
    const now = Date.now();
    for (const item of items) {
      if (item.kind === 'event' && item.sendAfter > now) continue;
      // End trip only after every tap of that trip before it has been handled.
      if (item.kind === 'end' && items.some((i) => i.kind === 'event' && i.tripId === item.tripId && !done.has(i.id))) {
        continue;
      }
      const outcome = await send(supabase, item);
      if (outcome === 'retry') break;
      if (outcome === 'refused' && item.kind === 'event') {
        refusedTaps.push({ id: item.id, tripId: item.tripId, studentId: item.studentId, type: item.type, at: item.at });
      }
      done.add(item.id);
    }
    if (refusedTaps.length > 0) {
      await update<FailedTap[]>(FAILED_KEY, (current = []) => [...current, ...refusedTaps]);
    }
    let left = 0;
    await update<QueueItem[]>(KEY, (current = []) => {
      const rest = current.filter((item) => !done.has(item.id));
      left = rest.length;
      return rest;
    });
    return { left };
  } finally {
    flushing = false;
  }
}
