'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Clock } from 'lucide-react';
import type { RealtimeChannel } from '@supabase/supabase-js';
import { z } from 'zod';
import { ParentMap } from '@/components/map/ParentMap';
import { Notice } from '@/components/ui/Notice';
import { Pill } from '@/components/ui/Pill';
import { useRouter } from '@/i18n/navigation';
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

  return (
    <>
      <section className="bg-hero flex flex-col gap-2 p-5" aria-live="polite">
        {routeName ? <p className="font-semibold text-white/85">{routeName}</p> : null}
        <h2 className="text-2xl leading-tight font-bold">{headline}</h2>
        {eta && etaMinutes !== null ? (
          <p className="text-lg font-bold text-white">
            {etaMinutes <= 0
              ? t('eta.arrivingNow')
              : t.rich('eta.arrives', {
                  minutes: etaMinutes,
                  time: baghdadClock(new Date(eta.at)),
                  t: (chunks) => <bdi className="num">{chunks}</bdi>,
                })}
          </p>
        ) : null}
        {eta?.approximate ? <p className="text-sm text-white/85">{t('eta.approximate')}</p> : null}
        {tripId ? (
          detail ? <p className="font-medium text-white">{detail}</p> : null
        ) : (
          <>
            {next ? (
              <p className="flex items-center gap-2 font-medium text-white">
                <Clock aria-hidden className="size-5 flex-none" />
                <span>
                  {t.rich(next.today ? 'nextToday' : 'nextLater', {
                    time: next.time,
                    t: (chunks) => <bdi className="num font-bold">{chunks}</bdi>,
                  })}
                </span>
              </p>
            ) : (
              <p className="font-medium text-white">{t('noRoute')}</p>
            )}
            <p className="text-white/90">{t('live.noTripBody')}</p>
            {today !== 'waiting' ? (
              <div className="mt-1 flex items-center gap-2">
                <span className="font-semibold text-white/85">{t('today')}</span>
                <Pill tone={STATUS_TONE[today]}>{t(`status.${today}`)}</Pill>
              </div>
            ) : null}
          </>
        )}
      </section>

      {stale ? <Notice tone="warn">{t('live.stale')}</Notice> : null}
      {pollFailed && online ? <Notice tone="warn">{t('live.updateFailed')}</Notice> : null}
      {!live.home ? <Notice tone="info">{t('live.noHome')}</Notice> : null}

      <ParentMap home={live.home} bus={bus} stale={stale} fallbackCenter={fallbackCenter} />
    </>
  );
}
