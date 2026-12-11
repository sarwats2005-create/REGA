import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Plus, Users } from 'lucide-react';
import { RoleShell } from '@/components/shell/RoleShell';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card } from '@/components/ui/Card';
import { LoadError } from '@/components/ui/LoadError';
import { EmptyState } from '@/components/ui/States';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { loadAvatars } from '@/lib/avatars.server';
import { loadParentLogins } from '@/lib/invite.server';
import { formatPhone } from '@/lib/phone';
import { createServerSupabase } from '@/lib/supabase/server';
import { ParentList, type ParentChild } from './ParentList';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'parents' });
  return { title: t('title') };
}

export default async function ParentsPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  await requireRole(locale, 'admin');
  const t = await getTranslations();

  const supabase = await createServerSupabase();
  const [{ data: parents, error }, { data: links }, { data: students }] = await Promise.all([
    supabase.from('profiles').select('id, full_name, phone, active').eq('role', 'parent').order('full_name'),
    supabase.from('parent_links').select('parent_id, student_id'),
    supabase.from('students_admin').select('id, full_name'),
  ]);
  const [avatars, studentAvatars, logins] = await Promise.all([
    loadAvatars(supabase, 'profiles'),
    loadAvatars(supabase, 'students'),
    loadParentLogins(supabase),
  ]);
  const studentName = new Map((students ?? []).map((s) => [s.id, s.full_name]));
  const children = new Map<string, ParentChild[]>();
  for (const link of links ?? []) {
    const name = studentName.get(link.student_id);
    if (name === undefined) continue;
    const child = { id: link.student_id, name, avatar: studentAvatars.get(link.student_id) ?? null };
    children.set(link.parent_id, [...(children.get(link.parent_id) ?? []), child]);
  }

  return (
    <RoleShell
      role="admin"
      title={t('parents.title')}
      wide
      end={error ? null : <span className="count-badge num">{(parents ?? []).filter((p) => p.active).length}</span>}
    >
      {error ? (
        <LoadError retryHref="/admin/parents" />
      ) : (parents ?? []).length === 0 ? (
        <Card>
          <EmptyState
            icon={<Users className="size-7" />}
            tone="purple"
            title={t('parents.emptyTitle')}
            body={t('parents.emptyBody')}
            action={
              <ButtonLink href="/admin/parents/new" size="lg" icon={<Plus aria-hidden className="size-5" />}>
                {t('parents.add')}
              </ButtonLink>
            }
          />
        </Card>
      ) : (
        <ParentList
          parents={(parents ?? []).map((p) => ({
            id: p.id,
            fullName: p.full_name,
            phone: p.phone ? formatPhone(p.phone) : '',
            active: p.active,
            children: children.get(p.id) ?? [],
            avatar: avatars.get(p.id) ?? null,
            joined: Boolean(logins.get(p.id)?.joinedAt),
          }))}
        />
      )}
    </RoleShell>
  );
}
