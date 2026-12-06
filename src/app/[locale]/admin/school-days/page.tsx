import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { RoleShell } from '@/components/shell/RoleShell';
import { LoadError } from '@/components/ui/LoadError';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { createServerSupabase } from '@/lib/supabase/server';
import { SchoolDaysForm } from './SchoolDaysForm';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'schoolDays' });
  return { title: t('title') };
}

/** School admin: which weekdays are school days (the Today screen does not call routes late on other days). */
export default async function SchoolDaysPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  const { profile } = await requireRole(locale, 'admin');
  const t = await getTranslations();

  const supabase = await createServerSupabase();
  const { data: school, error } = await supabase
    .from('schools')
    .select('school_days')
    .eq('id', profile.school_id ?? '')
    .maybeSingle();

  return (
    <RoleShell role="admin" title={t('schoolDays.title')} back={{ href: '/admin', label: t('common.back') }}>
      {error || !school ? <LoadError retryHref="/admin/school-days" /> : <SchoolDaysForm initial={school.school_days} />}
    </RoleShell>
  );
}
