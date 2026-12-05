import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { RoleShell } from '@/components/shell/RoleShell';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { DriverForm } from '../DriverForm';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'drivers' });
  return { title: t('add') };
}

export default async function NewDriverPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  await requireRole(locale, 'admin');
  const t = await getTranslations();
  return (
    <RoleShell role="admin" title={t('drivers.add')} back={{ href: '/admin/drivers', label: t('common.back') }}>
      <DriverForm />
    </RoleShell>
  );
}
