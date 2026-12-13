import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { FileUp, GraduationCap, Plus } from 'lucide-react';
import { RoleShell } from '@/components/shell/RoleShell';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card } from '@/components/ui/Card';
import { LoadError } from '@/components/ui/LoadError';
import { EmptyState } from '@/components/ui/States';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { loadAvatars } from '@/lib/avatars.server';
import { isGrade } from '@/lib/grades';
import { personNameOk } from '@/lib/names';
import { formatPhone } from '@/lib/phone';
import { createServerSupabase } from '@/lib/supabase/server';
import { StudentList, type StudentParent } from './StudentList';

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
  const [{ data: students, error }, { data: links }, { data: stops }, { data: routes }, { data: parentRows }] = await Promise.all([
    supabase.from('students_admin').select('id, full_name, grade, gender, active, home_lat').order('full_name'),
    supabase.from('parent_links').select('student_id, parent_id'),
    supabase.from('route_stops').select('student_id, route_id'),
    supabase.from('routes').select('id, name').eq('active', true),
    supabase.from('profiles').select('id, full_name, phone').eq('role', 'parent'),
  ]);
  const parentById = new Map((parentRows ?? []).map((p) => [p.id, { name: p.full_name, phone: p.phone ? formatPhone(p.phone) : '' }]));
  const studentParents = new Map<string, StudentParent[]>();
  for (const link of links ?? []) {
    const parent = parentById.get(link.parent_id) ?? { name: '', phone: '' };
    studentParents.set(link.student_id, [...(studentParents.get(link.student_id) ?? []), parent]);
  }
  const routeName = new Map((routes ?? []).map((r) => [r.id, r.name]));
  const studentRoutes = new Map<string, string[]>();
  for (const stop of stops ?? []) {
    const name = routeName.get(stop.route_id);
    if (name) studentRoutes.set(stop.student_id, [...(studentRoutes.get(stop.student_id) ?? []), name]);
  }
  const avatars = await loadAvatars(supabase, 'students');
  const total = (students ?? []).filter((s) => s.active).length;

  return (
    <RoleShell role="admin" title={t('students.title')} wide end={error ? null : <span className="count-badge num">{total}</span>}>
      {error ? (
        <LoadError retryHref="/admin/students" />
      ) : (students ?? []).length === 0 ? (
        <Card>
          <EmptyState
            icon={<GraduationCap className="size-7" />}
            title={t('students.emptyTitle')}
            body={t('students.emptyBody')}
            action={
              <div className="flex flex-col items-center gap-2">
                <ButtonLink href="/admin/students/new" size="lg" icon={<Plus aria-hidden className="size-5" />}>
                  {t('students.add')}
                </ButtonLink>
                <ButtonLink href="/admin/students/import" variant="secondary" icon={<FileUp aria-hidden className="size-5" />}>
                  {t('students.import')}
                </ButtonLink>
              </div>
            }
          />
        </Card>
      ) : (
        <>
          <StudentList
            students={(students ?? []).map((s) => ({
              id: s.id,
              fullName: s.full_name,
              grade: s.grade,
              active: s.active,
              hasHome: s.home_lat !== null,
              // Owner 2026-12-12: old names in another script, or no Boy/Girl yet, need a fix.
              fix: !personNameOk(s.full_name) ? 'name' : !s.gender ? 'gender' : !isGrade(s.grade) ? 'grade' : null,
              parents: studentParents.get(s.id) ?? [],
              routes: studentRoutes.get(s.id) ?? [],
              avatar: avatars.get(s.id) ?? null,
            }))}
          />
          <ButtonLink href="/admin/students/import" variant="secondary" className="mt-3 self-start" icon={<FileUp aria-hidden className="size-5" />}>
            {t('students.import')}
          </ButtonLink>
        </>
      )}
    </RoleShell>
  );
}
