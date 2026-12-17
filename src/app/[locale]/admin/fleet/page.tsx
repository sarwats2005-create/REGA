import { getTranslations, setRequestLocale } from 'next-intl/server';
import { RoleShell } from '@/components/shell/RoleShell';
import { PushAlerts } from '@/components/push/PushAlerts';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { Fleet } from './Fleet';

export default async function FleetPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  const {profile} = await requireRole(locale, 'admin');
  const t = await getTranslations();
  return <RoleShell role="admin" title={t('fleet.title')} back={{href:'/admin/buses',label:t('common.back')}}>
    <Fleet key={profile.id} />
    <PushAlerts kind="admin" />
  </RoleShell>;
}
