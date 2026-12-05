'use client';

import { get, update } from 'idb-keyval';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database, TripEventType } from '@/types/database';

// The driver's "outbox", saved on the phone (IndexedDB). Every bus position, every
// Picked up / Absent / Dropped off and the End trip go in here first, then are sent.
// With no internet they wait here (even if the app is closed) and are sent when it is back.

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
  | { id: string; kind: 'end'; tripId: string };

const KEY = 'rega-driver-queue';
const MAX_POSITIONS = 600; // about 50 minutes at one position every 5 s

type Client = SupabaseClient<Database>;
type Outcome = 'sent' | 'drop' | 'retry';

export async function readQueue(): Promise<QueueItem[]> {
  return (await get<QueueItem[]>(KEY)) ?? [];
}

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
        : await supabase.rpc('driver_end_trip', { p_trip_id: item.tripId });
  if (!error) return 'sent';
  // No code = the request never reached the server (no internet): try again later.
  // With a code the server said no (e.g. the trip already ended): keeping it would block the rest.
  return error.code ? 'drop' : 'retry';
}

let flushing = false;

/** Sends everything that is due, in order. Stops at the first "no internet". */
export async function flush(supabase: Client): Promise<{ left: number }> {
  if (flushing) return { left: (await readQueue()).length };
  flushing = true;
  try {
    const items = await readQueue();
    const done = new Set<string>();
    const now = Date.now();
    for (const item of items) {
      if (item.kind === 'event' && item.sendAfter > now) continue;
      // End trip only after every tap of that trip before it has been sent.
      if (item.kind === 'end' && items.some((i) => i.kind === 'event' && i.tripId === item.tripId && !done.has(i.id))) {
        continue;
      }
      const outcome = await send(supabase, item);
      if (outcome === 'retry') break;
      done.add(item.id);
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
