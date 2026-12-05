import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { RoleShell } from '@/components/shell/RoleShell';
import { localeFromParams } from '@/i18n/params';
import { schoolMapCenter } from '@/lib/admin/map-center';
import { requireRole } from '@/lib/auth/roles';
import { createServerSupabase } from '@/lib/supabase/server';
import { StudentForm } from '../StudentForm';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'students' });
  return { title: t('add') };
}

export default async function NewStudentPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  const { profile } = await requireRole(locale, 'admin');
  const t = await getTranslations();
  const supabase = await createServerSupabase();
  const center = await schoolMapCenter(supabase, profile.school_id ?? '');

  return (
    <RoleShell role="admin" title={t('students.add')} back={{ href: '/admin/students', label: t('common.back') }}>
      <StudentForm fallbackCenter={center} />
    </RoleShell>
  );
}
