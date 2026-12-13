import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Plus, Route, SteeringWheel } from 'lucide-react';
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
  const [{ data: drivers, error }, { data: routes }, { data: buses }] = await Promise.all([
    supabase.from('profiles').select('id, full_name, phone, active').eq('role', 'driver').order('full_name'),
    supabase.from('routes').select('name, driver_id, bus_id').eq('active', true).order('start_time'),
    supabase.from('buses').select('id, plate'),
  ]);
  const plateOf = new Map((buses ?? []).map((b) => [b.id, b.plate]));
  // Each driver's routes (by start time) and the first bus plate found on them.
  const work = new Map<string, { routes: string[]; plate: string | null }>();
  for (const route of routes ?? []) {
    if (!route.driver_id) continue;
    const entry = work.get(route.driver_id) ?? { routes: [], plate: null };
    entry.routes.push(route.name);
    entry.plate ??= route.bus_id ? (plateOf.get(route.bus_id) ?? null) : null;
    work.set(route.driver_id, entry);
  }

  const list = drivers ?? [];
  // Roomy rows (owner 2026-12-12): how many routes as an icon + number (orange 0 = no route yet), words for screen readers.
  const routeChip = (entry: { routes: string[] } | undefined) => {
    const count = entry?.routes.length ?? 0;
    return (
      <span
        className="count-chip"
        data-tone={count ? undefined : 'orange'}
        role="img"
        aria-label={count ? t('drivers.routesCount', { count }) : t('students.noRoute')}
      >
        <Route aria-hidden className="size-4" />
        <span className="num">{count}</span>
      </span>
    );
  };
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
                    wrap
                    href={`/admin/drivers/${driver.id}`}
                    lead={<Avatar kind="driver" id={driver.id} avatar={avatars.get(driver.id)} />}
                    title={driver.full_name}
                    subtitle={<bdi className="num">{driver.phone ? formatPhone(driver.phone) : ''}</bdi>}
                    end={!driver.active ? <Pill>{t('common.off')}</Pill> : routeChip(work.get(driver.id))}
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
