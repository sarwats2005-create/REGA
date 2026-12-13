import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { House, Power, Route, UserPlus, Users } from 'lucide-react';
import { HomeView } from '@/components/map/HomeView';
import { z } from 'zod';
import { Avatar } from '@/components/admin/Avatar';
import { CallButton } from '@/components/admin/CallButton';
import { ProfileCard } from '@/components/admin/ProfileCard';
import { RowLink } from '@/components/admin/RowLink';
import { SectionCard } from '@/components/admin/SectionCard';
import { AvatarPicker } from '@/components/avatar/AvatarPicker';
import { RoleShell } from '@/components/shell/RoleShell';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import { LoadError } from '@/components/ui/LoadError';
import { Notice } from '@/components/ui/Notice';
import { Pill } from '@/components/ui/Pill';
import { Link } from '@/i18n/navigation';
import { localeFromParams } from '@/i18n/params';
import { setStudentActive } from '@/lib/actions/students';
import { requireRole } from '@/lib/auth/roles';
import { loadAvatars } from '@/lib/avatars.server';
import { formatPhone } from '@/lib/phone';
import { createServerSupabase } from '@/lib/supabase/server';
import { gradeText, isGrade } from '@/lib/grades';
import { personNameOk } from '@/lib/names';
import { ChangeParentButton } from '../ChangeParentButton';
import { StudentForm } from '../StudentForm';

type Params = Promise<{ locale: string; id: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'students' });
  return { title: t('title') };
}

export default async function StudentPage({ params }: { params: Params }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  await requireRole(locale, 'admin');
  const { id } = await params;
  if (!z.guid().safeParse(id).success) notFound();
  const t = await getTranslations();
  const format = await getFormatter();
  const back = { href: '/admin/students', label: t('common.back') };

  const supabase = await createServerSupabase();
  const { data: student, error } = await supabase.from('students_admin').select('*').eq('id', id).maybeSingle();
  if (error) {
    return (
      <RoleShell role="admin" title={t('students.title')} back={back}>
        <LoadError retryHref={`/admin/students/${id}`} />
      </RoleShell>
    );
  }
  if (!student) notFound();

  const [{ data: links }, { data: stops }, { data: schoolParents }, { data: areaRows }] = await Promise.all([
    supabase.from('parent_links').select('parent_id').eq('student_id', id),
    supabase.from('route_stops').select('route_id, stop_order').eq('student_id', id),
    // For "Change parent": every active parent of this school (RLS shows only this school).
    supabase.from('profiles').select('id, full_name, phone').eq('role', 'parent').eq('active', true).order('full_name'),
    supabase.rpc('school_service_area'),
  ]);
  const areaRow = areaRows?.[0];
  const area = areaRow ? { lat: areaRow.lat, lng: areaRow.lng, radiusM: areaRow.radius_m } : null;
  const parentIds = (links ?? []).map((l) => l.parent_id);
  const routeIds = (stops ?? []).map((s) => s.route_id);
  const [{ data: parents }, { data: routes }] = await Promise.all([
    parentIds.length
      ? supabase.from('profiles').select('id, full_name, phone, active').in('id', parentIds).order('full_name')
      : Promise.resolve({ data: [] as { id: string; full_name: string; phone: string | null; active: boolean }[] }),
    routeIds.length
      ? supabase.from('routes').select('id, name, type, active').in('id', routeIds).order('name')
      : Promise.resolve({ data: [] as { id: string; name: string; type: 'morning' | 'afternoon'; active: boolean }[] }),
  ]);

  const home = student.home_lat !== null && student.home_lng !== null ? { lat: student.home_lat, lng: student.home_lng } : null;
  const homeInfo =
    home && student.home_set_at
      ? t(student.home_set_by === 'parent' ? 'students.homeByParent' : 'students.homeByAdmin', {
          date: format.dateTime(new Date(student.home_set_at), { dateStyle: 'medium' }),
        })
      : null;

  const { data: avatarRow } = await supabase.from('students').select('avatar').eq('id', id).maybeSingle();
  const parentAvatars = parentIds.length ? await loadAvatars(supabase, 'profiles') : new Map<string, string | null>();
  const activeRoutes = (routes ?? []).filter((r) => r.active);
  const subtitle = [isGrade(student.grade) ? gradeText(t, student.grade) : null, activeRoutes[0]?.name ?? t('students.noRoute')]
    .filter(Boolean)
    .join(' · ');

  return (
    <RoleShell role="admin" title={student.full_name} back={back} wide>
      {!student.active ? <Notice tone="warn">{t('students.offNotice')}</Notice> : null}

      <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)]">
        <div className="flex flex-col gap-4">
          <ProfileCard
            lead={<AvatarPicker kind="student" id={student.id} avatar={avatarRow?.avatar ?? null} studentId={student.id} />}
            title={student.full_name}
            subtitle={subtitle}
            pills={
              <>
                {home ? <Pill tone="green">{t('students.homeSet')}</Pill> : <Pill tone="orange">{t('students.noHome')}</Pill>}
                <Pill tone={(parents ?? []).length ? 'gray' : 'orange'}>{t('students.parentsCount', { count: (parents ?? []).length })}</Pill>
                {!student.gender ? <Pill tone="orange">{t('students.genderMissing')}</Pill> : null}
                {!isGrade(student.grade) ? <Pill tone="orange">{t('students.gradeMissing')}</Pill> : null}
                {!personNameOk(student.full_name) ? <Pill tone="orange">{t('common.fixName')}</Pill> : null}
              </>
            }
          />
          <StudentForm
            student={{
              id: student.id,
              fullName: student.full_name,
              grade: student.grade,
              gender: student.gender,
              addressNote: student.address_note,
            }}
          />
          {/* Owner rule 2026-12-13: the admin only LOOKS at the home; the parent sets it with their phone. */}
          <SectionCard icon={<House className="size-4" />} title={t('students.home')} hint={t('students.homeViewHint')}>
            {home ? <HomeView home={home} area={area} /> : null}
            <p className={home ? 'mt-3 text-sm text-muted' : 'text-muted'}>{homeInfo ?? t(home ? 'students.homeSet' : 'students.homeWaiting')}</p>
          </SectionCard>
        </div>

        <div className="flex flex-col gap-4">
          <SectionCard icon={<Users className="size-4" />} title={t('students.parents')} hint={t('students.parentsHint')}>
            {(parents ?? []).length === 0 ? <p className="text-muted">{t('students.noParents')}</p> : null}
            <ul className="rows-in-card">
              {(parents ?? []).map((parent) => (
                <li key={parent.id} className="flex items-center gap-2">
                  <div className="min-w-0 flex-1">
                    <RowLink
                      href={`/admin/parents/${parent.id}`}
                      lead={<Avatar kind="parent" id={parent.id} avatar={parentAvatars.get(parent.id)} size="sm" />}
                      title={parent.full_name || t('parents.noName')}
                      subtitle={parent.phone ? <bdi className="num">{formatPhone(parent.phone)}</bdi> : undefined}
                      end={!parent.active ? <Pill>{t('common.off')}</Pill> : null}
                      muted={!parent.active}
                      arrow={!(parent.active && parent.phone)}
                    />
                  </div>
                  {parent.active && parent.phone ? (
                    <CallButton phone={parent.phone} label={t('drivers.call', { name: parent.full_name || formatPhone(parent.phone) })} />
                  ) : null}
                </li>
              ))}
            </ul>
            {student.active ? (
              <ChangeParentButton
                studentId={student.id}
                currentParentId={parentIds[0] ?? null}
                parents={(schoolParents ?? []).map((p) => ({ id: p.id, fullName: p.full_name, phone: p.phone }))}
              />
            ) : null}
            {student.active && parentIds.length === 0 ? (
              <Link href={`/admin/parents/new?student=${student.id}`} className="add-row">
                <UserPlus aria-hidden className="size-5" />
                {t('students.addParent')}
              </Link>
            ) : null}
          </SectionCard>

          <SectionCard icon={<Route className="size-4" />} title={t('students.routes')} hint={t('students.routesHint')}>
            {(routes ?? []).length === 0 ? <p className="text-muted">{t('students.noRoutes')}</p> : null}
            <ul className="rows-in-card">
              {(routes ?? []).map((route) => (
                <li key={route.id}>
                  <RowLink
                    href={`/admin/routes/${route.id}`}
                    lead={
                      <span className="icon-tile sm soft-tile" aria-hidden>
                        <Route className="size-4" />
                      </span>
                    }
                    title={route.name}
                    subtitle={t(`routes.types.${route.type}`)}
                    muted={!route.active}
                  />
                </li>
              ))}
            </ul>
          </SectionCard>


          <ConfirmButton
            block
            variant="ghost"
            icon={<Power aria-hidden className="size-5" />}
            label={student.active ? t('students.turnOff') : t('students.turnOn')}
            title={student.active ? t('students.turnOffTitle') : t('students.turnOnTitle')}
            body={student.active ? t('students.turnOffBody') : t('students.turnOnBody')}
            confirmLabel={student.active ? t('common.turnOff') : t('common.turnOn')}
            confirmVariant={student.active ? 'danger' : 'ok'}
            action={setStudentActive.bind(null, student.id, !student.active)}
          />
        </div>
      </div>
    </RoleShell>
  );
}
