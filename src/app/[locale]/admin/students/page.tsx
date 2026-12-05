import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { GraduationCap, Plus } from 'lucide-react';
import { RoleShell } from '@/components/shell/RoleShell';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card } from '@/components/ui/Card';
import { LoadError } from '@/components/ui/LoadError';
import { EmptyState } from '@/components/ui/States';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { createServerSupabase } from '@/lib/supabase/server';
import { StudentList } from './StudentList';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'students' });
  return { title: t('title') };
}

export default async function StudentsPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  await requireRole(locale, 'admin');
  const t = await getTranslations();

  const supabase = await createServerSupabase();
  const [{ data: students, error }, { data: links }] = await Promise.all([
    supabase.from('students_admin').select('id, full_name, grade, active, home_lat').order('full_name'),
    supabase.from('parent_links').select('student_id'),
  ]);
  const parentCount = new Map<string, number>();
  for (const link of links ?? []) parentCount.set(link.student_id, (parentCount.get(link.student_id) ?? 0) + 1);

  return (
    <RoleShell role="admin" title={t('students.title')}>
      <ButtonLink href="/admin/students/new" size="lg" block icon={<Plus aria-hidden className="size-5" />}>
        {t('students.add')}
      </ButtonLink>
      {error ? (
        <LoadError retryHref="/admin/students" />
      ) : (students ?? []).length === 0 ? (
        <Card>
          <EmptyState icon={<GraduationCap className="size-7" />} title={t('students.emptyTitle')} body={t('students.emptyBody')} />
        </Card>
      ) : (
        <StudentList
          students={(students ?? []).map((s) => ({
            id: s.id,
            fullName: s.full_name,
            grade: s.grade,
            active: s.active,
            hasHome: s.home_lat !== null,
            parents: parentCount.get(s.id) ?? 0,
          }))}
        />
      )}
    </RoleShell>
  );
}
