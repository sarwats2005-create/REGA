import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Building2, CircleCheck, Plus, School } from 'lucide-react';
import { LanguageSwitcher } from '@/components/shell/LanguageSwitcher';
import { RoleShell } from '@/components/shell/RoleShell';
import { TempPasswordNotice } from '@/components/shell/TempPasswordNotice';
import { WelcomeHero } from '@/components/shell/WelcomeHero';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card } from '@/components/ui/Card';
import { EmptyState, ErrorState } from '@/components/ui/States';
import { localeFromParams } from '@/i18n/params';
import { getSession } from '@/lib/auth/profile';
import { requireRole } from '@/lib/auth/roles';
import { createServerSupabase } from '@/lib/supabase/server';
import { SchoolList } from './SchoolList';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'owner' });
  return { title: t('title') };
}

/** Platform owner home: every school, its buses (what the school pays for) and a button to add a school. */
export default async function OwnerHome({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  const { profile } = await requireRole(locale, 'owner');
  const { tempPassword } = await getSession();
  const t = await getTranslations();

  const supabase = await createServerSupabase();
  const [{ data: schools, error }, { data: days }] = await Promise.all([
    supabase.from('school_overview').select('id, name, city, bus_limit, bus_count, student_count, active').order('name'),
    // Two trips a day: every route of every school today; "completed" = morning and afternoon finished.
    supabase.rpc('route_day_status'),
  ]);
  const schoolDay = (days ?? []).filter((d) => !d.day_off);
  const routesDone = schoolDay.filter((d) => d.completed).length;
  const list = schools ?? [];
  const buses = list.filter((s) => s.active).reduce((sum, s) => sum + s.bus_count, 0);

  return (
    <RoleShell role="owner" title={t('owner.title')} end={<LanguageSwitcher saveToProfile />}>
      <WelcomeHero
        icon={<Building2 className="size-7" />}
        title={profile.full_name ? t('home.welcome', { name: profile.full_name }) : t('home.welcomeNoName')}
        subtitle={t('owner.summary', { schools: list.length, buses })}
      />
      {tempPassword ? <TempPasswordNotice /> : null}
      {schoolDay.length > 0 ? (
        <p className="surface flex items-center gap-3 p-4">
          <CircleCheck aria-hidden className="size-5 flex-none text-ok" />
          <span className="num">{t('owner.routesDoneToday', { done: routesDone, total: schoolDay.length })}</span>
        </p>
      ) : null}
      <ButtonLink href="/owner/tracker" variant="secondary" block>{t('tracker.title')}</ButtonLink>
      <ButtonLink href="/owner/schools/new" size="lg" block icon={<Plus aria-hidden className="size-5" />}>
        {t('owner.addSchool')}
      </ButtonLink>
      {error ? (
        <Card>
          <ErrorState title={t('common.errorTitle')} body={t('common.errorBody')} />
        </Card>
      ) : list.length === 0 ? (
        <Card>
          <EmptyState icon={<School className="size-7" />} title={t('owner.emptyTitle')} body={t('owner.emptyBody')} />
        </Card>
      ) : (
        <SchoolList schools={list} />
      )}
    </RoleShell>
  );
}
