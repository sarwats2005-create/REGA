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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function NewStudentPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ parent?: string | string[] }>;
}) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  const { profile } = await requireRole(locale, 'admin');
  const t = await getTranslations();
  const supabase = await createServerSupabase();
  const query = await searchParams;
  const parentParam = typeof query.parent === 'string' && UUID.test(query.parent) ? query.parent : null;
  const [{ data: parentRows }, { data: links }] = await Promise.all([
    supabase.from('profiles').select('id, full_name, phone, avatar').eq('role', 'parent').eq('active', true).order('full_name'),
    supabase.from('parent_links').select('parent_id'),
  ]);
  const childCount = new Map<string, number>();
  for (const link of links ?? []) childCount.set(link.parent_id, (childCount.get(link.parent_id) ?? 0) + 1);
  const parents = (parentRows ?? []).map((p) => ({
    id: p.id,
    fullName: p.full_name ?? '',
    phone: p.phone,
    avatar: p.avatar,
    children: childCount.get(p.id) ?? 0,
  }));
  const center = await schoolMapCenter(supabase, profile.school_id ?? '');

  return (
    <RoleShell
      role="admin"
      title={t('students.add')}
      back={{ href: parentParam ? `/admin/parents/${parentParam}` : '/admin/students', label: t('common.back') }}
    >
      <StudentForm fallbackCenter={center} parents={parents} presetParentId={parentParam} />
    </RoleShell>
  );
}
