import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { RoleShell } from '@/components/shell/RoleShell';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { SchoolForm } from '../SchoolForm';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'owner' });
  return { title: t('newSchool') };
}

export default async function NewSchoolPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  await requireRole(locale, 'owner');
  const t = await getTranslations();

  return (
    <RoleShell role="owner" title={t('owner.newSchool')} back={{ href: '/owner', label: t('common.back') }}>
      <SchoolForm />
    </RoleShell>
  );
}
