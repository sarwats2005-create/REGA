import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { z } from 'zod';
import { RoleShell } from '@/components/shell/RoleShell';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { loadAvatars } from '@/lib/avatars.server';
import { createServerSupabase } from '@/lib/supabase/server';
import { ParentForm } from '../ParentForm';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'parents' });
  return { title: t('add') };
}

export default async function NewParentPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ student?: string | string[] }>;
}) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  await requireRole(locale, 'admin');
  const t = await getTranslations();
  const { student } = await searchParams;
  const preselect = typeof student === 'string' && z.guid().safeParse(student).success ? student : undefined;

  const supabase = await createServerSupabase();
  const [{ data: allStudents }, { data: links }] = await Promise.all([
    supabase.from('students_admin').select('id, full_name, grade').eq('active', true).order('full_name'),
    supabase.from('parent_links').select('student_id'),
  ]);
  // One parent per child (owner 2026-12-12): only children with no parent yet can be picked.
  const taken = new Set((links ?? []).map((l) => l.student_id));
  const students = allStudents?.filter((s) => !taken.has(s.id)) ?? [];
  const avatars = await loadAvatars(supabase, 'students');
  // Coming from a student's page: "Back" returns there.
  const back = preselect ? `/admin/students/${preselect}` : '/admin/parents';

  return (
    <RoleShell role="admin" title={t('parents.add')} back={{ href: back, label: t('common.back') }}>
      <ParentForm
        students={(students ?? []).map((s) => ({ id: s.id, fullName: s.full_name, grade: s.grade, avatar: avatars.get(s.id) ?? null }))}
        preselect={preselect}
      />
    </RoleShell>
  );
}
