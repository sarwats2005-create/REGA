import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { Power, Route, UserPlus, Users } from 'lucide-react';
import { z } from 'zod';
import { RoleShell } from '@/components/shell/RoleShell';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card, CardHeader } from '@/components/ui/Card';
import { ConfirmButton } from '@/components/ui/ConfirmButton';
import { ListRow } from '@/components/ui/ListRow';
import { LoadError } from '@/components/ui/LoadError';
import { Notice } from '@/components/ui/Notice';
import { Pill } from '@/components/ui/Pill';
import { localeFromParams } from '@/i18n/params';
import { setStudentActive } from '@/lib/actions/students';
import { schoolMapCenter } from '@/lib/admin/map-center';
import { requireRole } from '@/lib/auth/roles';
import { formatPhone } from '@/lib/phone';
import { createServerSupabase } from '@/lib/supabase/server';
import { LocationLinkCard } from '../LocationLinkCard';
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
  const { profile } = await requireRole(locale, 'admin');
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

  const [{ data: links }, { data: stops }, center] = await Promise.all([
    supabase.from('parent_links').select('parent_id').eq('student_id', id),
    supabase.from('route_stops').select('route_id, stop_order').eq('student_id', id),
    schoolMapCenter(supabase, profile.school_id ?? ''),
  ]);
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
  const firstParentPhone = (parents ?? []).find((p) => p.active && p.phone)?.phone ?? undefined;

  return (
    <RoleShell role="admin" title={student.full_name} back={back}>
      {!student.active ? <Notice tone="warn">{t('students.offNotice')}</Notice> : null}

      <StudentForm
        student={{
          id: student.id,
          fullName: student.full_name,
          grade: student.grade,
          addressNote: student.address_note,
          home,
        }}
        fallbackCenter={center}
      />

      {student.active ? (
        <LocationLinkCard studentId={student.id} homeInfo={homeInfo} hasHome={Boolean(home)} parentPhone={firstParentPhone} />
      ) : null}

      <Card>
        <CardHeader icon={<Users className="size-5" />} tone="purple" title={t('students.parents')} hint={t('students.parentsHint')} />
        <div className="mt-4 flex flex-col gap-3">
          {(parents ?? []).length === 0 ? <p className="text-muted">{t('students.noParents')}</p> : null}
          {(parents ?? []).map((parent) => (
            <ListRow
              key={parent.id}
              href={`/admin/parents/${parent.id}`}
              icon={<Users className="size-5" />}
              tone="purple"
              muted={!parent.active}
              title={parent.full_name || t('parents.noName')}
              subtitle={parent.phone ? <bdi className="num">{formatPhone(parent.phone)}</bdi> : undefined}
              end={!parent.active ? <Pill>{t('common.off')}</Pill> : null}
            />
          ))}
          {student.active ? (
            <ButtonLink
              href={`/admin/parents/new?student=${student.id}`}
              variant="secondary"
              block
              icon={<UserPlus aria-hidden className="size-5" />}
            >
              {t('students.addParent')}
            </ButtonLink>
          ) : null}
        </div>
      </Card>

      <Card>
        <CardHeader icon={<Route className="size-5" />} tone="blue" title={t('students.routes')} hint={t('students.routesHint')} />
        <div className="mt-4 flex flex-col gap-3">
          {(routes ?? []).length === 0 ? <p className="text-muted">{t('students.noRoutes')}</p> : null}
          {(routes ?? []).map((route) => (
            <ListRow
              key={route.id}
              href={`/admin/routes/${route.id}`}
              icon={<Route className="size-5" />}
              tone="blue"
              muted={!route.active}
              title={route.name}
              subtitle={t(`routes.types.${route.type}`)}
            />
          ))}
        </div>
      </Card>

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
    </RoleShell>
  );
}
