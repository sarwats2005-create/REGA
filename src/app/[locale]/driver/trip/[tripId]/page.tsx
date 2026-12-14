import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { CalendarX } from 'lucide-react';
import { z } from 'zod';
import { AppShell } from '@/components/shell/AppShell';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card } from '@/components/ui/Card';
import { LoadError } from '@/components/ui/LoadError';
import { EmptyState } from '@/components/ui/States';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { ERBIL } from '@/lib/map/cities';
import { createServerSupabase } from '@/lib/supabase/server';
import { DriverTrip } from './DriverTrip';

type Params = Promise<{ locale: string; tripId: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'driver' });
  return { title: t('tripTitle') };
}

/** One trip, stop by stop. Homes come only from driver_trip_stops (own route, today only). */
export default async function TripPage({ params }: { params: Params }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  await requireRole(locale, 'driver');
  const { tripId } = await params;
  if (!z.guid().safeParse(tripId).success) notFound();
  const t = await getTranslations();
  const back = { href: '/driver', label: t('common.back') };

  const supabase = await createServerSupabase();
  const [{ data: routes, error }, { data: stops, error: stopsError }, { data: trip }, { data: placeRows }] = await Promise.all([
    supabase.rpc('driver_today_routes'),
    supabase.rpc('driver_trip_stops', { p_trip_id: tripId }),
    // The driver may read their own route's trip (RLS): did they accept a new stop order?
    supabase.from('trips').select('stop_order_saved_s').eq('id', tripId).not('stop_order', 'is', null).maybeSingle(),
    supabase.rpc('school_place'),
  ]);
  const route = (routes ?? []).find((r) => r.trip_id === tripId);

  if (error || stopsError) {
    return (
      <AppShell title={t('driver.tripTitle')} back={back}>
        <LoadError retryHref={`/driver/trip/${tripId}`} />
      </AppShell>
    );
  }
  if (!route) {
    return (
      <AppShell title={t('driver.tripTitle')} back={back}>
        <Card>
          <EmptyState
            icon={<CalendarX className="size-7" />}
            tone="gray"
            title={t('driver.tripNotFound')}
            body={t('driver.tripNotFoundBody')}
            action={
              <ButtonLink href="/driver" size="driver" block>
                {t('driver.backToday')}
              </ButtonLink>
            }
          />
        </Card>
      </AppShell>
    );
  }

  const list = (stops ?? []).map((s) => ({
    studentId: s.student_id,
    name: s.full_name,
    note: s.address_note,
    order: s.stop_order,
    lat: s.lat,
    lng: s.lng,
    last: s.last_event,
  }));
  const first = list.find((s) => s.lat !== null && s.lng !== null);

  return (
    <AppShell title={route.route_name} back={back}>
      <DriverTrip
        tripId={tripId}
        routeType={route.route_type}
        finished={route.trip_status === 'finished'}
        stops={list}
        orderSavedSeconds={trip ? (trip.stop_order_saved_s ?? 0) : null}
        school={placeRows?.[0] ?? null}
        fallbackCenter={first && first.lat !== null && first.lng !== null ? { lat: first.lat, lng: first.lng } : ERBIL}
      />
    </AppShell>
  );
}
