import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Power, Route } from 'lucide-react';
import { z } from 'zod';
import { Avatar } from '@/components/admin/Avatar';
import { CallButton } from '@/components/admin/CallButton';
import { InviteBox } from '@/components/admin/InviteBox';
import { ProfileCard } from '@/components/admin/ProfileCard';
import { RowLink } from '@/components/admin/RowLink';
import { SectionCard } from '@/components/admin/SectionCard';
import { RoleShell } from '@/components/shell/RoleShell';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import { LoadError } from '@/components/ui/LoadError';
import { Notice } from '@/components/ui/Notice';
import { Pill } from '@/components/ui/Pill';
import { localeFromParams } from '@/i18n/params';
import { setDriverActive } from '@/lib/actions/drivers';
import { requireRole } from '@/lib/auth/roles';
import { loadAvatars } from '@/lib/avatars.server';
import { loadInvitedAt } from '@/lib/invite.server';
import { formatPhone } from '@/lib/phone';
import { createServerSupabase } from '@/lib/supabase/server';
import { DriverForm } from '../DriverForm';

type Params = Promise<{ locale: string; id: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'drivers' });
  return { title: t('title') };
}

export default async function DriverPage({ params }: { params: Params }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  await requireRole(locale, 'admin');
  const { id } = await params;
  if (!z.guid().safeParse(id).success) notFound();
  const t = await getTranslations();
  const back = { href: '/admin/drivers', label: t('common.back') };

  const supabase = await createServerSupabase();
  const [{ data: driver, error }, { data: routes }] = await Promise.all([
    supabase.from('profiles').select('id, full_name, phone, active, role').eq('id', id).maybeSingle(),
    supabase.from('routes').select('id, name, type, start_time, active').eq('driver_id', id).order('start_time'),
  ]);
  if (error) {
    return (
      <RoleShell role="admin" title={t('drivers.title')} back={back}>
        <LoadError retryHref={`/admin/drivers/${id}`} />
      </RoleShell>
    );
  }
  if (!driver || driver.role !== 'driver') notFound();

  const avatars = await loadAvatars(supabase, 'profiles');
  const activeRoutes = (routes ?? []).filter((r) => r.active).length;

  return (
    <RoleShell role="admin" title={t('drivers.details')} back={back}>
      {!driver.active ? <Notice tone="warn">{t('drivers.offNotice')}</Notice> : null}
      <ProfileCard
        lead={<Avatar kind="driver" id={driver.id} avatar={avatars.get(driver.id)} size="lg" />}
        title={driver.full_name}
        subtitle={driver.phone ? <bdi className="num">{formatPhone(driver.phone)}</bdi> : undefined}
        pills={<Pill tone={activeRoutes ? 'gray' : 'orange'}>{t('drivers.routesCount', { count: activeRoutes })}</Pill>}
        end={driver.active && driver.phone ? <CallButton phone={driver.phone} label={t('drivers.call', { name: driver.full_name })} /> : null}
      />
      <DriverForm driver={{ id: driver.id, fullName: driver.full_name, phone: driver.phone ? formatPhone(driver.phone) : '' }} />
      {driver.active && driver.phone ? (
        <InviteBox
          kind="driver"
          profileId={driver.id}
          name={driver.full_name}
          phone={driver.phone}
          invitedAt={await loadInvitedAt(supabase, driver.id)}
        />
      ) : null}
      <SectionCard icon={<Route className="size-4" />} title={t('drivers.routes')} hint={t('drivers.routesHint')}>
        {(routes ?? []).length === 0 ? <p className="text-muted">{t('drivers.noRoutes')}</p> : null}
        <ul className="rows-in-card">
          {(routes ?? []).map((route) => (
            <li key={route.id}>
              <RowLink
                href={`/admin/routes/${route.id}`}
                lead={
                  <span className="icon-tile sm soft-tile" aria-hidden>
                    <Route className="size-4" />
                  </span>
                }
                title={route.name}
                subtitle={
                  <>
                    {t(`routes.types.${route.type}`)} · <bdi className="num">{route.start_time.slice(0, 5)}</bdi>
                  </>
                }
                muted={!route.active}
              />
            </li>
          ))}
        </ul>
      </SectionCard>
      <ConfirmButton
        block
        variant="ghost"
        icon={<Power aria-hidden className="size-5" />}
        label={driver.active ? t('drivers.turnOff') : t('drivers.turnOn')}
        title={driver.active ? t('drivers.turnOffTitle') : t('drivers.turnOnTitle')}
        body={driver.active ? t('drivers.turnOffBody') : t('drivers.turnOnBody')}
        confirmLabel={driver.active ? t('common.turnOff') : t('common.turnOn')}
        confirmVariant={driver.active ? 'danger' : 'ok'}
        action={setDriverActive.bind(null, driver.id, !driver.active)}
      />
    </RoleShell>
  );
}
