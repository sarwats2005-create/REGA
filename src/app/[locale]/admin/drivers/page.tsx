import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Plus, SteeringWheel } from 'lucide-react';
import { AddLink } from '@/components/admin/AddLink';
import { Avatar } from '@/components/admin/Avatar';
import { CallButton } from '@/components/admin/CallButton';
import { RowLink } from '@/components/admin/RowLink';
import { RoleShell } from '@/components/shell/RoleShell';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card } from '@/components/ui/Card';
import { LoadError } from '@/components/ui/LoadError';
import { Pill } from '@/components/ui/Pill';
import { EmptyState } from '@/components/ui/States';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { loadAvatars } from '@/lib/avatars.server';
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

  const list = drivers ?? [];
  const avatars = await loadAvatars(supabase, 'profiles');

  return (
    <RoleShell
      role="admin"
      title={t('drivers.title')}
      back={{ href: '/admin', label: t('common.back') }}
      end={error ? null : <span className="count-badge num">{list.filter((d) => d.active).length}</span>}
    >
      {error ? (
        <LoadError retryHref="/admin/drivers" />
      ) : list.length === 0 ? (
        <Card>
          <EmptyState
            icon={<SteeringWheel className="size-7" />}
            tone="blue"
            title={t('drivers.emptyTitle')}
            body={t('drivers.emptyBody')}
            action={
              <ButtonLink href="/admin/drivers/new" size="lg" icon={<Plus aria-hidden className="size-5" />}>
                {t('drivers.add')}
              </ButtonLink>
            }
          />
        </Card>
      ) : (
        <>
          <div className="flex justify-end">
            <AddLink href="/admin/drivers/new" short={t('common.add')} label={t('drivers.add')} />
          </div>
          <ul className="list-card">
            {list.map((driver) => (
              <li key={driver.id} className="flex items-center gap-1 pe-3">
                <div className="min-w-0 flex-1">
                  <RowLink
                    href={`/admin/drivers/${driver.id}`}
                    lead={<Avatar kind="driver" id={driver.id} avatar={avatars.get(driver.id)} />}
                    title={driver.full_name}
                    subtitle={<bdi className="num">{driver.phone ? formatPhone(driver.phone) : ''}</bdi>}
                    end={!driver.active ? <Pill>{t('common.off')}</Pill> : null}
                    muted={!driver.active}
                    arrow={!(driver.active && driver.phone)}
                  />
                </div>
                {driver.active && driver.phone ? <CallButton phone={driver.phone} label={t('drivers.call', { name: driver.full_name })} /> : null}
              </li>
            ))}
          </ul>
        </>
      )}
    </RoleShell>
  );
}
