import { SchoolRun } from '@/components/shell/SchoolRun';
import type { TripEventType } from '@/types/database';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ChevronRight, Clock, Map as MapIcon, Navigation, UserRound, Users } from 'lucide-react';
import { TripSteps, stepIndex } from '@/components/parent/TripSteps';
import { AppShell } from '@/components/shell/AppShell';
import { AutoRefresh } from '@/components/shell/AutoRefresh';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card } from '@/components/ui/Card';
import { LoadError } from '@/components/ui/LoadError';
import { Pill } from '@/components/ui/Pill';
import { EmptyState } from '@/components/ui/States';
import { Link, redirect } from '@/i18n/navigation';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { baghdadClock, busVisible, childDay, groupChildren, liveFromRow, STATUS_TONE, type ChildDay } from '@/lib/parent/status';
import { createServerSupabase } from '@/lib/supabase/server';
import { PushAlerts } from './PushAlerts';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'parent' });
  return { title: t('title') };
}

/** Two letters for the child's round badge (no photo: we never store children's pictures). */
function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  const first = parts[0] ?? '';
  const last = parts.length > 1 ? (parts.at(-1) ?? '') : '';
  return (Array.from(first)[0] ?? '') + (last ? (/\d/.test(last) ? last : (Array.from(last)[0] ?? '')) : '');
}

/** Whole minutes from now until a time (ms), never below 0. Read on the server for each page load. */
function minutesUntil(at: number): number {
  return Math.max(0, Math.round((at - Date.now()) / 60_000));
}

interface Focus {
  id: string;
  name: string;
  day: ChildDay;
  /** Minutes until the bus reaches the home (only while it is still coming). */
  minutes: number | null;
  lastEvent: TripEventType | null;
}

/**
 * Parent home. On top, ONE big card for the child whose trip matters now (live minutes while the
 * bus comes, else the next trip time). Under it, the list of all own children (always, even one).
 * Data: parent_children (own children only) and parent_child_live for the running child.
 */
export default async function ParentHome({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  const { profile } = await requireRole(locale, 'parent');
  if (!profile.consent_at) return redirect({ href: '/parent/consent', locale });
  const t = await getTranslations();

  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc('parent_children');
  const now = baghdadClock();
  const children = groupChildren(data ?? []).map((child) => ({ ...child, day: childDay(child.routes, now) }));

  // Owner rule 2026-12-13: no home pin yet (the join link was closed early) → set it first.
  if (!error && children.length > 0) {
    const { data: home } = await supabase.rpc('parent_home');
    if ((home ?? []).length === 0) return redirect({ href: '/parent/home', locale });
  }

  // The child to put on top: a running trip first, else the soonest next trip, else the first child.
  const pick =
    children.find((c) => c.day.running) ??
    [...children].filter((c) => c.day.next).sort((a, b) => Number(b.day.next?.today) - Number(a.day.next?.today) || (a.day.next?.time ?? '').localeCompare(b.day.next?.time ?? ''))[0] ??
    children[0];

  let focus: Focus | null = null;
  if (pick) {
    focus = { id: pick.id, name: pick.name, day: pick.day, minutes: null, lastEvent: pick.day.route?.lastEvent ?? null };
    if (pick.day.running) {
      const { data: live, error: liveError } = await supabase.rpc('parent_child_live', { p_student_id: pick.id });
      // If the live call fails, keep the event from parent_children (the next refresh tries again).
      if (!liveError) {
        const state = liveFromRow(live?.[0]);
        focus.lastEvent = state.lastEvent;
        if (state.eta && busVisible(state) && state.lastEvent === null) {
          focus.minutes = minutesUntil(state.eta.at);
        }
      }
    }
  }

  return (
    <AppShell
      title={t('parent.title')}
      end={
        <ButtonLink href="/account" variant="ghost" size="sm" icon={<UserRound aria-hidden className="size-5" />}>
          {t('common.account')}
        </ButtonLink>
      }
    >
      <div className="parent-greeting">
        <p className="text-sm text-muted">{t('parent.hello')}</p>
        <p className="text-xl font-semibold">{profile.full_name ?? t('roles.parent')}</p>
      </div>

      {error ? (
        <LoadError retryHref="/parent" />
      ) : children.length === 0 || !focus ? (
        <Card>
          <EmptyState icon={<Users className="size-7" />} tone="blue" title={t('parent.noChildrenTitle')} body={t('parent.noChildrenBody')} />
        </Card>
      ) : (
        <>
          <FocusHero focus={focus} />

          {/* Always listed, even one child (owner 2026-12-14): a parent must see their child plainly. */}
          {children.length > 0 ? (
            <section className="flex flex-col gap-2">
              <h2 className="lab">{t('parent.yourChildren')}</h2>
              <ul className="surface overflow-hidden">
                {children.map(({ id, name, day }, index) => (
                  <li key={id} className={index > 0 ? 'border-t border-line' : ''}>
                    <Link href={`/parent/child/${id}`} className="surface-tap flex min-h-[4.5rem] items-center gap-3 p-3.5">
                      <span
                        aria-hidden
                        className={`grid size-12 flex-none place-items-center rounded-2xl text-base font-semibold ${day.running ? 'bg-lime text-on-lime' : 'bg-[var(--blue-soft)] text-[var(--blue-text)]'}`}
                      >
                        {initials(name)}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block break-words font-semibold">{name}</span>
                        <span className="mt-1 flex flex-wrap items-center gap-1.5">
                          <Pill tone={STATUS_TONE[day.status]}>{t(`parent.status.${day.status}`)}</Pill>
                          {!day.running && day.next ? (
                            <span className="flex items-center gap-1 text-xs text-muted">
                              <Clock aria-hidden className="size-3.5" />
                              <bdi className="num">{day.next.time}</bdi>
                            </span>
                          ) : null}
                        </span>
                      </span>
                      <span aria-hidden className="grid size-10 flex-none place-items-center rounded-full bg-soft">
                        <ChevronRight className="size-5 rtl:-scale-x-100" />
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </>
      )}
      {children.length > 0 ? <PushAlerts /> : null}
      <AutoRefresh seconds={30} />
    </AppShell>
  );
}

/** The one loud card: live minutes + three steps while the trip runs, else the next trip time. */
async function FocusHero({ focus }: { focus: Focus }) {
  const t = await getTranslations('parent');
  const tRoutes = await getTranslations('routes');
  const { day } = focus;
  const running = day.running;
  const names = { on_the_way: t('status.on_the_way'), picked_up: t('status.picked_up'), dropped_off: t('status.dropped_off') };

  return (
    <section className="bg-hero flex flex-col gap-4 p-5" aria-live="polite">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="pill max-w-full whitespace-normal break-words" data-tone="frost">
          {focus.name}
          {day.route ? ` · ${tRoutes(`types.${day.route.routeType}`)}` : ''}
        </span>
        {running ? (
          <span className="pill" data-tone="lime">
            <span aria-hidden className="size-1.5 rounded-full bg-current" />
            {t('live.live')}
          </span>
        ) : null}
      </div>

      {running ? (
        focus.minutes !== null && focus.minutes > 0 ? (
          <div>
            <p className="flex items-end gap-2">
              <span className="disp num text-[5rem]">{focus.minutes}</span>
              <span className="disp pb-2 text-3xl">{t('live.minUnit')}</span>
            </p>
            <p className="mt-1 text-on-accent">{t('live.untilHome')}</p>
          </div>
        ) : (
          <h2 className="disp text-[2.4rem] rtl:text-[1.9rem] rtl:leading-[1.4]">
            {focus.lastEvent === 'picked_up' ? t('live.onBoard') : focus.lastEvent ? t(`status.${focus.lastEvent}`) : focus.minutes === 0 ? t('eta.arrivingNow') : t('live.onTheWay')}
          </h2>
        )
      ) : day.next ? (
        <div>
          <p className="lab text-on-accent opacity-85">{day.next.today ? t('nextTripToday') : t('nextTripLater')}</p>
          <div className="next-departure">
            <p className="disp num mt-1 text-[4.5rem]"><bdi>{day.next.time}</bdi></p>
            <SchoolRun />
          </div>
          {day.status !== 'waiting' ? (
            <p className="mt-2">
              <span className="pill" data-tone="frost">
                {t('today')} · {t(`status.${day.status}`)}
              </span>
            </p>
          ) : null}
        </div>
      ) : (
        <h2 className="disp text-[2.2rem] rtl:text-[1.8rem] rtl:leading-[1.4]">{t('noRoute')}</h2>
      )}

      {running && focus.lastEvent !== 'absent' ? <TripSteps reached={stepIndex(focus.lastEvent)} label={t('live.progress')} names={names} /> : null}

      <ButtonLink
        href={`/parent/child/${focus.id}`}
        variant="light"
        size="lg"
        block
        icon={running ? <Navigation aria-hidden className="size-5" /> : <MapIcon aria-hidden className="size-5" />}
      >
        {running ? t('watchBus') : t('openMap')}
      </ButtonLink>
    </section>
  );
}
