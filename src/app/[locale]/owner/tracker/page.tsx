import { getTranslations, setRequestLocale } from 'next-intl/server';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { RoleShell } from '@/components/shell/RoleShell';
import { TrackerTest } from './TrackerTest';

export default async function TrackerPage({params}:{params: Promise<{locale:string}>}) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  await requireRole(locale, 'owner');
  const t = await getTranslations();
  return <RoleShell role="owner" title={t('tracker.title')} back={{href:'/owner', label:t('common.back')}}>
    <TrackerTest configured={(process.env.TRACCAR_FORWARD_SECRET?.length ?? 0) >= 32} />
  </RoleShell>;
}
