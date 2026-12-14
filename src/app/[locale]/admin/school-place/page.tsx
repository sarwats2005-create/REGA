import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { RoleShell } from '@/components/shell/RoleShell';
import { LoadError } from '@/components/ui/LoadError';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { createServerSupabase } from '@/lib/supabase/server';
import { SchoolPlaceForm } from './SchoolPlaceForm';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'schoolPlace' });
  return { title: t('title') };
}

/** School admin: where the school is (migration 0025). Must be inside the service circle; shown on every map. */
export default async function SchoolPlacePage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  await requireRole(locale, 'admin');
  const t = await getTranslations();
  const supabase = await createServerSupabase();
  const [{ data: areaRows, error }, { data: placeRows, error: placeError }] = await Promise.all([
    supabase.rpc('school_service_area'),
    supabase.rpc('school_place'),
  ]);
  const area = areaRows?.[0];
  const place = placeRows?.[0] ?? null;

  return (
    <RoleShell role="admin" title={t('schoolPlace.title')} back={{ href: '/admin', label: t('common.back') }} wide>
      {error || placeError || !area ? (
        <LoadError retryHref="/admin/school-place" />
      ) : (
        <SchoolPlaceForm
          area={{ lat: area.lat, lng: area.lng, radiusM: area.radius_m }}
          initial={place ? { lat: place.lat, lng: place.lng } : null}
        />
      )}
    </RoleShell>
  );
}
