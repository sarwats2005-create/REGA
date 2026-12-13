import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { House } from 'lucide-react';
import { AppShell } from '@/components/shell/AppShell';
import { Card, CardHeader } from '@/components/ui/Card';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { ERBIL } from '@/lib/map/cities';
import { loadHomeSetup } from '@/lib/parent/home-setup';
import { createServerSupabase } from '@/lib/supabase/server';
import { MyHomeForm } from './MyHomeForm';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'myHome' });
  return { title: t('title') };
}

/**
 * The parent's home pin (owner rule 2026-12-13). The ONLY place a parent changes it later: Account → Change home location.
 * A parent with no home yet (closed the join link early) is sent here from the parent home screen.
 * Saving asks for the PIN again and moves the pin of ALL their children.
 */
export default async function MyHomePage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  await requireRole(locale, 'parent');
  const t = await getTranslations();
  const format = await getFormatter();
  const { area, home } = await loadHomeSetup(await createServerSupabase());
  const first = !home;
  const info = home?.setAt
    ? t(home.setBy === 'parent' ? 'myHome.current' : 'myHome.currentBySchool', {
        date: format.dateTime(new Date(home.setAt), { dateStyle: 'medium' }),
      })
    : null;

  return (
    <AppShell title={t('myHome.title')} back={first ? undefined : { href: '/account', label: t('common.back') }}>
      <Card>
        <CardHeader
          icon={<House className="size-5" />}
          tone="green"
          title={first ? t('myHome.firstTitle') : t('myHome.changeTitle')}
          hint={first ? t('myHome.firstBody') : t('myHome.changeBody')}
        />
        {info ? <p className="mt-2 text-sm text-muted">{info}</p> : null}
        <div className="mt-4">
          <MyHomeForm area={area} initial={home ? { lat: home.lat, lng: home.lng } : null} fallbackCenter={area ?? ERBIL} />
        </div>
      </Card>
    </AppShell>
  );
}
