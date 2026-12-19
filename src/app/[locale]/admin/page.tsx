import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Bus, ChevronRight, CircleCheck, GraduationCap, MapPinned, SignalZero, SteeringWheel } from 'lucide-react';
import { CountTile } from '@/components/admin/CountTile';
import { SchoolPlaceMissing } from '@/components/admin/SchoolPlaceMissing';
import { KpiCard } from '@/components/admin/KpiCard';
import { Calendar, Clock01, Route, TriangleAlert, UserCheck01, UserRemove01, Users } from '@/components/icons/animated';
import { AdminLiveMap, type AdminBus } from '@/components/map/AdminLiveMap';
import { AutoRefresh } from '@/components/shell/AutoRefresh';
import { LanguageSwitcher } from '@/components/shell/LanguageSwitcher';
import { RoleShell } from '@/components/shell/RoleShell';
import { TempPasswordNotice } from '@/components/shell/TempPasswordNotice';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card, CardHeader } from '@/components/ui/Card';
import { LoadError } from '@/components/ui/LoadError';
import { EmptyState } from '@/components/ui/States';
import { Link } from '@/i18n/navigation';
import { localeFromParams } from '@/i18n/params';
import { schoolMapCenter } from '@/lib/admin/map-center';
import { hasNoGps, isSchoolDay, legsToday, routeDayState, stopsDone, type LegsToday, type RouteState } from '@/lib/admin/today';
import { getSession } from '@/lib/auth/profile';
import { requireRole } from '@/lib/auth/roles';
import { baghdadClock } from '@/lib/parent/status';
import { createServerSupabase } from '@/lib/supabase/server';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'today' });
  return { title: t('title') };
}

/** Pill colour per route state: on the road = lime, done = green, late = amber, the rest soft. */
const STATE_PILL: Record<RouteState, string | undefined> = {
  running: 'lime',
  finished: 'green',
  late: 'orange',
  later: undefined,
  dayOff: undefined,
};

/**
 * School admin "Today" (home): four small number cards, the live map of every bus on the road (full screen
 * button), today's routes, what needs attention, and one tap to every section. Setup steps until all is ready.
 * Reloads every 15 s.
 */
export default async function AdminHome({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  const { profile, school } = await requireRole(locale, 'admin');
  const { tempPassword } = await getSession();
  const t = await getTranslations();

  const supabase = await createServerSupabase();
  const schoolId = profile.school_id ?? '';
  const [{ data: o, error }, { data: rows, error: todayError }, { data: schoolDays }, center, { data: placeRows }, { data: dayRows }, { data: routeTimes }] = await Promise.all([
    supabase.from('school_overview').select('*').eq('id', schoolId).maybeSingle(),
    supabase.rpc('admin_today'),
    supabase.from('schools').select('school_days, service_radius_m').eq('id', schoolId).maybeSingle(),
    schoolMapCenter(supabase, schoolId),
    supabase.rpc('school_place'),
    // Two trips a day: "Completed for today" = every trip with children is finished (migration 0028/0029).
    supabase.rpc('route_day_status'),
    supabase.from('routes').select('id, afternoon_start'),
  ]);
  const dayByRoute = new Map((dayRows ?? []).map((d) => [d.route_id, d]));
  const afternoonStart = new Map((routeTimes ?? []).map((r) => [r.id, r.afternoon_start]));
  const schoolPlace = placeRows?.[0] ?? null;

  const nowDate = new Date();
  const now = nowDate.getTime();
  const clock = baghdadClock(nowDate);
  const schoolDay = isSchoolDay(schoolDays?.school_days, nowDate);
  const today = (rows ?? []).map((r) => {
    const legs = legsToday(dayByRoute.get(r.route_id), r.start_time, afternoonStart.get(r.route_id) ?? r.start_time);
    return { ...r, legs, state: routeDayState(legs, clock, schoolDay), noGps: hasNoGps(r, now) };
  });
  const completedCount = today.filter((r) => r.legs.completed).length;
  const running = today.filter((r) => r.state === 'running');
  const buses: AdminBus[] = running.flatMap((r) =>
    r.bus_lat !== null && r.bus_lng !== null
      ? [{ id: r.route_id, lat: r.bus_lat, lng: r.bus_lng, label: r.route_name, stale: r.noGps }]
      : [],
  );
  const picked = today.reduce((sum, r) => sum + r.picked_up + r.dropped_off, 0);
  const absent = today.reduce((sum, r) => sum + r.absent, 0);
  const notStarted = today.filter((r) => r.state === 'late' || r.state === 'later').length;

  // With no bus on the road the map opens on the school's area, rounded to about 1 km (0.01°), so a school with
  // one home pin never starts the map (and its tile requests) on that home.
  const roughCenter = { lat: Math.round(center.lat * 100) / 100, lng: Math.round(center.lng * 100) / 100 };

  const dateLine = new Intl.DateTimeFormat(`${locale}-u-nu-latn`, {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'Asia/Baghdad',
  }).format(nowDate);

  const steps = o
    ? [
        { href: '/admin/buses', done: o.bus_count > 0, label: t('admin.stepBuses') },
        { href: '/admin/drivers', done: o.driver_count > 0, label: t('admin.stepDrivers') },
        { href: '/admin/students', done: o.student_count > 0, label: t('admin.stepStudents') },
        { href: '/admin/students', done: o.student_count > 0 && o.students_without_home === 0, label: t('admin.stepHomes') },
        { href: '/admin/parents', done: o.parent_count > 0, label: t('admin.stepParents') },
        { href: '/admin/routes', done: o.route_count > 0, label: t('admin.stepRoutes') },
      ]
    : [];
  const doneCount = steps.filter((s) => s.done).length;

  const attention: { key: string; href: string; text: string; icon: ReactNode }[] = [
    ...today
      .filter((r) => r.noGps)
      .map((r) => ({
        key: `gps-${r.route_id}`,
        href: `/admin/today/${r.route_id}`,
        text: t('today.noGpsItem', { route: r.route_name }),
        icon: <SignalZero className="size-5" />,
      })),
    ...today
      .filter((r) => r.state === 'late')
      .map((r) => ({
        key: `late-${r.route_id}`,
        href: `/admin/today/${r.route_id}`,
        text: t('today.lateItem', { route: r.route_name, time: r.legs.nextStart ?? r.start_time.slice(0, 5) }),
        icon: <TriangleAlert size={20} />,
      })),
    ...(o && o.students_without_home > 0
      ? [
          {
            key: 'homes',
            href: '/admin/students',
            text: t('admin.missingHomesShort', { count: o.students_without_home }),
            icon: <TriangleAlert size={20} />,
          },
        ]
      : []),
  ];

  return (
    <RoleShell role="admin" title={t('today.title')} end={<><ButtonLink href="/admin/fleet" variant="secondary" size="sm" icon={<Bus aria-hidden size={18} />}>{t('fleet.title')}</ButtonLink><LanguageSwitcher saveToProfile /></>} wide>
      <AutoRefresh seconds={15} />
      <header>
        <p className="text-sm text-muted">
          {dateLine}
          {school ? ` · ${school.name}` : ''}
        </p>
        <h2 className="mt-0.5 text-[1.375rem] font-semibold leading-tight">
          {profile.full_name ? t('home.welcome', { name: profile.full_name }) : t('home.welcomeNoName')}
        </h2>
      </header>
      {schoolPlace ? null : <SchoolPlaceMissing />}
      {tempPassword ? <TempPasswordNotice /> : null}

      {/* Each part loads on its own: if one query fails, the other part still shows (with a retry for the failed one). */}
      <>
          {doneCount < steps.length ? (
            <Card>
              <CardHeader
                icon={<CircleCheck className="size-5" />}
                tone="green"
                title={t('admin.setupTitle')}
                hint={t('admin.setupProgress', { done: doneCount, total: steps.length })}
              />
              <ol className="mt-4 flex flex-col gap-2">
                {steps.map((step, index) => (
                  <li key={step.label}>
                    <Link href={step.href} className="list-option justify-between">
                      <span className="flex items-center gap-3">
                        {step.done ? (
                          <CircleCheck aria-hidden className="size-6 text-ok" />
                        ) : (
                          <span aria-hidden className="stop-number size-6 text-sm">
                            {index + 1}
                          </span>
                        )}
                        <span className={step.done ? 'text-muted line-through' : 'font-semibold'}>{step.label}</span>
                        <span className="sr-only">{step.done ? t('admin.stepDone') : t('admin.stepTodo')}</span>
                      </span>
                      <ChevronRight aria-hidden className="size-5 text-muted rtl:rotate-180" />
                    </Link>
                  </li>
                ))}
              </ol>
            </Card>
          ) : null}

          {todayError || !rows ? (
            <LoadError retryHref="/admin" />
          ) : today.length > 0 ? (
            <>
              <section className="today-stats grid grid-cols-2 gap-3 lg:grid-cols-4" aria-label={t('today.summary')}>
                <KpiCard tone="brand" icon={<Route size={22} />} value={running.length} label={t('today.kpiOnRoad', { count: running.length })} />
                <KpiCard tone="green" icon={<UserCheck01 size={22} />} value={picked} label={t('today.kpiPicked')} />
                <KpiCard tone="red" icon={<UserRemove01 size={22} />} value={absent} label={t('today.kpiAbsent')} />
                <KpiCard icon={<Clock01 size={22} />} value={notStarted} label={t('today.kpiNotStarted')} />
              </section>

              <div className="grid grid-cols-[minmax(0,1fr)] gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
                <AdminLiveMap
                  buses={buses}
                  fallbackCenter={roughCenter}
                  school={schoolPlace}
                  status={running.length > 0 ? t('map.live') : t('today.noneOnRoad')}
                />

                <section className="surface flex flex-col px-4 pb-2 pt-4" aria-labelledby="today-routes">
                  <h2 id="today-routes" className="lab flex items-center justify-between gap-2">
                    <span>{t('today.routes')}</span>
                    <span className="num">{t('today.completedCount', { done: completedCount, total: today.length })}</span>
                  </h2>
                  <ul className="mt-1 flex flex-col divide-y divide-line">
                    {today.map((r) => {
                      const done = stopsDone(r);
                      const details = [
                        r.driver_name || t('routes.noDriver'),
                        r.bus_plate ?? t('routes.noBus'),
                        r.state === 'later' || r.state === 'late'
                          ? t('today.startsAt', { time: r.legs.nextStart ?? r.start_time.slice(0, 5) })
                          : r.state === 'dayOff'
                          ? t('today.dayOffHint')
                          : `${done} / ${r.stops_total}`,
                      ].join(' · ');
                      return (
                        <li key={r.route_id}>
                          <Link href={`/admin/today/${r.route_id}`} className="flex min-h-12 items-center gap-2 py-3">
                            <span className="min-w-0 flex-1">
                              <span className="flex items-start justify-between gap-2">
                                <span className="truncate font-medium">{r.route_name}</span>
                                {r.noGps ? (
                                  <span className="pill flex-none" data-tone="red">
                                    <SignalZero aria-hidden className="size-4" />
                                    {t('today.noGps')}
                                  </span>
                                ) : (
                                  <span className="pill flex-none" data-tone={STATE_PILL[r.state]}>
                                    {t(`today.state.${r.state}`)}
                                  </span>
                                )}
                              </span>
                              <span className="mt-0.5 block truncate text-sm text-muted">
                                <bdi>{details}</bdi>
                              </span>
                              <LegPills legs={r.legs} labels={{
                                morning: t('routes.types.morning'),
                                afternoon: t('routes.types.afternoon'),
                                completed: t('today.completedToday'),
                                done: t('today.legDone'),
                                running: t('today.state.running'),
                                todo: t('today.legTodo'),
                              }} />
                              {r.state === 'running' || r.state === 'finished' ? (
                                <span
                                  className="progress-line mt-2 block"
                                  role="progressbar"
                                  aria-label={t('today.progress', { done, total: r.stops_total })}
                                  aria-valuenow={done}
                                  aria-valuemin={0}
                                  aria-valuemax={r.stops_total}
                                >
                                  <span style={{ width: `${r.stops_total ? Math.round((done / r.stops_total) * 100) : 0}%` }} />
                                </span>
                              ) : null}
                            </span>
                            <ChevronRight aria-hidden className="size-5 flex-none text-muted rtl:rotate-180" />
                          </Link>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              </div>
            </>
          ) : o?.route_count === 0 ? null : (
            <Card>
              <EmptyState
                icon={<Bus className="size-7" />}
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
          )}

          {attention.length > 0 ? (
            <section className="surface p-4" aria-labelledby="needs-attention">
              <h2 id="needs-attention" className="lab">
                {t('today.attention')}
              </h2>
              <ul className="mt-3 flex flex-col gap-2">
                {attention.map((item) => (
                  <li key={item.key}>
                    <Link href={item.href} className="attention-row">
                      <span aria-hidden className="flex-none">
                        {item.icon}
                      </span>
                      <span className="min-w-0 flex-1">{item.text}</span>
                      <ChevronRight aria-hidden className="size-5 flex-none rtl:rotate-180" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {error || !o ? (
            <LoadError retryHref="/admin" />
          ) : (
          <section className="grid grid-cols-2 gap-3 lg:grid-cols-5" aria-label={t('admin.sections')}>
            <CountTile href="/admin/students" icon={<GraduationCap className="size-5" strokeWidth={1.7} />} label={t('nav.students')} value={String(o.student_count)} />
            <CountTile href="/admin/parents" icon={<Users size={20} />} label={t('nav.parents')} value={String(o.parent_count)} />
            <CountTile
              href="/admin/buses"
              icon={<Bus className="size-5" strokeWidth={1.7} />}
              label={t('admin.buses')}
              value={t('admin.busesUsed', { count: o.bus_count, limit: o.bus_limit })}
            />
            <CountTile href="/admin/drivers" icon={<SteeringWheel className="size-5" strokeWidth={1.7} />} label={t('admin.drivers')} value={String(o.driver_count)} />
            {schoolDays ? (
              <CountTile
                wide
                href="/admin/school-days"
                icon={<Calendar size={20} />}
                label={t('schoolDays.title')}
                value={t('schoolDays.count', { count: schoolDays.school_days.length })}
              />
            ) : null}
            {schoolDays ? (
              <CountTile
                wide
                href="/admin/service-area"
                icon={<MapPinned size={20} strokeWidth={1.7} />}
                label={t('area.title')}
                value={t('area.tile', { km: Math.round(schoolDays.service_radius_m / 1000) })}
              />
            ) : null}
            <CountTile
              wide
              href="/admin/school-place"
              icon={<GraduationCap size={20} strokeWidth={1.7} />}
              label={t('schoolPlace.title')}
              value={schoolPlace ? t('schoolPlace.tile') : t('schoolPlace.notSet')}
            />
          </section>
          )}
      </>
    </RoleShell>
  );
}

/** Morning ✓ / Afternoon ✓ under a route; "Completed for today" once every trip with children is finished. */
function LegPills({ legs, labels }: { legs: LegsToday; labels: Record<'morning' | 'afternoon' | 'completed' | 'done' | 'running' | 'todo', string> }) {
  if (legs.completed) {
    return (
      <span className="mt-2 flex">
        <span className="pill" data-tone="green">
          <CircleCheck aria-hidden className="size-4" />
          {labels.completed}
        </span>
      </span>
    );
  }
  const legsShown = (['morning', 'afternoon'] as const).filter((leg) => legs[leg] !== null);
  if (legsShown.length === 0) return null;
  return (
    <span className="mt-2 flex flex-wrap gap-1.5">
      {legsShown.map((leg) => {
        const state = legs[leg] ?? 'todo';
        return (
          <span key={leg} className="pill" data-tone={state === 'done' ? 'green' : state === 'running' ? 'lime' : undefined}>
            {state === 'done' ? <CircleCheck aria-hidden className="size-4" /> : null}
            {labels[leg]}
            <span className="sr-only">: {labels[state]}</span>
          </span>
        );
      })}
    </span>
  );
}
