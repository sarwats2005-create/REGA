'use client';

import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@/types/database';
import { readNavApp, subscribeNavApp, withMotion, type NavApp } from './geo';
import { checkPoint, GPS_RULES, pointAge, steadyHeading, STILL_ASK_MS } from './gps';
import { flush, readFailed, readQueue, type FailedTap, type QueueItem } from './queue';

export interface Fix {
  lat: number;
  lng: number;
  accuracy: number | null;
  speed: number | null;
  heading: number | null;
  /** When the phone measured it (ms). */
  at: number;
}

export type GpsProblem = 'denied' | 'unavailable' | 'unsupported';

const noop = () => () => {};

/**
 * Live GPS while `active`: high accuracy, as often as the phone gives it. Only TRUSTED points come out
 * (master prompt §6): old or impossible points and jumps faster than a bus are dropped; when the phone
 * keeps saying the bus is somewhere else (3 jumps that agree), that place is accepted. The direction of
 * travel is steadied (kept while the bus stands, small wobbles ignored).
 */
export function useGps(active: boolean): { fix: Fix | null; problem: GpsProblem | null } {
  const supported = useSyncExternalStore(noop, () => 'geolocation' in navigator, () => true);
  const [fix, setFix] = useState<Fix | null>(null);
  const [problem, setProblem] = useState<Exclude<GpsProblem, 'unsupported'> | null>(null);

  useEffect(() => {
    if (!active || !supported) return;
    let anchor: Fix | null = null;
    let trusted: Fix | null = null;
    let jumps: Fix[] = [];
    let heading: number | null = null;
    let smallestSkew = Infinity;
    let lastHeard = Date.now();
    let asking = false;
    const take = (position: GeolocationPosition) => {
      const received = Date.now();
      lastHeard = received;
      // Judge the point's age against the phone/GPS clock difference, not the raw timestamp (see pointAge).
      const skew = received - position.timestamp;
      smallestSkew = Math.min(smallestSkew, skew);
      const c = position.coords;
      const raw: Fix = {
        lat: c.latitude,
        lng: c.longitude,
        accuracy: Number.isFinite(c.accuracy) ? c.accuracy : null,
        speed: c.speed !== null && Number.isFinite(c.speed) ? c.speed : null,
        // A standing phone reports heading NaN; moving phones report 0–360.
        heading: c.heading !== null && Number.isFinite(c.heading) ? c.heading : null,
        at: received - pointAge(skew, smallestSkew),
      };
      setProblem(null);
      const rejected = checkPoint(trusted, raw, received);
      if (rejected === 'jump') {
        // Accept the new place only when the next points agree with each other (a real move, not one bad point).
        jumps = [...jumps, raw].slice(-GPS_RULES.JUMPS_TO_ACCEPT);
        const agree = jumps.length === GPS_RULES.JUMPS_TO_ACCEPT && jumps.every((j, i) => i === 0 || checkPoint(jumps[i - 1] ?? null, j, j.at) === null);
        if (!agree) return;
        anchor = null;
      } else if (rejected) {
        return;
      }
      jumps = [];
      // Heading and speed worked out from the movement when the phone does not give them.
      const filled = withMotion(anchor, raw);
      anchor = filled.anchor;
      heading = steadyHeading(heading, filled.fix);
      trusted = { ...filled.fix, heading };
      setFix(trusted);
    };
    const id = navigator.geolocation.watchPosition(
      take,
      (error) => setProblem(error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      // maximumAge 0: never a cached point; the bus moves 10+ m a second.
      { enableHighAccuracy: true, maximumAge: 0, timeout: 30_000 },
    );
    // A standing bus: phones stop sending points when nothing moves, and the badge then said "Lost" while the
    // GPS was fine. Ask for one fresh reading after a quiet spell (one question at a time).
    const still = window.setInterval(() => {
      if (asking || Date.now() - lastHeard < STILL_ASK_MS) return;
      asking = true;
      navigator.geolocation.getCurrentPosition(
        (position) => {
          asking = false;
          take(position);
        },
        () => {
          asking = false;
        },
        { enableHighAccuracy: true, maximumAge: 0, timeout: 10_000 },
      );
    }, 4_000);
    return () => {
      navigator.geolocation.clearWatch(id);
      window.clearInterval(still);
    };
  }, [active, supported]);

  return { fix, problem: supported ? problem : 'unsupported' };
}

/** Keeps the screen on while `active` (asked again when the driver comes back to the app). */
export function useWakeLock(active: boolean): void {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let stopped = false;
    const request = async () => {
      try {
        lock = await navigator.wakeLock.request('screen');
      } catch {
        // Battery saver or not allowed: the "keep the screen on" notice still tells the driver.
      }
    };
    const onVisible = () => {
      if (document.visibilityState === 'visible' && !stopped) void request();
    };
    void request();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      stopped = true;
      document.removeEventListener('visibilitychange', onVisible);
      void lock?.release();
    };
  }, [active]);
}

function subscribeOnline(onChange: () => void): () => void {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(subscribeOnline, () => navigator.onLine, () => true);
}

/** Google Maps or Waze, as chosen on this phone. */
export function useNavApp(): NavApp {
  return useSyncExternalStore(subscribeNavApp, readNavApp, () => 'google');
}

/** The current time, updated every `ms` (for "GPS lost" and the Undo countdown). */
export function useTicker(ms: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

export interface Outbox {
  /** Everything still on the phone, oldest first (null until read once). */
  items: QueueItem[] | null;
  /** Taps the server refused (shown until the driver taps OK). */
  failed: FailedTap[];
  /** The phone's storage does not work (private mode, full, blocked). */
  storageError: boolean;
  /** Send now and read again (call after saving something new). */
  refresh: () => void;
}

const OUTBOX_EVERY_MS = 4000;

/**
 * Keeps sending the driver's outbox while this screen is open: every few seconds, as soon as the
 * internet is back, and when the driver comes back to the app. Used on the trip screen AND the
 * driver home screen, so an "End trip" made offline is sent even after leaving the trip.
 */
export function useOutbox(supabase: SupabaseClient<Database>): Outbox {
  const [items, setItems] = useState<QueueItem[] | null>(null);
  const [failed, setFailed] = useState<FailedTap[]>([]);
  const [storageError, setStorageError] = useState(false);
  const [round, setRound] = useState(0);
  const refresh = useCallback(() => setRound((n) => n + 1), []);

  useEffect(() => {
    let alive = true;
    const run = async () => {
      try {
        await flush(supabase).catch(() => undefined);
        const [queue, refused] = await Promise.all([readQueue(), readFailed()]);
        if (!alive) return;
        setItems(queue);
        setFailed(refused);
        setStorageError(false);
      } catch {
        if (alive) setStorageError(true);
      }
    };
    void run();
    const id = window.setInterval(() => void run(), OUTBOX_EVERY_MS);
    const onBack = () => {
      if (document.visibilityState === 'visible') void run();
    };
    window.addEventListener('online', onBack);
    document.addEventListener('visibilitychange', onBack);
    return () => {
      alive = false;
      window.clearInterval(id);
      window.removeEventListener('online', onBack);
      document.removeEventListener('visibilitychange', onBack);
    };
  }, [supabase, round]);

  return { items, failed, storageError, refresh };
}

/**
 * How long the app was off the screen (ms) the last time the driver came back, if that was more
 * than `minMs`. Web pages are paused by the phone while not on screen, so GPS stopped then.
 */
export function usePausedFor(active: boolean, minMs: number): { pausedMs: number | null; clear: () => void } {
  const [pausedMs, setPausedMs] = useState<number | null>(null);
  useEffect(() => {
    if (!active) return;
    let hiddenAt: number | null = document.visibilityState === 'hidden' ? Date.now() : null;
    const onChange = () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
      } else if (hiddenAt !== null) {
        const away = Date.now() - hiddenAt;
        hiddenAt = null;
        if (away >= minMs) setPausedMs(away);
      }
    };
    document.addEventListener('visibilitychange', onChange);
    return () => document.removeEventListener('visibilitychange', onChange);
  }, [active, minMs]);
  return { pausedMs, clear: useCallback(() => setPausedMs(null), []) };
}
