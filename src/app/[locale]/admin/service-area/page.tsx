import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { RoleShell } from '@/components/shell/RoleShell';
import { LoadError } from '@/components/ui/LoadError';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { createServerSupabase } from '@/lib/supabase/server';
import { ServiceAreaForm } from './ServiceAreaForm';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'area' });
  return { title: t('title') };
}

/** School admin: the circle the school's buses serve (migration 0022). Parents can only set a home inside it. */
export default async function ServiceAreaPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  await requireRole(locale, 'admin');
  const t = await getTranslations();
  const supabase = await createServerSupabase();
  const [{ data: areaRows, error }, { data: homeRows }] = await Promise.all([
    supabase.rpc('school_service_area'),
    supabase.from('students_admin').select('home_lat, home_lng').eq('active', true).not('home_lat', 'is', null),
  ]);
  const area = areaRows?.[0];
  const homes = (homeRows ?? []).flatMap((h) => (h.home_lat !== null && h.home_lng !== null ? [{ lat: h.home_lat, lng: h.home_lng }] : []));

  return (
    <RoleShell role="admin" title={t('area.title')} back={{ href: '/admin', label: t('common.back') }} wide>
      {error || !area ? (
        <LoadError retryHref="/admin/service-area" />
      ) : (
        <ServiceAreaForm initial={{ lat: area.lat, lng: area.lng, radiusM: area.radius_m }} homes={homes} />
      )}
    </RoleShell>
  );
}
