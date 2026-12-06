import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import {
  Bus,
  CalendarDays,
  ChevronRight,
  CircleCheck,
  GraduationCap,
  House,
  MapPinned,
  Route,
  School,
  SteeringWheel,
  UserRoundX,
  Users,
} from 'lucide-react';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Pill } from '@/components/ui/Pill';
import { LanguageSwitcher } from '@/components/shell/LanguageSwitcher';
import { RoleShell } from '@/components/shell/RoleShell';
import { TempPasswordNotice } from '@/components/shell/TempPasswordNotice';
import { WelcomeHero } from '@/components/shell/WelcomeHero';
import { Card, CardHeader, IconTile, type Tone } from '@/components/ui/Card';
import { LoadError } from '@/components/ui/LoadError';
import { Notice } from '@/components/ui/Notice';
import { Link } from '@/i18n/navigation';
import { localeFromParams } from '@/i18n/params';
import { getSession } from '@/lib/auth/profile';
import { requireRole } from '@/lib/auth/roles';
import { createServerSupabase } from '@/lib/supabase/server';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'admin' });
  return { title: t('title') };
}

/** School admin home: setup steps (until everything is ready) and one tap to every section. */
export default async function AdminHome({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  const { profile, school } = await requireRole(locale, 'admin');
  const { tempPassword } = await getSession();
  const t = await getTranslations();

  const supabase = await createServerSupabase();
  const [{ data: o, error }, { data: today }, { data: schoolDays }] = await Promise.all([
    supabase.from('school_overview').select('*').eq('id', profile.school_id ?? '').maybeSingle(),
    supabase.rpc('admin_today'),
    supabase.from('schools').select('school_days').eq('id', profile.school_id ?? '').maybeSingle(),
  ]);
  const onRoad = (today ?? []).filter((r) => r.trip_status === 'running').length;
  const picked = (today ?? []).reduce((sum, r) => sum + r.picked_up + r.dropped_off, 0);
  const absent = (today ?? []).reduce((sum, r) => sum + r.absent, 0);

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

  return (
    <RoleShell role="admin" title={t('admin.title')} end={<LanguageSwitcher saveToProfile />}>
      <WelcomeHero
        icon={<School className="size-7" />}
        title={profile.full_name ? t('home.welcome', { name: profile.full_name }) : t('home.welcomeNoName')}
        subtitle={school ? `${t('roles.admin')} · ${school.name}` : t('roles.admin')}
      />
      {tempPassword ? <TempPasswordNotice /> : null}

      {error || !o ? (
        <LoadError retryHref="/admin" />
      ) : (
        <>
          {today && today.length > 0 ? (
            <Card>
              <CardHeader
                icon={<Bus className="size-5" />}
                tone={onRoad > 0 ? 'orange' : 'gray'}
                title={t('today.title')}
                hint={onRoad > 0 ? t('today.onRoad', { count: onRoad }) : t('today.noneOnRoad')}
              />
              <div className="mt-3 flex flex-wrap gap-2">
                <Pill tone="green" icon={<CircleCheck aria-hidden className="size-4" />}>
                  {t('today.pickedCount', { count: picked })}
                </Pill>
                <Pill tone="red" icon={<UserRoundX aria-hidden className="size-4" />}>
                  {t('today.absentCount', { count: absent })}
                </Pill>
              </div>
              <ButtonLink href="/admin/today" block className="mt-4" icon={<MapPinned aria-hidden className="size-5" />}>
                {t('today.open')}
              </ButtonLink>
            </Card>
          ) : null}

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
          ) : (
            <Notice tone="success">{t('admin.setupDone')}</Notice>
          )}

          {o.students_without_home > 0 ? (
            <Notice tone="warn">{t('admin.missingHomes', { count: o.students_without_home })}</Notice>
          ) : null}

          <section className="grid grid-cols-2 gap-3" aria-label={t('admin.sections')}>
            <Tile href="/admin/students" icon={<GraduationCap className="size-5" />} tone="brand" label={t('nav.students')} value={String(o.student_count)} />
            <Tile href="/admin/parents" icon={<Users className="size-5" />} tone="purple" label={t('nav.parents')} value={String(o.parent_count)} />
            <Tile
              href="/admin/buses"
              icon={<Bus className="size-5" />}
              tone="orange"
              label={t('admin.buses')}
              value={t('admin.busesUsed', { count: o.bus_count, limit: o.bus_limit })}
            />
            <Tile href="/admin/drivers" icon={<SteeringWheel className="size-5" />} tone="blue" label={t('admin.drivers')} value={String(o.driver_count)} />
            <Tile href="/admin/routes" icon={<Route className="size-5" />} tone="gold" label={t('nav.routes')} value={String(o.route_count)} />
            <Tile
              href="/admin/students"
              icon={<House className="size-5" />}
              tone={o.students_without_home > 0 ? 'red' : 'green'}
              label={t('admin.homesMissing')}
              value={String(o.students_without_home)}
            />
            {schoolDays ? (
              <Tile
                href="/admin/school-days"
                icon={<CalendarDays className="size-5" />}
                tone="blue"
                label={t('schoolDays.title')}
                value={t('schoolDays.count', { count: schoolDays.school_days.length })}
              />
            ) : null}
          </section>
        </>
      )}
    </RoleShell>
  );
}

function Tile({ href, icon, tone, label, value }: { href: string; icon: ReactNode; tone: Tone; label: string; value: string }) {
  return (
    <Link href={href} className="surface surface-tap flex min-h-28 flex-col justify-between gap-3 p-4">
      <IconTile tone={tone}>{icon}</IconTile>
      <span>
        <span className="num block text-xl font-bold">{value}</span>
        <span className="block text-sm font-semibold text-muted">{label}</span>
      </span>
    </Link>
  );
}
