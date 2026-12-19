import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Plus, Route } from 'lucide-react';
import { SchoolPlaceMissing } from '@/components/admin/SchoolPlaceMissing';
import { RoleShell } from '@/components/shell/RoleShell';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card } from '@/components/ui/Card';
import { LoadError } from '@/components/ui/LoadError';
import { EmptyState } from '@/components/ui/States';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { loadAvatars } from '@/lib/avatars.server';
import { createServerSupabase } from '@/lib/supabase/server';
import { RouteList, type RouteRow } from './RouteList';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'routes' });
  return { title: t('title') };
}

export default async function RoutesPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  await requireRole(locale, 'admin');
  const t = await getTranslations();

  const supabase = await createServerSupabase();
  const [{ data: routes, error }, { data: stops }, { data: buses }, { data: drivers }, people, { data: placeRows }] = await Promise.all([
    supabase.from('routes').select('id, name, start_time, afternoon_start, active, bus_id, driver_id').order('start_time'),
    supabase.from('route_stops').select('route_id'),
    supabase.from('buses').select('id, plate'),
    supabase.from('profiles').select('id, full_name').eq('role', 'driver'),
    loadAvatars(supabase, 'profiles'),
    supabase.rpc('school_place'),
  ]);
  const hasSchoolPlace = Boolean(placeRows?.[0]);
  const stopCount = new Map<string, number>();
  for (const stop of stops ?? []) stopCount.set(stop.route_id, (stopCount.get(stop.route_id) ?? 0) + 1);
  const plate = new Map((buses ?? []).map((b) => [b.id, b.plate]));
  const driverName = new Map((drivers ?? []).map((d) => [d.id, d.full_name]));
  const rows: RouteRow[] = [...(routes ?? [])]
    .sort((a, b) => Number(b.active) - Number(a.active))
    .map((r) => ({
      id: r.id,
      name: r.name,
      startTime: r.start_time.slice(0, 5),
      afternoonStart: r.afternoon_start.slice(0, 5),
      active: r.active,
      stops: stopCount.get(r.id) ?? 0,
      plate: r.bus_id ? (plate.get(r.bus_id) ?? null) : null,
      driver: r.driver_id ? { id: r.driver_id, name: driverName.get(r.driver_id) ?? '', avatar: people.get(r.driver_id) ?? null } : null,
    }));

  return (
    <RoleShell role="admin" title={t('routes.title')} wide>
      {hasSchoolPlace ? null : <SchoolPlaceMissing />}
      <div className="lg:max-w-sm">
        <ButtonLink href="/admin/routes/new" size="lg" block icon={<Plus aria-hidden className="size-5" />}>
          {t('routes.add')}
        </ButtonLink>
      </div>
      {error ? (
        <LoadError retryHref="/admin/routes" />
      ) : rows.length === 0 ? (
        <Card>
          <EmptyState icon={<Route className="size-7" />} tone="blue" title={t('routes.emptyTitle')} body={t('routes.emptyBody')} />
        </Card>
      ) : (
        <RouteList routes={rows} />
      )}
    </RoleShell>
  );
}
