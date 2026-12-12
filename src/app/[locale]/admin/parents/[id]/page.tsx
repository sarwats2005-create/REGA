import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { GraduationCap, Power } from 'lucide-react';
import { z } from 'zod';
import { Avatar } from '@/components/admin/Avatar';
import { CallButton } from '@/components/admin/CallButton';
import { InviteBox } from '@/components/admin/InviteBox';
import { ProfileCard } from '@/components/admin/ProfileCard';
import { RowLink } from '@/components/admin/RowLink';
import { SectionCard } from '@/components/admin/SectionCard';
import { PlusSign } from '@/components/icons/animated';
import { RoleShell } from '@/components/shell/RoleShell';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import { LoadError } from '@/components/ui/LoadError';
import { Notice } from '@/components/ui/Notice';
import { Pill } from '@/components/ui/Pill';
import { Link } from '@/i18n/navigation';
import { localeFromParams } from '@/i18n/params';
import { setParentActive } from '@/lib/actions/parents';
import { requireRole } from '@/lib/auth/roles';
import { loadAvatars } from '@/lib/avatars.server';
import { loadInvitedAt } from '@/lib/invite.server';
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
  const [{ data: parent, error }, { data: links }, { data: students }, { data: loginLinks }] = await Promise.all([
    supabase.from('profiles').select('id, full_name, phone, active, role, pin_set_at, last_login_at').eq('id', id).maybeSingle(),
    supabase.from('parent_links').select('student_id, parent_id'),
    supabase.from('students_admin').select('id, full_name, grade, active, home_lat').order('full_name'),
    supabase.from('login_links').select('opened_at, used_at').eq('parent_id', id).order('created_at', { ascending: false }).limit(1),
  ]);
  if (error) {
    return (
      <RoleShell role="admin" title={t('parents.title')} back={back}>
        <LoadError retryHref={`/admin/parents/${id}`} />
      </RoleShell>
    );
  }
  if (!parent || parent.role !== 'parent') notFound();
  const linked = new Set((links ?? []).filter((l) => l.parent_id === id).map((l) => l.student_id));
  // One parent per child (owner 2026-12-12): a child of another parent is not offered here.
  const hasOtherParent = new Set((links ?? []).filter((l) => l.parent_id !== id).map((l) => l.student_id));
  const [studentAvatars, profileAvatars] = await Promise.all([loadAvatars(supabase, 'students'), loadAvatars(supabase, 'profiles')]);
  const kids = (students ?? []).filter((s) => linked.has(s.id));
  // Each child's first active route name, for the line under the name.
  const [{ data: stops }, { data: routes }] = kids.length
    ? await Promise.all([
        supabase
          .from('route_stops')
          .select('student_id, route_id')
          .in(
            'student_id',
            kids.map((k) => k.id),
          ),
        supabase.from('routes').select('id, name').eq('active', true).order('start_time'),
      ])
    : [{ data: [] }, { data: [] }];
  // Login status for the school (Phase B): joined (PIN set) · link opened · last login.
  const format = await getFormatter();
  const when = (iso: string) => format.dateTime(new Date(iso), { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Baghdad' });
  const lastLink = loginLinks?.[0];
  const loginStatus = [
    parent.pin_set_at
      ? t('invite.statusJoined', { date: when(parent.pin_set_at) })
      : lastLink?.opened_at
        ? t('invite.statusOpened', { date: when(lastLink.opened_at) })
        : t('invite.statusNotJoined'),
    ...(parent.last_login_at ? [t('invite.statusLastLogin', { date: format.dateTime(new Date(parent.last_login_at), { dateStyle: 'medium', timeZone: 'Asia/Baghdad' }) })] : []),
  ];
  const routeName = new Map((routes ?? []).map((r) => [r.id, r.name]));
  const routeOf = new Map<string, string>();
  for (const stop of stops ?? []) {
    const name = routeName.get(stop.route_id);
    if (name && !routeOf.has(stop.student_id)) routeOf.set(stop.student_id, name);
  }

  return (
    <RoleShell role="admin" title={t('parents.details')} back={back}>
      {!parent.active ? <Notice tone="warn">{t('parents.offNotice')}</Notice> : null}
      <ProfileCard
        lead={<Avatar kind="parent" id={parent.id} avatar={profileAvatars.get(parent.id)} size="lg" />}
        title={parent.full_name || t('parents.noName')}
        subtitle={parent.phone ? <bdi className="num">{formatPhone(parent.phone)}</bdi> : undefined}
        pills={kids.length ? <Pill>{t('parents.childrenCount', { count: kids.length })}</Pill> : <Pill tone="orange">{t('parents.noChildren')}</Pill>}
        end={
          parent.active && parent.phone ? (
            <CallButton phone={parent.phone} label={t('drivers.call', { name: parent.full_name || formatPhone(parent.phone) })} />
          ) : null
        }
      />
      <SectionCard
        icon={<GraduationCap className="size-4" />}
        title={t('parents.children')}
        action={<span className="count-badge num">{kids.length}</span>}
      >
        {kids.length === 0 ? <p className="text-muted">{t('parents.noChildren')}</p> : null}
        <ul className="rows-in-card">
          {kids.map((kid) => (
            <li key={kid.id}>
              <RowLink
                href={`/admin/students/${kid.id}`}
                lead={<Avatar kind="student" id={kid.id} avatar={studentAvatars.get(kid.id)} size="sm" />}
                title={kid.full_name}
                subtitle={
                  <>
                    {kid.grade ? `${t('students.gradeShort', { grade: kid.grade })} · ` : null}
                    {kid.home_lat === null ? (
                      <span className="text-warn">{t('students.noHome')}</span>
                    ) : (
                      (routeOf.get(kid.id) ?? t('students.noRoute'))
                    )}
                  </>
                }
                end={!kid.active ? <Pill>{t('common.off')}</Pill> : null}
                muted={!kid.active}
              />
            </li>
          ))}
        </ul>
        {parent.active ? (
          <Link href={`/admin/students/new?parent=${parent.id}`} className="add-row">
            <PlusSign aria-hidden size={20} />
            {kids.length ? t('parents.addChild') : t('parents.addFirstChild')}
          </Link>
        ) : null}
      </SectionCard>
      {parent.active && parent.phone ? (
        <InviteBox
          kind="parent"
          profileId={parent.id}
          name={parent.full_name}
          phone={parent.phone}
          invitedAt={await loadInvitedAt(supabase, parent.id)}
          status={loginStatus}
        />
      ) : null}
      <ParentForm
        parent={{
          id: parent.id,
          fullName: parent.full_name,
          phone: parent.phone ? formatPhone(parent.phone) : '',
          studentIds: [...linked],
        }}
        // Active children, plus any turned-off child still linked (so it can be unticked).
        students={(students ?? [])
          .filter((s) => (s.active || linked.has(s.id)) && !hasOtherParent.has(s.id))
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
