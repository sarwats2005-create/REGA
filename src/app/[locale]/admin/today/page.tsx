import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Bus, CircleCheck, Route, SignalZero, UserRoundX } from 'lucide-react';
import { AdminLiveMap, type AdminBus } from '@/components/map/AdminLiveMap';
import { AutoRefresh } from '@/components/shell/AutoRefresh';
import { RoleShell } from '@/components/shell/RoleShell';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card } from '@/components/ui/Card';
import { ListRow } from '@/components/ui/ListRow';
import { LoadError } from '@/components/ui/LoadError';
import { Pill } from '@/components/ui/Pill';
import { EmptyState } from '@/components/ui/States';
import { localeFromParams } from '@/i18n/params';
import { schoolMapCenter } from '@/lib/admin/map-center';
import { hasNoGps, isSchoolDay, ROUTE_STATE_TONE, routeState, stopsDone } from '@/lib/admin/today';
import { requireRole } from '@/lib/auth/roles';
import { baghdadClock } from '@/lib/parent/status';
import { createServerSupabase } from '@/lib/supabase/server';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'today' });
  return { title: t('title') };
}

/** School admin "Today": buses on the road now (map), and every route's trip and progress. Reloads every 15 s. */
export default async function TodayPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  const { profile } = await requireRole(locale, 'admin');
  const t = await getTranslations();
  const back = { href: '/admin', label: t('common.back') };

  const supabase = await createServerSupabase();
  const [{ data: rows, error }, center, { data: school }] = await Promise.all([
    supabase.rpc('admin_today'),
    schoolMapCenter(supabase, profile.school_id ?? ''),
    supabase.from('schools').select('school_days').eq('id', profile.school_id ?? '').maybeSingle(),
  ]);

  if (error || !rows) {
    return (
      <RoleShell role="admin" title={t('today.title')} back={back}>
        <LoadError retryHref="/admin/today" />
      </RoleShell>
    );
  }

  if (rows.length === 0) {
    return (
      <RoleShell role="admin" title={t('today.title')} back={back}>
        <Card>
          <EmptyState
            icon={<Route className="size-7" />}
            tone="gold"
            title={t('today.noRoutesTitle')}
            body={t('today.noRoutesBody')}
            action={
              <ButtonLink href="/admin/routes/new" block>
                {t('today.buildRoute')}
              </ButtonLink>
            }
          />
        </Card>
      </RoleShell>
    );
  }

  const nowDate = new Date();
  const now = nowDate.getTime();
  const clock = baghdadClock(nowDate);
  const schoolDay = isSchoolDay(school?.school_days, nowDate);
  const running = rows.filter((r) => r.trip_status === 'running');
  const buses: AdminBus[] = running.flatMap((r) =>
    r.bus_lat !== null && r.bus_lng !== null
      ? [{ id: r.route_id, lat: r.bus_lat, lng: r.bus_lng, label: r.route_name, stale: hasNoGps(r, now) }]
      : [],
  );
  const totals = rows.reduce(
    (sum, r) => ({ picked: sum.picked + r.picked_up + r.dropped_off, absent: sum.absent + r.absent }),
    { picked: 0, absent: 0 },
  );

  return (
    <RoleShell role="admin" title={t('today.title')} back={back}>
      <AutoRefresh seconds={15} />

      <section className="bg-hero flex flex-col gap-3 p-5" aria-label={t('today.summary')}>
        <div className="flex items-center gap-4">
          <span aria-hidden className="icon-tile xl" data-tone="glass">
            <Bus className="size-7" />
          </span>
          <div className="min-w-0">
            <h2 className="text-xl leading-tight font-bold">
              {running.length > 0 ? t('today.onRoad', { count: running.length }) : t('today.noneOnRoad')}
            </h2>
            <p className="mt-1 font-medium text-white">{t('today.autoUpdate')}</p>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <span className="pill" data-tone="glass">
            <CircleCheck aria-hidden className="size-4" />
            {t('today.pickedCount', { count: totals.picked })}
          </span>
          <span className="pill" data-tone="glass">
            <UserRoundX aria-hidden className="size-4" />
            {t('today.absentCount', { count: totals.absent })}
          </span>
        </div>
      </section>

      {buses.length > 0 ? <AdminLiveMap buses={buses} fallbackCenter={center} /> : null}

      <section className="flex flex-col gap-3" aria-labelledby="today-routes">
        <h2 id="today-routes" className="text-lg font-semibold">
          {t('today.routes')}
        </h2>
        {rows.map((r) => {
          const state = routeState(r, clock, schoolDay);
          const noGps = hasNoGps(r, now);
          const details = [r.bus_plate ?? t('routes.noBus'), r.driver_name || t('routes.noDriver')].join(' · ');
          return (
            <ListRow
              key={r.route_id}
              href={`/admin/today/${r.route_id}`}
              icon={<Bus className="size-5" />}
              tone={ROUTE_STATE_TONE[state]}
              title={r.route_name}
              subtitle={
                <>
                  <span className="block truncate">{details}</span>
                  <span className="block truncate">
                    {state === 'dayOff'
                      ? t('today.dayOffHint')
                      : state === 'later' || state === 'late'
                      ? t('today.startsAt', { time: r.start_time.slice(0, 5) })
                      : t('today.progress', { done: stopsDone(r), total: r.stops_total })}
                  </span>
                  {/* Under the text, not at the row's end: at 360 px a pill there squeezes the words. */}
                  <span className="mt-1.5 flex flex-wrap gap-1.5">
                    {noGps ? (
                      <Pill tone="red" icon={<SignalZero aria-hidden className="size-4" />}>
                        {t('today.noGps')}
                      </Pill>
                    ) : (
                      <Pill tone={ROUTE_STATE_TONE[state]}>{t(`today.state.${state}`)}</Pill>
                    )}
                  </span>
                </>
              }
            />
          );
        })}
      </section>
    </RoleShell>
  );
}
