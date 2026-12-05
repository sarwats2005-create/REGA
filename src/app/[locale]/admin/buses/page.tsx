import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { RoleShell } from '@/components/shell/RoleShell';
import { LoadError } from '@/components/ui/LoadError';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { createServerSupabase } from '@/lib/supabase/server';
import { BusManager } from './BusManager';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'buses' });
  return { title: t('title') };
}

export default async function BusesPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  const { profile } = await requireRole(locale, 'admin');
  const t = await getTranslations();

  const supabase = await createServerSupabase();
  const [{ data: buses, error }, { data: routes }, { data: school }] = await Promise.all([
    supabase.from('buses').select('id, plate, seats').order('plate'),
    supabase.from('routes').select('bus_id').eq('active', true),
    supabase.from('schools').select('bus_limit').eq('id', profile.school_id ?? '').maybeSingle(),
  ]);
  const routeCount = new Map<string, number>();
  for (const route of routes ?? []) {
    if (route.bus_id) routeCount.set(route.bus_id, (routeCount.get(route.bus_id) ?? 0) + 1);
  }

  return (
    <RoleShell role="admin" title={t('buses.title')} back={{ href: '/admin', label: t('common.back') }}>
      {error ? (
        <LoadError retryHref="/admin/buses" />
      ) : (
        <BusManager
          limit={school?.bus_limit ?? 0}
          buses={(buses ?? []).map((b) => ({ id: b.id, plate: b.plate, seats: b.seats, routes: routeCount.get(b.id) ?? 0 }))}
        />
      )}
    </RoleShell>
  );
}
