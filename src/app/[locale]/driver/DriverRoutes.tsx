'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { MapPinned, Play, Route } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card, IconTile } from '@/components/ui/Card';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';
import { Notice } from '@/components/ui/Notice';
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
const routeKey = (r: DriverRoute) => r.routeId + r.type;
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
  const heroRoute =
    (routes.find((r) => r.tripStatus === 'running') ?? routes.find((r) => r.tripStatus !== 'finished' && r.stopCount > 0));
  const heroId = heroRoute && routeKey(heroRoute);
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
    setBusy(routeKey(route));
    setProblem(null);
    try {
      const { data, error } = await supabase.rpc('driver_start_trip', { p_route_id: route.routeId, p_leg: route.type });
      if (error || !data) {
        setProblem({
          routeId: routeKey(route),
          text: error?.message.includes('trip_already_finished') ? t('alreadyFinished') : t('startFailed'),
        });
        return;
      }
      navigator.vibrate?.(40);
      router.push(`/driver/trip/${data}`);
    } catch {
      setProblem({ routeId: routeKey(route), text: t('startFailed') });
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
        {routes.map((route, index) => {
          const hero = routeKey(route) === heroId;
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
                loading={busy === routeKey(route)}
                onClick={() => void start(route)}
                icon={<Play aria-hidden className="size-5 rtl:-scale-x-100" />}
              >
                {busy === routeKey(route) ? t('starting') : t('startTrip')}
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
            const mins = route.tripStatus === 'running' ? null : minutesUntil(route.startTime, clock);
            return (
              <li key={routeKey(route)}>
                <section className="driver-departure bg-hero flex flex-col gap-4 p-5" aria-label={route.name}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="pill" data-tone="frost">
                      {tr(`types.${route.type}`)}
                      {route.busPlate ? (
                        <>
                          {' · '}
                          <bdi className="num">{route.busPlate}</bdi>
                        </>
                      ) : null}
                    </span>
                    {route.tripStatus === 'running' ? (
                      <span className="pill" data-tone="lime">
                        <span aria-hidden className="size-1.5 rounded-full bg-current" />
                        {t('continueTrip')}
                      </span>
                    ) : null}
                  </div>
                  <h2 className="disp text-[2.5rem] break-words rtl:text-[2rem] rtl:leading-[1.35]">{route.name}</h2>
                  <div className="flex flex-wrap gap-x-7 gap-y-2">
                    <div>
                      <p className="disp num text-[2.6rem]">{route.startTime}</p>
                      <p className="text-sm opacity-85">{t('startAt')}</p>
                    </div>
                    <div>
                      <p className="disp num text-[2.6rem]">{route.stopCount}</p>
                      <p className="text-sm opacity-85">{t('stopsLabel')}</p>
                    </div>
                    {mins !== null && mins > 0 && mins <= 120 ? (
                      <div>
                        <p className="disp num text-[2.6rem]">
                          <AnimatedNumber value={mins} />
                        </p>
                        <p className="text-sm opacity-85">
                          {t('startsIn')} · {t('minUnit')}
                        </p>
                      </div>
                    ) : null}
                  </div>
                  {action}
                  {problem?.routeId === routeKey(route) ? <Notice tone="error">{problem.text}</Notice> : null}
                </section>
              </li>
            );
          }

          const firstOther = routes.findIndex((r) => routeKey(r) !== heroId) === index;
          return (
            <li key={routeKey(route)} className="flex flex-col gap-2">
              {firstOther && heroId ? <h2 className="lab mt-2">{t('laterToday')}</h2> : null}
              <Card>
                <div className="flex items-center gap-3">
                  <IconTile tone={route.tripStatus === 'finished' ? 'green' : 'gray'}>
                    <Route className="size-5" />
                  </IconTile>
                  <div className="min-w-0 flex-1">
                    {/* Under the "Other trips today" heading: h3; with no hero (all trips done) there is none: h2. */}
                    {heroId ? (
                      <h3 className="break-words font-semibold">{route.name}</h3>
                    ) : (
                      <h2 className="break-words font-semibold">{route.name}</h2>
                    )}
                    <p className="mt-1 text-sm leading-relaxed text-muted">{facts}</p>
                  </div>
                </div>
                <div className="mt-3 flex flex-col gap-2">
                  {action}
                  {problem?.routeId === routeKey(route) ? <Notice tone="error">{problem.text}</Notice> : null}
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

/** Which app the small "open in …" backup link opens. Saved on this phone. */
export function NavAppChoice() {
  const t = useTranslations('driver');
  const app = useNavApp();
  return (
    <section className="surface flex flex-col gap-3 p-4" aria-labelledby="nav-app-title">
      <p id="nav-app-title" className="flex items-center gap-2 text-sm">
        <MapPinned aria-hidden className="size-5 flex-none text-brand" />
        <span>{t('backupApp')}</span>
      </p>
      <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby="nav-app-title">
        {NAV_APPS.map((value) => (
          <button key={value} type="button" className="chip justify-center" aria-pressed={app === value} onClick={() => saveNavApp(value)}>
            {t(`navApps.${value}`)}
          </button>
        ))}
      </div>
    </section>
  );
}
