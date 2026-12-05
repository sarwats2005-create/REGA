import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Bus, Clock, Map as MapIcon, Navigation, UserRound, Users } from 'lucide-react';
import { AppShell } from '@/components/shell/AppShell';
import { AutoRefresh } from '@/components/shell/AutoRefresh';
import { WelcomeHero } from '@/components/shell/WelcomeHero';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card, IconTile } from '@/components/ui/Card';
import { LoadError } from '@/components/ui/LoadError';
import { Pill } from '@/components/ui/Pill';
import { EmptyState } from '@/components/ui/States';
import { redirect } from '@/i18n/navigation';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { baghdadClock, childDay, groupChildren, STATUS_TONE } from '@/lib/parent/status';
import { createServerSupabase } from '@/lib/supabase/server';
import { PushAlerts } from './PushAlerts';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'parent' });
  return { title: t('title') };
}

/**
 * Parent home: one card per own child with today's route and status. Data comes only from
 * parent_children (own children, no homes, no other students). Reloads every 30 s.
 */
export default async function ParentHome({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  const { profile, school } = await requireRole(locale, 'parent');
  if (!profile.consent_at) return redirect({ href: '/parent/consent', locale });
  const t = await getTranslations();

  const supabase = await createServerSupabase();
  const { data, error } = await supabase.rpc('parent_children');
  const now = baghdadClock();
  const children = groupChildren(data ?? []).map((child) => ({ ...child, day: childDay(child.routes, now) }));
  const firstRunning = children.find((c) => c.day.running)?.id;

  return (
    <AppShell
      title={t('parent.title')}
      end={
        <ButtonLink href="/account" variant="ghost" size="sm" icon={<UserRound aria-hidden className="size-5" />}>
          {t('common.account')}
        </ButtonLink>
      }
    >
      <WelcomeHero
        icon={<Bus className="size-7" />}
        title={profile.full_name ? t('home.welcome', { name: profile.full_name }) : t('home.welcomeNoName')}
        subtitle={school?.name ?? t('roles.parent')}
      />
      {error ? (
        <LoadError retryHref="/parent" />
      ) : children.length === 0 ? (
        <Card>
          <EmptyState icon={<Users className="size-7" />} tone="purple" title={t('parent.noChildrenTitle')} body={t('parent.noChildrenBody')} />
        </Card>
      ) : (
        <ul className="flex flex-col gap-4">
          {children.map(({ id, name, day }) => (
            <li key={id}>
              <Card>
                <div className="flex items-start gap-3">
                  <IconTile tone="purple" size="lg">
                    <UserRound className="size-6" />
                  </IconTile>
                  <div className="min-w-0 flex-1">
                    <h2 className="text-lg leading-snug font-bold">{name}</h2>
                    {day.route ? <p className="text-sm text-muted">{day.route.routeName}</p> : null}
                    <div className="mt-2 flex flex-wrap gap-2">
                      <Pill tone={STATUS_TONE[day.status]}>{t(`parent.status.${day.status}`)}</Pill>
                      {day.route ? (
                        <Pill tone={day.route.routeType === 'morning' ? 'gold' : 'blue'}>{t(`routes.types.${day.route.routeType}`)}</Pill>
                      ) : null}
                    </div>
                    {day.next ? (
                      <p className="mt-2 flex items-center gap-1.5 text-sm text-muted">
                        <Clock aria-hidden className="size-4 flex-none" />
                        <span>
                          {t.rich(day.next.today ? 'parent.nextToday' : 'parent.nextLater', {
                            time: day.next.time,
                            t: (chunks) => <bdi className="num font-semibold text-ink">{chunks}</bdi>,
                          })}
                        </span>
                      </p>
                    ) : null}
                    {!day.route ? <p className="mt-2 text-sm text-muted">{t('parent.noRoute')}</p> : null}
                  </div>
                </div>
                <ButtonLink
                  href={`/parent/child/${id}`}
                  variant={id === firstRunning ? 'primary' : 'secondary'}
                  size="lg"
                  block
                  className="mt-4"
                  icon={day.running ? <Navigation aria-hidden className="size-5" /> : <MapIcon aria-hidden className="size-5" />}
                >
                  {day.running ? t('parent.watchBus') : t('parent.openMap')}
                </ButtonLink>
              </Card>
            </li>
          ))}
        </ul>
      )}
      {children.length > 0 ? <PushAlerts /> : null}
      <AutoRefresh seconds={30} />
    </AppShell>
  );
}
