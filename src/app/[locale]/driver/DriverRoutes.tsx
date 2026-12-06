'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { MapPinned, Play, Route } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card, CardHeader, IconTile } from '@/components/ui/Card';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Notice } from '@/components/ui/Notice';
import { ProgressRing } from '@/components/ui/ProgressRing';
import { useRouter } from '@/i18n/navigation';
import { NAV_APPS, saveNavApp } from '@/lib/driver/geo';
import { useNavApp, useOutbox } from '@/lib/driver/hooks';
import { clearFailed, pendingFor } from '@/lib/driver/queue';
import { baghdadClock } from '@/lib/parent/status';
import { getBrowserSupabase } from '@/lib/supabase/client';
import type { RouteType, TripStatus } from '@/types/database';

export interface DriverRoute {
  routeId: string;
  name: string;
  type: RouteType;
  startTime: string;
  busPlate: string | null;
  stopCount: number;
  tripId: string | null;
  tripStatus: TripStatus | null;
}

/** Today's routes, each with one big button: Start trip / Continue trip. */
export function DriverRoutes({ routes }: { routes: DriverRoute[] }) {
  const t = useTranslations('driver');
  const tr = useTranslations('routes');
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ routeId: string; text: string } | null>(null);
  // The outbox is also sent from here, so an "End trip" made without internet still arrives
  // after the driver left the trip screen.
  const supabase = useMemo(() => getBrowserSupabase(), []);
  const outbox = useOutbox(supabase);
  const waiting = outbox.items?.length ?? 0;
  const hadWaiting = useRef(false);

  // Everything sent: read the trips again so "Continue trip" becomes "finished".
  useEffect(() => {
    if (waiting > 0) hadWaiting.current = true;
    else if (hadWaiting.current && outbox.items !== null) {
      hadWaiting.current = false;
      router.refresh();
    }
  }, [waiting, outbox.items, router]);

  // The trip that gets the big orange card: running, else the next one not finished.
  const heroId =
    (routes.find((r) => r.tripStatus === 'running') ?? routes.find((r) => r.tripStatus !== 'finished' && r.stopCount > 0))?.routeId ?? null;
  // Baghdad time on the phone (null while the server draws the page), for the "starts in" ring.
  const [clock, setClock] = useState<string | null>(null);
  useEffect(() => {
    const tick = () => setClock(baghdadClock());
    const first = window.setTimeout(tick, 0);
    const id = window.setInterval(tick, 20_000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
    };
  }, []);

  async function okFailed() {
    await clearFailed().catch(() => undefined);
    outbox.refresh();
  }

  async function start(route: DriverRoute) {
    setBusy(route.routeId);
    setProblem(null);
    try {
      const { data, error } = await supabase.rpc('driver_start_trip', { p_route_id: route.routeId });
      if (error || !data) {
        setProblem({
          routeId: route.routeId,
          text: error?.message.includes('trip_already_finished') ? t('alreadyFinished') : t('startFailed'),
        });
        return;
      }
      navigator.vibrate?.(40);
      router.push(`/driver/trip/${data}`);
    } catch {
      setProblem({ routeId: route.routeId, text: t('startFailed') });
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      {outbox.storageError ? <Notice tone="error">{t('saveFailed')}</Notice> : null}
      {outbox.failed.length > 0 ? (
        <Notice tone="error">
          <p className="font-semibold">{t('failedTitle', { count: outbox.failed.length })}</p>
          <p>{t('failedSeeTrip')}</p>
          <Button variant="secondary" size="md" className="mt-3" onClick={() => void okFailed()}>
            {t('failedOk')}
          </Button>
        </Notice>
      ) : null}
      {waiting > 0 ? <Notice tone="warn">{t('waitingToSend', { count: waiting })}</Notice> : null}
      <ul className="stagger flex flex-col gap-3">
        {routes.map((route) => {
          const hero = route.routeId === heroId;
          const action =
            route.tripStatus === 'finished' ? (
              <Notice tone="success">{t('finished')}</Notice>
            ) : route.tripId && outbox.items && pendingFor(outbox.items, route.tripId).ended ? (
              <Notice tone="warn">{t('endedPending')}</Notice>
            ) : route.tripStatus === 'running' && route.tripId ? (
              <ButtonLink
                href={`/driver/trip/${route.tripId}`}
                size="driver"
                block
                className={hero ? 'btn-light' : ''}
                icon={<Play aria-hidden className="size-5 rtl:-scale-x-100" />}
              >
                {t('continueTrip')}
              </ButtonLink>
            ) : route.stopCount === 0 ? (
              <Notice tone="warn">{t('noStops')}</Notice>
            ) : (
              <Button
                size="driver"
                block
                variant={hero ? 'primary' : 'secondary'}
                className={hero ? 'btn-light' : ''}
                loading={busy === route.routeId}
                onClick={() => void start(route)}
                icon={<Play aria-hidden className="size-5 rtl:-scale-x-100" />}
              >
                {busy === route.routeId ? t('starting') : t('startTrip')}
              </Button>
            );
          const facts = (
            <>
              {tr(`types.${route.type}`)} · <bdi className="num">{route.startTime}</bdi> · {t('stopsCount', { count: route.stopCount })}
              {route.busPlate ? (
                <>
                  {' · '}
                  <bdi className="num">{route.busPlate}</bdi>
                </>
              ) : null}
            </>
          );

          if (hero) {
            const mins = minutesUntil(route.startTime, clock);
            return (
              <li key={route.routeId}>
                <section className="bg-hero flex flex-col gap-4 p-4" aria-label={route.name}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="lab text-on-accent">{route.tripStatus === 'running' ? t('continueTrip') : t('nextTrip')}</p>
                      <h2 className="disp mt-2 text-[2.25rem] break-words">{route.name}</h2>
                      <p className="mt-2 text-sm">{facts}</p>
                    </div>
                    {route.tripStatus !== 'running' && mins !== null ? (
                      <ProgressRing value={1 - Math.min(mins, 60) / 60} size={92} stroke={7} tone="onAccent">
                        {mins > 0 ? (
                          <>
                            <span className="text-[0.625rem] font-medium tracking-widest uppercase">{t('startsIn')}</span>
                            <span className="disp mt-1 text-[1.75rem]">
                              <AnimatedNumber value={mins} />
                            </span>
                            <span className="text-[0.625rem] font-medium tracking-widest uppercase">{t('minUnit')}</span>
                          </>
                        ) : (
                          <span className="disp text-xl">{t('startsNow')}</span>
                        )}
                      </ProgressRing>
                    ) : null}
                  </div>
                  {action}
                  {problem?.routeId === route.routeId ? <Notice tone="error">{problem.text}</Notice> : null}
                </section>
              </li>
            );
          }

          return (
            <li key={route.routeId}>
              <Card>
                <div className="flex items-center gap-3">
                  <IconTile tone={route.tripStatus === 'finished' ? 'green' : 'gray'}>
                    <Route className="size-5" />
                  </IconTile>
                  <div className="min-w-0 flex-1">
                    <h2 className="truncate font-semibold">{route.name}</h2>
                    <p className="truncate text-sm text-muted">{facts}</p>
                  </div>
                </div>
                <div className="mt-3 flex flex-col gap-2">
                  {action}
                  {problem?.routeId === route.routeId ? <Notice tone="error">{problem.text}</Notice> : null}
                </div>
              </Card>
            </li>
          );
        })}
      </ul>
    </>
  );
}

/** Minutes from now (Baghdad clock "HH:MM") to a start time "HH:MM"; null before the phone knows the time. */
function minutesUntil(start: string, clock: string | null): number | null {
  if (!clock) return null;
  const [sh = 0, sm = 0] = start.split(':').map(Number);
  const [ch = 0, cm = 0] = clock.split(':').map(Number);
  return Math.max(0, sh * 60 + sm - (ch * 60 + cm));
}

/** Which app the Navigate button opens. Saved on this phone. */
export function NavAppChoice() {
  const t = useTranslations('driver');
  const app = useNavApp();
  return (
    <Card>
      <CardHeader icon={<MapPinned className="size-5" />} tone="blue" title={t('navApp')} hint={t('navAppHint')} />
      <div className="mt-4 grid grid-cols-2 gap-2" role="group" aria-label={t('navApp')}>
        {NAV_APPS.map((value) => (
          <button key={value} type="button" className="chip justify-center" aria-pressed={app === value} onClick={() => saveNavApp(value)}>
            {t(`navApps.${value}`)}
          </button>
        ))}
      </div>
    </Card>
  );
}
