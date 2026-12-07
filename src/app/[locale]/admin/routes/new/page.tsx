import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { RoleShell } from '@/components/shell/RoleShell';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { loadAvatars } from '@/lib/avatars.server';
import { createServerSupabase } from '@/lib/supabase/server';
import { RouteForm } from '../RouteForm';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'routes' });
  return { title: t('add') };
}

export default async function NewRoutePage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  await requireRole(locale, 'admin');
  const t = await getTranslations();
  const supabase = await createServerSupabase();
  const [{ data: buses }, { data: drivers }, people] = await Promise.all([
    supabase.from('buses').select('id, plate').order('plate'),
    supabase.from('profiles').select('id, full_name').eq('role', 'driver').eq('active', true).order('full_name'),
    loadAvatars(supabase, 'profiles'),
  ]);

  return (
    <RoleShell role="admin" title={t('routes.add')} back={{ href: '/admin/routes', label: t('common.back') }}>
      <RouteForm buses={buses ?? []} drivers={(drivers ?? []).map((d) => ({ id: d.id, fullName: d.full_name, avatar: people.get(d.id) ?? null }))} />
    </RoleShell>
  );
}
