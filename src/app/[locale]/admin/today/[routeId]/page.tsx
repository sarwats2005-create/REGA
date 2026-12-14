import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Bus, CircleStop, Pencil, Phone, SignalZero } from 'lucide-react';
import { z } from 'zod';
import { AutoRefresh } from '@/components/shell/AutoRefresh';
import { RoleShell } from '@/components/shell/RoleShell';
import { buttonClass } from '@/components/ui/Button';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card, CardHeader } from '@/components/ui/Card';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import { LoadError } from '@/components/ui/LoadError';
import { Notice } from '@/components/ui/Notice';
import { Pill } from '@/components/ui/Pill';
import { localeFromParams } from '@/i18n/params';
import { EVENT_TONE, hasNoGps, ROUTE_STATE_TONE, isSchoolDay, routeState, stopsDone } from '@/lib/admin/today';
import { endTripAsAdmin } from '@/lib/actions/school';
import { requireRole } from '@/lib/auth/roles';
import { gradeText, isGrade } from '@/lib/grades';
import { baghdadClock } from '@/lib/parent/status';
import { createServerSupabase } from '@/lib/supabase/server';

type Params = Promise<{ locale: string; routeId: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'today' });
  return { title: t('title') };
}

/** One route today: driver, bus, progress and every child's status (picked up / absent / time it is expected). */
export default async function RouteTodayPage({ params }: { params: Params }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  const { profile } = await requireRole(locale, 'admin');
  const { routeId } = await params;
  if (!z.guid().safeParse(routeId).success) notFound();
  const t = await getTranslations();
  const back = { href: '/admin', label: t('common.back') };

  const supabase = await createServerSupabase();
  const [{ data: rows, error }, { data: stops, error: stopsError }, { data: school }, { data: reordered }] = await Promise.all([
    supabase.rpc('admin_today'),
    supabase.rpc('admin_route_today', { p_route_id: routeId }),
    supabase.from('schools').select('school_days').eq('id', profile.school_id ?? '').maybeSingle(),
    // Never silent (migration 0024): did the driver accept a different stop order on today's trip?
    supabase
      .from('trips')
      .select('stop_order_at, stop_order_saved_s')
      .eq('route_id', routeId)
      .eq('trip_date', new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad' }).format(new Date()))
      .not('stop_order', 'is', null)
      .maybeSingle(),
  ]);
  if (error || stopsError || !rows || !stops) {
    return (
      <RoleShell role="admin" title={t('today.title')} back={back}>
        <LoadError retryHref={`/admin/today/${routeId}`} />
      </RoleShell>
    );
  }
  const route = rows.find((r) => r.route_id === routeId);
  if (!route) notFound();

  const nowDate = new Date();
  const state = routeState(route, baghdadClock(nowDate), isSchoolDay(school?.school_days, nowDate));
  const noGps = hasNoGps(route, nowDate.getTime());
  const time = (iso: string) => baghdadClock(new Date(iso));

  let when = t('today.startsAt', { time: route.start_time.slice(0, 5) });
  if (route.trip_status === 'running' && route.started_at) when = t('today.startedAt', { time: time(route.started_at) });
  if (route.trip_status === 'finished' && route.ended_at) when = t('today.endedAt', { time: time(route.ended_at) });

  return (
    <RoleShell role="admin" title={route.route_name} back={back}>
      <AutoRefresh seconds={15} />

      <Card>
        <CardHeader
          icon={<Bus className="size-5" />}
          tone={ROUTE_STATE_TONE[state]}
          title={route.route_name}
          hint={`${t(`routes.types.${route.route_type}`)} · ${when}`}
          action={<Pill tone={ROUTE_STATE_TONE[state]}>{t(`today.state.${state}`)}</Pill>}
        />
        <dl className="mt-4 grid grid-cols-2 gap-3">
          <div className="inset">
            <dt className="text-sm text-muted">{t('today.bus')}</dt>
            <dd className="truncate font-semibold">{route.bus_plate ?? t('routes.noBus')}</dd>
          </div>
          <div className="inset">
            <dt className="text-sm text-muted">{t('today.progressLabel')}</dt>
            <dd className="font-semibold">{t('today.progress', { done: stopsDone(route), total: route.stops_total })}</dd>
          </div>
          <div className="inset col-span-2 flex flex-wrap items-center justify-between gap-3">
            <div className="min-w-0">
              <dt className="text-sm text-muted">{t('today.driver')}</dt>
              <dd className="truncate font-semibold">{route.driver_name || t('routes.noDriver')}</dd>
            </div>
            {route.driver_phone ? (
              <a href={`tel:${route.driver_phone}`} className={buttonClass('secondary', 'md', false, 'flex-none')}>
                <Phone aria-hidden className="size-5" />
                <span>{t('today.callDriver')}</span>
              </a>
            ) : null}
          </div>
        </dl>
      </Card>

      {noGps ? (
        <Notice tone="error">
          <span className="flex items-center gap-2">
            <SignalZero aria-hidden className="size-4 flex-none" />
            {t('today.noGpsBody')}
          </span>
        </Notice>
      ) : null}
      {state === 'late' ? <Notice tone="warn">{t('today.lateBody')}</Notice> : null}
      {reordered?.stop_order_at ? (
        <Notice tone="info">
          {t('today.orderChanged', {
            time: time(reordered.stop_order_at),
            min: Math.max(1, Math.round((reordered.stop_order_saved_s ?? 0) / 60)),
          })}
        </Notice>
      ) : null}

      <Card>
        <h2 className="text-lg font-semibold">{t('today.children')}</h2>
        {stops.length === 0 ? (
          <p className="mt-2 text-muted">{t('today.noStops')}</p>
        ) : (
          <ol className="mt-3 flex flex-col divide-y divide-line">
            {stops.map((s) => {
              let status = <Pill tone="gray">{t('parent.status.waiting')}</Pill>;
              if (s.last_event) {
                status = <Pill tone={EVENT_TONE[s.last_event]}>{t(`driver.events.${s.last_event}`)}</Pill>;
              } else if (s.eta_at) {
                status = <Pill tone="orange">{t('today.expected', { time: time(s.eta_at) })}</Pill>;
              }
              const details = [isGrade(s.grade ?? '') ? gradeText(t, s.grade) : null, s.last_event_at ? time(s.last_event_at) : null, s.has_home ? null : t('today.noHome')]
                .filter(Boolean)
                .join(' · ');
              return (
                <li key={s.student_id} className="flex min-h-14 items-center gap-3 py-2">
                  <span aria-hidden className="stop-number size-8 flex-none text-sm">
                    {s.stop_order}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{s.full_name}</p>
                    {details ? <p className="truncate text-sm text-muted">{details}</p> : null}
                  </div>
                  {status}
                </li>
              );
            })}
          </ol>
        )}
      </Card>

      {route.trip_status === 'running' && route.trip_id ? (
        <ConfirmButton
          label={t('today.endTrip')}
          icon={<CircleStop aria-hidden className="size-5" />}
          title={t('today.endTripTitle')}
          body={t('today.endTripBody')}
          confirmLabel={t('today.endTripConfirm')}
          action={endTripAsAdmin.bind(null, route.trip_id)}
          block
        />
      ) : null}

      <ButtonLink href={`/admin/routes/${route.route_id}`} variant="secondary" block icon={<Pencil aria-hidden className="size-5" />}>
        {t('today.editRoute')}
      </ButtonLink>
    </RoleShell>
  );
}
