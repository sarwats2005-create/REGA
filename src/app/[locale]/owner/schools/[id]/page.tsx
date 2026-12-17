import { PairDevices, type DeviceRow } from '../../tracker/PairDevices';
import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { z } from 'zod';
import { RoleShell } from '@/components/shell/RoleShell';
import { Card } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/States';
import { localeFromParams } from '@/i18n/params';
import { isLocale } from '@/i18n/routing';
import { requireRole } from '@/lib/auth/roles';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { createServerSupabase } from '@/lib/supabase/server';
import { SchoolAdmins, type AdminRow } from '../SchoolAdmins';
import { SchoolForm } from '../SchoolForm';

type Params = Promise<{ locale: string; id: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'owner' });
  return { title: t('schoolDetails') };
}

export default async function SchoolPage({ params }: { params: Params }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  await requireRole(locale, 'owner');
  const { id } = await params;
  if (!z.guid().safeParse(id).success) notFound();
  const t = await getTranslations();
  const back = { href: '/owner', label: t('common.back') };

  const supabase = await createServerSupabase();
  const { data: school, error } = await supabase.from('school_overview').select('*').eq('id', id).maybeSingle();
  if (error) {
    return (
      <RoleShell role="owner" title={t('owner.schoolDetails')} back={back}>
        <Card>
          <ErrorState title={t('common.errorTitle')} body={t('common.errorBody')} />
        </Card>
      </RoleShell>
    );
  }
  if (!school) notFound();

  const { data: profiles } = await supabase
    .from('profiles')
    .select('id, full_name, active')
    .eq('school_id', id)
    .eq('role', 'admin')
    .order('created_at');
  // Emails live in the login system, not in profiles. Owner only (checked above).
  const admin = createAdminSupabase();
  const admins: AdminRow[] = await Promise.all(
    (profiles ?? []).map(async (p) => {
      const { data } = await admin.auth.admin.getUserById(p.id);
      return { id: p.id, fullName: p.full_name, email: data.user?.email ?? '', active: p.active };
    }),
  );

  const devices = await supabase.rpc('owner_fleet_devices', {p_school: school.id});
  const stats = [
    { label: t('owner.statBuses'), value: t('owner.busesUsed', { count: school.bus_count, limit: school.bus_limit }) },
    { label: t('owner.statStudents'), value: String(school.student_count) },
    { label: t('owner.statDrivers'), value: String(school.driver_count) },
    { label: t('owner.statRoutes'), value: String(school.route_count) },
  ];

  return (
    <RoleShell role="owner" title={school.name} back={back}>
      <section className="grid grid-cols-2 gap-3" aria-label={t('owner.statsLabel')}>
        {stats.map((stat) => (
          <div key={stat.label} className="surface p-4">
            <p className="text-sm text-muted">{stat.label}</p>
            <p className="num text-xl font-bold">{stat.value}</p>
          </div>
        ))}
      </section>
      <SchoolForm
        school={{
          id: school.id,
          name: school.name,
          city: school.city,
          plan: school.plan,
          busLimit: school.bus_limit,
          active: school.active,
          defaultLocale: isLocale(school.default_locale) ? school.default_locale : 'ckb',
        }}
      />
      <PairDevices school={school.id} devices={devices.data as unknown as DeviceRow[] | null}/>
      <SchoolAdmins schoolId={school.id} admins={admins} />
    </RoleShell>
  );
}
