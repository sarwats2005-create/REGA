import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Power, Route } from 'lucide-react';
import { z } from 'zod';
import { RoleShell } from '@/components/shell/RoleShell';
import { Card, CardHeader } from '@/components/ui/Card';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import { ListRow } from '@/components/ui/ListRow';
import { LoadError } from '@/components/ui/LoadError';
import { Notice } from '@/components/ui/Notice';
import { localeFromParams } from '@/i18n/params';
import { setDriverActive } from '@/lib/actions/drivers';
import { requireRole } from '@/lib/auth/roles';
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

  return (
    <RoleShell role="admin" title={driver.full_name} back={back}>
      {!driver.active ? <Notice tone="warn">{t('drivers.offNotice')}</Notice> : null}
      <DriverForm driver={{ id: driver.id, fullName: driver.full_name, phone: driver.phone ? formatPhone(driver.phone) : '' }} />
      <Card>
        <CardHeader icon={<Route className="size-5" />} tone="blue" title={t('drivers.routes')} hint={t('drivers.routesHint')} />
        <div className="mt-4 flex flex-col gap-3">
          {(routes ?? []).length === 0 ? <p className="text-muted">{t('drivers.noRoutes')}</p> : null}
          {(routes ?? []).map((route) => (
            <ListRow
              key={route.id}
              href={`/admin/routes/${route.id}`}
              icon={<Route className="size-5" />}
              tone="blue"
              muted={!route.active}
              title={route.name}
              subtitle={`${t(`routes.types.${route.type}`)} · ${route.start_time.slice(0, 5)}`}
            />
          ))}
        </div>
      </Card>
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
