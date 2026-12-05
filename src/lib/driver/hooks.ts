'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { readNavApp, subscribeNavApp, type NavApp } from './geo';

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

/** Live GPS while `active`: high accuracy, as often as the phone gives it. */
export function useGps(active: boolean): { fix: Fix | null; problem: GpsProblem | null } {
  const supported = useSyncExternalStore(noop, () => 'geolocation' in navigator, () => true);
  const [fix, setFix] = useState<Fix | null>(null);
  const [problem, setProblem] = useState<Exclude<GpsProblem, 'unsupported'> | null>(null);

  useEffect(() => {
    if (!active || !supported) return;
    const id = navigator.geolocation.watchPosition(
      (position) => {
        const c = position.coords;
        setFix({
          lat: c.latitude,
          lng: c.longitude,
          accuracy: Number.isFinite(c.accuracy) ? c.accuracy : null,
          speed: c.speed !== null && Number.isFinite(c.speed) ? c.speed : null,
          heading: c.heading !== null && Number.isFinite(c.heading) ? c.heading : null,
          at: position.timestamp,
        });
        setProblem(null);
      },
      (error) => setProblem(error.code === error.PERMISSION_DENIED ? 'denied' : 'unavailable'),
      { enableHighAccuracy: true, maximumAge: 3000, timeout: 30_000 },
    );
    return () => navigator.geolocation.clearWatch(id);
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
