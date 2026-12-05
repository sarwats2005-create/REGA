import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Plus, Route } from 'lucide-react';
import { RoleShell } from '@/components/shell/RoleShell';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card } from '@/components/ui/Card';
import { ListRow } from '@/components/ui/ListRow';
import { LoadError } from '@/components/ui/LoadError';
import { Pill } from '@/components/ui/Pill';
import { EmptyState } from '@/components/ui/States';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { createServerSupabase } from '@/lib/supabase/server';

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
  const [{ data: routes, error }, { data: stops }, { data: buses }, { data: drivers }] = await Promise.all([
    supabase.from('routes').select('id, name, type, start_time, active, bus_id, driver_id').order('start_time'),
    supabase.from('route_stops').select('route_id'),
    supabase.from('buses').select('id, plate'),
    supabase.from('profiles').select('id, full_name').eq('role', 'driver'),
  ]);
  const stopCount = new Map<string, number>();
  for (const stop of stops ?? []) stopCount.set(stop.route_id, (stopCount.get(stop.route_id) ?? 0) + 1);
  const plate = new Map((buses ?? []).map((b) => [b.id, b.plate]));
  const driverName = new Map((drivers ?? []).map((d) => [d.id, d.full_name]));
  const sorted = [...(routes ?? [])].sort((a, b) => Number(b.active) - Number(a.active));

  return (
    <RoleShell role="admin" title={t('routes.title')}>
      <ButtonLink href="/admin/routes/new" size="lg" block icon={<Plus aria-hidden className="size-5" />}>
        {t('routes.add')}
      </ButtonLink>
      {error ? (
        <LoadError retryHref="/admin/routes" />
      ) : sorted.length === 0 ? (
        <Card>
          <EmptyState icon={<Route className="size-7" />} tone="blue" title={t('routes.emptyTitle')} body={t('routes.emptyBody')} />
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {sorted.map((route) => {
            const missing = !route.driver_id ? t('routes.noDriver') : !route.bus_id ? t('routes.noBus') : null;
            return (
              <li key={route.id}>
                <ListRow
                  href={`/admin/routes/${route.id}`}
                  icon={<Route className="size-5" />}
                  tone={route.type === 'morning' ? 'gold' : 'blue'}
                  muted={!route.active}
                  title={route.name}
                  subtitle={[
                    t(`routes.types.${route.type}`),
                    route.start_time.slice(0, 5),
                    t('routes.stopsCount', { count: stopCount.get(route.id) ?? 0 }),
                    route.bus_id ? plate.get(route.bus_id) : null,
                    route.driver_id ? driverName.get(route.driver_id) : null,
                  ]
                    .filter(Boolean)
                    .join(' · ')}
                  end={!route.active ? <Pill>{t('common.off')}</Pill> : missing ? <Pill tone="orange">{missing}</Pill> : null}
                />
              </li>
            );
          })}
        </ul>
      )}
    </RoleShell>
  );
}
