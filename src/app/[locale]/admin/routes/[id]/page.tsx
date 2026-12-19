import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Power } from 'lucide-react';
import { z } from 'zod';
import { RoleShell } from '@/components/shell/RoleShell';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import { LoadError } from '@/components/ui/LoadError';
import { Notice } from '@/components/ui/Notice';
import { localeFromParams } from '@/i18n/params';
import { setRouteActive } from '@/lib/actions/routes';
import { schoolMapCenter } from '@/lib/admin/map-center';
import { requireRole } from '@/lib/auth/roles';
import { loadSchoolHours } from '@/lib/admin/school-hours.server';
import { loadAvatars } from '@/lib/avatars.server';
import { createServerSupabase } from '@/lib/supabase/server';
import { RouteEditor } from '../RouteEditor';

type Params = Promise<{ locale: string; id: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'routes' });
  return { title: t('title') };
}

export default async function RoutePage({ params }: { params: Params }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  const { profile } = await requireRole(locale, 'admin');
  const { id } = await params;
  if (!z.guid().safeParse(id).success) notFound();
  const t = await getTranslations();
  const back = { href: '/admin/routes', label: t('common.back') };

  const supabase = await createServerSupabase();
  const [{ data: route, error }, { data: stops }, { data: students }, { data: buses }, { data: drivers }, center, people, kids, school, { data: placeRows }] =
    await Promise.all([
      supabase.from('routes').select('*').eq('id', id).maybeSingle(),
      supabase.from('route_stops').select('student_id, stop_order, rides, pm_order').eq('route_id', id).order('stop_order'),
      supabase.from('students_admin').select('id, full_name, grade, address_note, home_lat, home_lng, active').order('full_name'),
      supabase.from('buses').select('id, plate').order('plate'),
      supabase.from('profiles').select('id, full_name, active').eq('role', 'driver').order('full_name'),
      schoolMapCenter(supabase, profile.school_id ?? ''),
      loadAvatars(supabase, 'profiles'),
      loadAvatars(supabase, 'students'),
      loadSchoolHours(supabase, profile.school_id ?? ''),
      supabase.rpc('school_place'),
    ]);
  if (error) {
    return (
      <RoleShell role="admin" title={t('routes.title')} back={back}>
        <LoadError retryHref={`/admin/routes/${id}`} />
      </RoleShell>
    );
  }
  if (!route) notFound();

  const onRoute = new Set((stops ?? []).map((s) => s.student_id));
  // Active students can be added; a turned-off student still on the route is shown so it can be removed.
  const options = (students ?? [])
    .filter((s) => s.active || onRoute.has(s.id))
    .map((s) => ({
      id: s.id,
      fullName: s.full_name,
      grade: s.grade,
      addressNote: s.address_note,
      lat: s.home_lat,
      lng: s.home_lng,
      avatar: kids.get(s.id) ?? null,
      active: s.active,
    }));
  const driverOptions = (drivers ?? [])
    .filter((d) => d.active || d.id === route.driver_id || d.id === route.pm_driver_id)
    .map((d) => ({ id: d.id, fullName: d.full_name, avatar: people.get(d.id) ?? null }));

  return (
    <RoleShell role="admin" title={route.name} back={back} wide>
      {!route.active ? <Notice tone="warn">{t('routes.offNotice')}</Notice> : null}
      <RouteEditor
        routeId={route.id}
        initialDetails={{
          name: route.name,
          startTime: route.start_time.slice(0, 5),
          afternoonStart: route.afternoon_start.slice(0, 5),
          busId: route.bus_id ?? '',
          driverId: route.driver_id ?? '',
          pmBusId: route.pm_bus_id ?? '',
          pmDriverId: route.pm_driver_id ?? '',
        }}
        initialIds={(stops ?? []).map((s) => s.student_id)}
        initialRides={Object.fromEntries((stops ?? []).map((s) => [s.student_id, s.rides]))}
        initialPmOrder={customPmOrder(stops ?? [])}
        students={options}
        buses={buses ?? []}
        drivers={driverOptions}
        fallbackCenter={center}
        hours={school.hours}
        school={placeRows?.[0] ?? null}
        footer={
          <ConfirmButton
            block
            variant="ghost"
            icon={<Power aria-hidden className="size-5" />}
            label={route.active ? t('routes.turnOff') : t('routes.turnOn')}
            title={route.active ? t('routes.turnOffTitle') : t('routes.turnOnTitle')}
            body={route.active ? t('routes.turnOffBody') : t('routes.turnOnBody')}
            confirmLabel={route.active ? t('common.turnOff') : t('common.turnOn')}
            confirmVariant={route.active ? 'danger' : 'ok'}
            action={setRouteActive.bind(null, route.id, !route.active)}
          />
        }
      />
    </RoleShell>
  );
}

/** The admin's own afternoon order (every afternoon rider has a place), or null = the morning order reversed. */
function customPmOrder(stops: { student_id: string; rides: string; pm_order: number | null }[]): string[] | null {
  const riders = stops.filter((s) => s.rides !== 'morning');
  if (riders.length === 0 || riders.some((s) => s.pm_order === null)) return null;
  return [...riders].sort((a, b) => (a.pm_order ?? 0) - (b.pm_order ?? 0)).map((s) => s.student_id);
}
