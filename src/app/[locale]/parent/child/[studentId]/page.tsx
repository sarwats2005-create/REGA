import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { z } from 'zod';
import { AppShell } from '@/components/shell/AppShell';
import { LoadError } from '@/components/ui/LoadError';
import { redirect } from '@/i18n/navigation';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { ERBIL } from '@/lib/map/cities';
import { baghdadClock, childDay, groupChildren, liveFromRow } from '@/lib/parent/status';
import { createServerSupabase } from '@/lib/supabase/server';
import { ChildLive } from './ChildLive';

type Params = Promise<{ locale: string; studentId: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'parent' });
  return { title: t('title') };
}

/**
 * Live map for ONE own child: own home pin + the bus while a trip runs on the child's route.
 * parent_child_live refuses anyone else's child, so a changed address shows "not found".
 */
export default async function ChildPage({ params }: { params: Params }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  const { profile } = await requireRole(locale, 'parent');
  if (!profile.consent_at) return redirect({ href: '/parent/consent', locale });
  const { studentId } = await params;
  if (!z.guid().safeParse(studentId).success) notFound();
  const t = await getTranslations();
  const back = { href: '/parent', label: t('common.back') };

  const supabase = await createServerSupabase();
  const [{ data: rows, error }, { data: live, error: liveError }, { data: placeRows }] = await Promise.all([
    supabase.rpc('parent_children'),
    supabase.rpc('parent_child_live', { p_student_id: studentId }),
    supabase.rpc('school_place'),
  ]);
  if (error) {
    return (
      <AppShell title={t('parent.title')} back={back}>
        <LoadError retryHref={`/parent/child/${studentId}`} />
      </AppShell>
    );
  }
  const child = groupChildren(rows ?? []).find((c) => c.id === studentId);
  if (!child) notFound();
  if (liveError) {
    return (
      <AppShell title={child.name} back={back}>
        <LoadError retryHref={`/parent/child/${studentId}`} />
      </AppShell>
    );
  }

  const state = liveFromRow(live?.[0]);
  const day = childDay(child.routes, baghdadClock());
  const tripRoute = child.routes.find((r) => r.tripId !== null && r.tripId === state.tripId);

  return (
    <AppShell title={child.name} back={back}>
      {/* A new trip (or the end of one) loads the screen again with fresh data. */}
      <ChildLive
        key={state.tripId ?? 'no-trip'}
        studentId={studentId}
        initial={state}
        routeName={tripRoute?.routeName ?? day.route?.routeName ?? null}
        today={day.status}
        next={day.next}
        fallbackCenter={ERBIL}
        school={placeRows?.[0] ?? null}
      />
    </AppShell>
  );
}
