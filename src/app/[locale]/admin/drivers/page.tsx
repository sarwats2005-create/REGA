import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Plus, SteeringWheel } from 'lucide-react';
import { RoleShell } from '@/components/shell/RoleShell';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card } from '@/components/ui/Card';
import { ListRow } from '@/components/ui/ListRow';
import { LoadError } from '@/components/ui/LoadError';
import { Pill } from '@/components/ui/Pill';
import { EmptyState } from '@/components/ui/States';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { formatPhone } from '@/lib/phone';
import { createServerSupabase } from '@/lib/supabase/server';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'drivers' });
  return { title: t('title') };
}

export default async function DriversPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  await requireRole(locale, 'admin');
  const t = await getTranslations();

  const supabase = await createServerSupabase();
  const [{ data: drivers, error }, { data: routes }] = await Promise.all([
    supabase.from('profiles').select('id, full_name, phone, active').eq('role', 'driver').order('full_name'),
    supabase.from('routes').select('driver_id').eq('active', true),
  ]);
  const routeCount = new Map<string, number>();
  for (const route of routes ?? []) {
    if (route.driver_id) routeCount.set(route.driver_id, (routeCount.get(route.driver_id) ?? 0) + 1);
  }

  return (
    <RoleShell role="admin" title={t('drivers.title')} back={{ href: '/admin', label: t('common.back') }}>
      <ButtonLink href="/admin/drivers/new" size="lg" block icon={<Plus aria-hidden className="size-5" />}>
        {t('drivers.add')}
      </ButtonLink>
      {error ? (
        <LoadError retryHref="/admin/drivers" />
      ) : (drivers ?? []).length === 0 ? (
        <Card>
          <EmptyState icon={<SteeringWheel className="size-7" />} tone="blue" title={t('drivers.emptyTitle')} body={t('drivers.emptyBody')} />
        </Card>
      ) : (
        <ul className="flex flex-col gap-3">
          {(drivers ?? []).map((driver) => (
            <li key={driver.id}>
              <ListRow
                href={`/admin/drivers/${driver.id}`}
                icon={<SteeringWheel className="size-5" />}
                tone="blue"
                muted={!driver.active}
                title={driver.full_name}
                subtitle={
                  <>
                    <bdi className="num">{driver.phone ? formatPhone(driver.phone) : ''}</bdi>
                    {` · ${t('drivers.routesCount', { count: routeCount.get(driver.id) ?? 0 })}`}
                  </>
                }
                end={!driver.active ? <Pill>{t('common.off')}</Pill> : null}
              />
            </li>
          ))}
        </ul>
      )}
    </RoleShell>
  );
}
