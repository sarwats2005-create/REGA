'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Bus, Clock, MapPinned, Play, Route } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card, CardHeader, IconTile } from '@/components/ui/Card';
import { Notice } from '@/components/ui/Notice';
import { Pill } from '@/components/ui/Pill';
import { useRouter } from '@/i18n/navigation';
import { NAV_APPS, saveNavApp } from '@/lib/driver/geo';
import { useNavApp } from '@/lib/driver/hooks';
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

  async function start(route: DriverRoute) {
    setBusy(route.routeId);
    setProblem(null);
    try {
      const { data, error } = await getBrowserSupabase().rpc('driver_start_trip', { p_route_id: route.routeId });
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
    <ul className="flex flex-col gap-4">
      {routes.map((route) => (
        <li key={route.routeId}>
          <Card>
            <div className="flex items-start gap-3">
              <IconTile tone={route.type === 'morning' ? 'gold' : 'blue'} size="lg">
                <Route className="size-6" />
              </IconTile>
              <div className="min-w-0 flex-1">
                <h2 className="text-lg leading-snug font-bold">{route.name}</h2>
                <div className="mt-2 flex flex-wrap gap-2">
                  <Pill tone={route.type === 'morning' ? 'gold' : 'blue'}>{tr(`types.${route.type}`)}</Pill>
                  <Pill icon={<Clock aria-hidden className="size-4" />}>
                    <bdi className="num">{route.startTime}</bdi>
                  </Pill>
                  <Pill icon={<MapPinned aria-hidden className="size-4" />}>{t('stopsCount', { count: route.stopCount })}</Pill>
                  {route.busPlate ? (
                    <Pill icon={<Bus aria-hidden className="size-4" />}>
                      <bdi className="num">{route.busPlate}</bdi>
                    </Pill>
                  ) : null}
                </div>
              </div>
            </div>
            <div className="mt-4 flex flex-col gap-2">
              {route.tripStatus === 'finished' ? (
                <Notice tone="success">{t('finished')}</Notice>
              ) : route.tripStatus === 'running' && route.tripId ? (
                <ButtonLink href={`/driver/trip/${route.tripId}`} size="driver" block icon={<Play aria-hidden className="size-6 rtl:-scale-x-100" />}>
                  {t('continueTrip')}
                </ButtonLink>
              ) : route.stopCount === 0 ? (
                <Notice tone="warn">{t('noStops')}</Notice>
              ) : (
                <Button
                  size="driver"
                  block
                  loading={busy === route.routeId}
                  onClick={() => void start(route)}
                  icon={<Play aria-hidden className="size-6 rtl:-scale-x-100" />}
                >
                  {busy === route.routeId ? t('starting') : t('startTrip')}
                </Button>
              )}
              {problem?.routeId === route.routeId ? <Notice tone="error">{problem.text}</Notice> : null}
            </div>
          </Card>
        </li>
      ))}
    </ul>
  );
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
