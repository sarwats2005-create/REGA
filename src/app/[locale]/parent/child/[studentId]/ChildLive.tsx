'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, CircleCheck, Clock, Expand, Locate, UserRoundX, X } from 'lucide-react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { z } from 'zod';
import { ParentMap } from '@/components/map/ParentMap';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Notice } from '@/components/ui/Notice';
import { Pill } from '@/components/ui/Pill';
import { useRouter } from '@/i18n/navigation';
import { distanceKm } from '@/lib/driver/geo';
import { useOnline } from '@/lib/driver/hooks';
import type { LatLng } from '@/lib/map/cities';
import {
  baghdadClock,
  busVisible,
  childStatus,
  liveFromRow,
  STATUS_TONE,
  type ChildStatus,
  type LiveState,
  type NextTrip,
} from '@/lib/parent/status';
import { getBrowserSupabase } from '@/lib/supabase/client';

/** The fallback: ask the server for the latest position this often. */
const POLL_MS = 10_000;
/** No new position for this long: grey bus and a notice. */
const STALE_MS = 60_000;

/**
 * What the database broadcasts on "trip:<id>" (tg_broadcast_bus_position): only "there is a new
 * position" and its time, never where the bus is. The phone then asks parent_child_live, which
 * checks every time that this parent may still see the bus (privacy audit T-07).
 */
const positionPing = z.object({ at: z.string() });

const sameSpot = (a: LatLng | null, b: LatLng | null) =>
  a === b || (a !== null && b !== null && a.lat === b.lat && a.lng === b.lng);

/** The clock, once the screen is on the phone (null while the server draws it). */
function useNow(ms: number): number | null {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, ms);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, [ms]);
  return now;
}

/**
 * One child, live. The bus position always comes from parent_child_live: right away when the trip's
 * private channel says "new position", and every 10 seconds as a fallback.
 */
export function ChildLive({
  studentId,
  initial,
  routeName,
  today,
  next,
  fallbackCenter,
}: {
  studentId: string;
  initial: LiveState;
  routeName: string | null;
  today: ChildStatus;
  next: NextTrip | null;
  fallbackCenter: LatLng;
}) {
  const t = useTranslations('parent');
  const router = useRouter();
  const supabase = useMemo(() => getBrowserSupabase(), []);
  const online = useOnline();
  const now = useNow(1000);
  const [live, setLive] = useState(initial);
  const [pollFailed, setPollFailed] = useState(false);
  const tripId = live.tripId;
  const showBus = busVisible(live);

  // Ask the server for the child's status and the bus (the server decides what this parent may see).
  const busy = useRef(false);
  const poll = useCallback(async () => {
    if (busy.current || document.visibilityState !== 'visible') return;
    busy.current = true;
    try {
      const { data, error } = await supabase.rpc('parent_child_live', { p_student_id: studentId });
      if (error) {
        setPollFailed(true);
        return;
      }
      setPollFailed(false);
      const fresh = liveFromRow(data?.[0]);
      if (fresh.tripId !== initial.tripId) router.refresh();
      setLive((current) => ({
        tripId: fresh.tripId,
        lastEvent: fresh.lastEvent,
        eta: fresh.eta,
        home: sameSpot(current.home, fresh.home) ? current.home : fresh.home,
        bus: !fresh.bus ? null : current.bus && current.bus.at >= fresh.bus.at ? current.bus : fresh.bus,
      }));
    } finally {
      busy.current = false;
    }
  }, [supabase, studentId, router, initial.tripId]);

  // Fallback: every 10 s, and when the parent comes back to the app or the internet is back.
  useEffect(() => {
    const id = window.setInterval(() => void poll(), POLL_MS);
    const onBack = () => void poll();
    document.addEventListener('visibilitychange', onBack);
    window.addEventListener('online', onBack);
    return () => {
      window.clearInterval(id);
      document.removeEventListener('visibilitychange', onBack);
      window.removeEventListener('online', onBack);
    };
  }, [poll]);

  // Live: the trip's private channel, only while the bus may be shown.
  useEffect(() => {
    if (!tripId || !showBus) return;
    let channel: RealtimeChannel | null = null;
    let stopped = false;
    supabase.realtime
      .setAuth()
      .then(() => {
        if (stopped) return;
        channel = supabase
          .channel(`trip:${tripId}`, { config: { private: true } })
          .on('broadcast', { event: 'position' }, (message) => {
            // A new position exists: fetch it through the permission check.
            if (positionPing.safeParse(message.payload).success) void poll();
          })
          .subscribe();
      })
      .catch(() => {
        // No live channel: the 10-second check keeps the bus moving.
      });
    return () => {
      stopped = true;
      if (channel) void supabase.removeChannel(channel);
    };
  }, [supabase, tripId, showBus, poll]);

  const bus = showBus ? live.bus : null;
  const age = bus && now !== null ? Math.max(0, Math.round((now - bus.at) / 1000)) : null;
  const stale = age !== null && age * 1000 > STALE_MS;

  // Full-screen map (Uber style) and the road line from the bus to the home.
  const [full, setFull] = useState(false);
  const [follow, setFollow] = useState(true);
  const [road, setRoad] = useState<{ line: [number, number][]; km: number } | null>(null);
  const roadFrom = useRef<LatLng | null>(null);
  const roadAt = useRef(0);
  const coming = Boolean(tripId && showBus && live.lastEvent === null && bus && live.home);
  useEffect(() => {
    if (!coming || !bus) return;
    const moved = roadFrom.current ? distanceKm(roadFrom.current, bus) : Infinity;
    // Ask again only once a minute AND after the bus moved ~300 m (keeps OpenRouteService use low).
    if (roadFrom.current && (Date.now() - roadAt.current < 60_000 || moved < 0.3)) return;
    roadFrom.current = bus;
    roadAt.current = Date.now();
    void fetch(`/api/parent/route?student=${studentId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { line: [number, number][] | null; distance?: number } | null) => {
        setRoad(data?.line ? { line: data.line, km: (data.distance ?? 0) / 1000 } : null);
      })
      .catch(() => undefined);
  }, [coming, bus, studentId]);
  const roadLine = coming ? (road?.line ?? null) : null;

  // Close the full map with the phone's Back gesture / Escape.
  useEffect(() => {
    if (!full) return;
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setFull(false);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [full]);

  let headline: string;
  let detail: string | null = null;
  if (tripId && showBus) {
    headline = live.lastEvent === 'picked_up' ? t('live.onBoard') : t('live.onTheWay');
    if (!bus) detail = t('live.waitingGps');
    else if (age !== null) {
      detail = age < 60 ? t('live.updatedSeconds', { seconds: age }) : t('live.updatedMinutes', { minutes: Math.floor(age / 60) });
    }
  } else if (tripId) {
    headline = t(`status.${childStatus('running', live.lastEvent)}`);
    detail = t('live.doneHidden');
  } else {
    headline = t('live.noTrip');
  }
  // Arrival time at the home: only while the bus is still coming to this child.
  const eta = tripId && showBus && live.lastEvent === null ? live.eta : null;
  const etaMinutes = eta && now !== null ? Math.round((eta.at - now) / 60_000) : null;

  // The child's day in three steps (GoTaxi pickup → drop-off line). Only this child, never other stops.
  const STEPS = ['on_the_way', 'picked_up', 'dropped_off'] as const;
  const reached = !tripId ? -1 : live.lastEvent === 'dropped_off' ? 2 : live.lastEvent === 'picked_up' ? 1 : 0;
  const done = live.lastEvent === 'dropped_off';
  const absent = live.lastEvent === 'absent';

  return (
    <>
      <div className="flex flex-col">
        <div className="relative">
          <ParentMap
            home={live.home}
            bus={bus}
            stale={stale}
            fallbackCenter={fallbackCenter}
            radar={Boolean(eta)}
            hero
            full={full}
            follow={full && follow}
            road={roadLine}
            onUserMove={() => setFollow(false)}
          />
          {!full ? (
            <button
              type="button"
              onClick={() => {
                setFull(true);
                setFollow(true);
              }}
              className="btn btn-secondary btn-sm absolute start-3 top-3 z-[1] shadow-[var(--shadow-card)]"
            >
              <Expand aria-hidden className="size-4" />
              <span>{t('live.fullMap')}</span>
            </button>
          ) : null}
        </div>

        {full ? (
          <div className="pointer-events-none fixed inset-0 z-[51] flex flex-col justify-between p-3 pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(1rem,env(safe-area-inset-bottom))]">
            <div className="pointer-events-auto flex items-center gap-2">
              <button
                type="button"
                onClick={() => setFull(false)}
                className="grid size-12 flex-none place-items-center rounded-full border border-line-2 bg-card shadow-[var(--shadow-card)]"
                aria-label={t('live.closeMap')}
              >
                <X aria-hidden className="size-5" />
              </button>
              <div className="flex h-12 min-w-0 flex-1 items-center gap-2.5 rounded-full bg-ink px-4 text-app shadow-[var(--shadow-card)]">
                <span aria-hidden className={`size-2 flex-none rounded-full ${stale ? 'bg-dove' : 'bg-accent'}`} />
                <span className="min-w-0 flex-1 truncate text-sm font-medium">{headline}</span>
                {eta && etaMinutes !== null && etaMinutes > 0 ? (
                  <span className="disp num flex-none text-lg">{etaMinutes} {t('live.minUnit')}</span>
                ) : null}
              </div>
            </div>
            <div className="pointer-events-auto flex flex-col items-end gap-3">
              {!follow && bus ? (
                <button type="button" onClick={() => setFollow(true)} className="btn btn-secondary btn-sm shadow-[var(--shadow-card)]">
                  <Locate aria-hidden className="size-4" />
                  <span>{t('live.followBus')}</span>
                </button>
              ) : null}
              <div className="surface w-full p-4 shadow-[var(--shadow-card)]">
                <p className="text-sm">{detail ?? headline}</p>
                {road && coming ? <p className="mt-1 text-xs text-muted">{t('live.byRoad', { km: road.km < 10 ? road.km.toFixed(1) : String(Math.round(road.km)) })}</p> : null}
                {eta && etaMinutes !== null ? (
                  <p className="mt-1 text-sm font-medium">
                    {etaMinutes <= 0
                      ? t('eta.arrivingNow')
                      : t.rich('eta.arrives', {
                          minutes: etaMinutes,
                          time: baghdadClock(new Date(eta.at)),
                          t: (chunks) => <bdi className="num">{chunks}</bdi>,
                        })}
                  </p>
                ) : null}
              </div>
            </div>
          </div>
        ) : null}

        <section className="sheet-card" aria-live="polite">
          <div className="flex items-center justify-between gap-2">
            {tripId && showBus ? (
              <span className="pill" data-tone={stale ? 'orange' : 'blue'}>
                <span aria-hidden className="size-1.5 rounded-full bg-current" />
                {detail ?? headline}
              </span>
            ) : (
              <span className="lab">{t('today')}</span>
            )}
            {routeName ? <span className="lab truncate">{routeName}</span> : null}
          </div>

          {eta && etaMinutes !== null && etaMinutes > 0 ? (
            <div className="flex items-end gap-3">
              <span className="disp text-[5.25rem]">
                <AnimatedNumber value={etaMinutes} />
              </span>
              <span className="flex flex-col gap-1 pb-2">
                <span className="disp text-2xl">{t('live.minUnit')}</span>
                <span className="text-sm text-muted">{t('live.untilHome')}</span>
              </span>
            </div>
          ) : done || absent ? (
            <div className="flex items-center gap-4">
              <span
                aria-hidden
                className={`grid size-16 flex-none place-items-center rounded-full ${done ? 'bg-[var(--ok)] text-white' : 'bg-soft text-muted'}`}
              >
                {done ? <CircleCheck className="size-9" strokeWidth={2.2} /> : <UserRoundX className="size-8" />}
              </span>
              <div className="min-w-0">
                <h2 className="disp text-[2.25rem]">{t(`status.${done ? 'dropped_off' : 'absent'}`)}</h2>
                <p className="mt-1 text-sm text-muted">{t('live.doneHidden')}</p>
              </div>
            </div>
          ) : (
            <h2 className="disp text-[2.25rem]">{headline}</h2>
          )}

          {eta && etaMinutes !== null ? (
            <p className="text-sm">
              {etaMinutes <= 0
                ? t('eta.arrivingNow')
                : t.rich('eta.arrives', {
                    minutes: etaMinutes,
                    time: baghdadClock(new Date(eta.at)),
                    t: (chunks) => <bdi className="num font-medium">{chunks}</bdi>,
                  })}
            </p>
          ) : null}
          {eta?.approximate ? <p className="text-xs text-muted">{t('eta.approximate')}</p> : null}

          {tripId && !absent ? (
            <ol className="surface flex px-2 pt-3 pb-2.5" aria-label={t('live.progress')}>
              {STEPS.map((step, index) => {
                const state = index < reached || (index === reached && done) ? 'done' : index === reached ? 'now' : 'later';
                return (
                  <li key={step} className="relative flex flex-1 flex-col items-center gap-1.5 text-center">
                    {index < STEPS.length - 1 ? (
                      <span
                        aria-hidden
                        className={`absolute top-3 start-[calc(50%+16px)] end-[calc(-50%+16px)] h-0.5 ${index < reached ? 'bg-ink' : 'bg-line-2'}`}
                      />
                    ) : null}
                    <span
                      aria-hidden
                      className={`grid size-6 place-items-center rounded-full ${
                        state === 'done'
                          ? 'bg-ink text-app'
                          : state === 'now'
                            ? 'bg-accent text-on-accent shadow-[0_0_0_5px_color-mix(in_srgb,var(--accent)_22%,transparent)]'
                            : 'border-[1.5px] border-line-2 bg-card'
                      }`}
                    >
                      {state === 'done' ? <Check className="size-3.5" strokeWidth={2.6} /> : state === 'now' ? <span className="size-1.5 rounded-full bg-current" /> : null}
                    </span>
                    <span className={`text-xs ${state === 'later' ? 'text-muted' : 'font-medium'}`}>{t(`status.${step}`)}</span>
                  </li>
                );
              })}
            </ol>
          ) : null}

          {!tripId ? (
            <>
              {next ? (
                <p className="flex items-center gap-2">
                  <Clock aria-hidden className="size-5 flex-none text-muted" />
                  <span>
                    {t.rich(next.today ? 'nextToday' : 'nextLater', {
                      time: next.time,
                      t: (chunks) => <bdi className="num font-medium">{chunks}</bdi>,
                    })}
                  </span>
                </p>
              ) : (
                <p>{t('noRoute')}</p>
              )}
              <p className="text-sm text-muted">{t('live.noTripBody')}</p>
              {today !== 'waiting' ? (
                <div className="flex items-center gap-2">
                  <span className="text-sm text-muted">{t('today')}</span>
                  <Pill tone={STATUS_TONE[today]}>{t(`status.${today}`)}</Pill>
                </div>
              ) : null}
            </>
          ) : null}
        </section>
      </div>

      {stale ? <Notice tone="warn">{t('live.stale')}</Notice> : null}
      {pollFailed && online ? <Notice tone="warn">{t('live.updateFailed')}</Notice> : null}
      {!live.home ? <Notice tone="info">{t('live.noHome')}</Notice> : null}
    </>
  );
}
