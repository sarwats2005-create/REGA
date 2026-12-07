import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Route, UserRound } from 'lucide-react';
import { AppShell } from '@/components/shell/AppShell';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card } from '@/components/ui/Card';
import { LoadError } from '@/components/ui/LoadError';
import { EmptyState } from '@/components/ui/States';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { createServerSupabase } from '@/lib/supabase/server';
import { DriverRoutes, NavAppChoice } from './DriverRoutes';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'driver' });
  return { title: t('title') };
}

/** Driver home: today's routes (only routes where this driver is chosen), each with Start trip. */
export default async function DriverHome({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  const { profile, school } = await requireRole(locale, 'driver');
  const t = await getTranslations();

  const supabase = await createServerSupabase();
  const { data: routes, error } = await supabase.rpc('driver_today_routes');

  return (
    <AppShell
      title={t('driver.title')}
      end={
        <ButtonLink href="/account" variant="ghost" size="sm" icon={<UserRound aria-hidden className="size-5" />}>
          {t('common.account')}
        </ButtonLink>
      }
    >
      <div>
        <p className="text-sm text-muted">{school ? `${t('roles.driver')} · ${school.name}` : t('roles.driver')}</p>
        <p className="text-xl font-semibold">{profile.full_name ?? t('home.welcomeNoName')}</p>
      </div>
      {error ? (
        <LoadError retryHref="/driver" />
      ) : (routes ?? []).length === 0 ? (
        <Card>
          <EmptyState icon={<Route className="size-7" />} tone="orange" title={t('driver.emptyTitle')} body={t('driver.emptyBody')} />
        </Card>
      ) : (
        <DriverRoutes
          routes={(routes ?? []).map((r) => ({
            routeId: r.route_id,
            name: r.route_name,
            type: r.route_type,
            startTime: r.start_time.slice(0, 5),
            busPlate: r.bus_plate,
            stopCount: r.stop_count,
            tripId: r.trip_id,
            tripStatus: r.trip_status,
          }))}
        />
      )}
      <NavAppChoice />
      <p className="px-4 text-center text-sm text-muted">{t('driver.keepOpen')}</p>
    </AppShell>
  );
}
