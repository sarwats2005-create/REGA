import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { RoleShell } from '@/components/shell/RoleShell';
import { LoadError } from '@/components/ui/LoadError';
import { localeFromParams } from '@/i18n/params';
import { loadSchoolHours } from '@/lib/admin/school-hours.server';
import { baghdadWeekday } from '@/lib/admin/today';
import { requireRole } from '@/lib/auth/roles';
import { createServerSupabase } from '@/lib/supabase/server';
import { SchoolDaysForm } from './SchoolDaysForm';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'schoolDays' });
  return { title: t('title') };
}

/** School admin: which weekdays are school days, and the school hours (hints for routes). */
export default async function SchoolDaysPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  const { profile } = await requireRole(locale, 'admin');
  const t = await getTranslations();

  const supabase = await createServerSupabase();
  const schoolId = profile.school_id ?? '';
  const [{ data: school, error }, { hours, ready }] = await Promise.all([
    supabase.from('schools').select('school_days').eq('id', schoolId).maybeSingle(),
    loadSchoolHours(supabase, schoolId),
  ]);

  return (
    <RoleShell role="admin" title={t('schoolDays.title')} back={{ href: '/admin', label: t('common.back') }} wide>
      {error || !school ? (
        <LoadError retryHref="/admin/school-days" />
      ) : (
        <SchoolDaysForm initialDays={school.school_days} initialHours={hours} hoursReady={ready} today={baghdadWeekday(new Date())} />
      )}
    </RoleShell>
  );
}
