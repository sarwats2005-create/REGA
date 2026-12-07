import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Power } from 'lucide-react';
import { z } from 'zod';
import { Avatar } from '@/components/admin/Avatar';
import { CallButton } from '@/components/admin/CallButton';
import { ProfileCard } from '@/components/admin/ProfileCard';
import { RoleShell } from '@/components/shell/RoleShell';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import { LoadError } from '@/components/ui/LoadError';
import { Notice } from '@/components/ui/Notice';
import { Pill } from '@/components/ui/Pill';
import { localeFromParams } from '@/i18n/params';
import { setParentActive } from '@/lib/actions/parents';
import { requireRole } from '@/lib/auth/roles';
import { loadAvatars } from '@/lib/avatars.server';
import { formatPhone } from '@/lib/phone';
import { createServerSupabase } from '@/lib/supabase/server';
import { ParentForm } from '../ParentForm';

type Params = Promise<{ locale: string; id: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'parents' });
  return { title: t('title') };
}

export default async function ParentPage({ params }: { params: Params }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  await requireRole(locale, 'admin');
  const { id } = await params;
  if (!z.guid().safeParse(id).success) notFound();
  const t = await getTranslations();
  const back = { href: '/admin/parents', label: t('common.back') };

  const supabase = await createServerSupabase();
  const [{ data: parent, error }, { data: links }, { data: students }] = await Promise.all([
    supabase.from('profiles').select('id, full_name, phone, active, role').eq('id', id).maybeSingle(),
    supabase.from('parent_links').select('student_id').eq('parent_id', id),
    supabase.from('students_admin').select('id, full_name, grade, active').order('full_name'),
  ]);
  if (error) {
    return (
      <RoleShell role="admin" title={t('parents.title')} back={back}>
        <LoadError retryHref={`/admin/parents/${id}`} />
      </RoleShell>
    );
  }
  if (!parent || parent.role !== 'parent') notFound();
  const linked = new Set((links ?? []).map((l) => l.student_id));
  const [studentAvatars, profileAvatars] = await Promise.all([loadAvatars(supabase, 'students'), loadAvatars(supabase, 'profiles')]);
  const childNames = (students ?? []).filter((s) => linked.has(s.id)).map((s) => s.full_name);

  return (
    <RoleShell role="admin" title={t('parents.details')} back={back}>
      {!parent.active ? <Notice tone="warn">{t('parents.offNotice')}</Notice> : null}
      <ProfileCard
        lead={<Avatar kind="parent" id={parent.id} avatar={profileAvatars.get(parent.id)} size="lg" />}
        title={parent.full_name || t('parents.noName')}
        subtitle={parent.phone ? <bdi className="num">{formatPhone(parent.phone)}</bdi> : undefined}
        pills={childNames.length ? <Pill>{childNames.join('، ')}</Pill> : <Pill tone="orange">{t('parents.noChildren')}</Pill>}
        end={
          parent.active && parent.phone ? (
            <CallButton phone={parent.phone} label={t('drivers.call', { name: parent.full_name || formatPhone(parent.phone) })} />
          ) : null
        }
      />
      <ParentForm
        parent={{
          id: parent.id,
          fullName: parent.full_name,
          phone: parent.phone ? formatPhone(parent.phone) : '',
          studentIds: [...linked],
        }}
        // Active children, plus any turned-off child still linked (so it can be unticked).
        students={(students ?? [])
          .filter((s) => s.active || linked.has(s.id))
          .map((s) => ({ id: s.id, fullName: s.full_name, grade: s.grade, avatar: studentAvatars.get(s.id) ?? null }))}
      />
      <ConfirmButton
        block
        variant="ghost"
        icon={<Power aria-hidden className="size-5" />}
        label={parent.active ? t('parents.turnOff') : t('parents.turnOn')}
        title={parent.active ? t('parents.turnOffTitle') : t('parents.turnOnTitle')}
        body={parent.active ? t('parents.turnOffBody') : t('parents.turnOnBody')}
        confirmLabel={parent.active ? t('common.turnOff') : t('common.turnOn')}
        confirmVariant={parent.active ? 'danger' : 'ok'}
        action={setParentActive.bind(null, parent.id, !parent.active)}
      />
    </RoleShell>
  );
}
