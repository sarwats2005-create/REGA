import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { LinkIcon, MapPinHouse } from 'lucide-react';
import { AppShell } from '@/components/shell/AppShell';
import { LanguageSwitcher } from '@/components/shell/LanguageSwitcher';
import { WelcomeHero } from '@/components/shell/WelcomeHero';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/States';
import { localeFromParams } from '@/i18n/params';
import { createServerSupabase } from '@/lib/supabase/server';
import { LocationShare } from './LocationShare';

type Params = Promise<{ locale: string; token: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'link' });
  // Never in search engines; never send the link to other sites.
  return { title: t('title'), robots: { index: false, follow: false }, referrer: 'no-referrer' };
}

/**
 * Public page from the school's one-time link. No login: the link is the key.
 * Shows only the school and child name; never any location.
 */
export default async function LocationLinkPage({ params }: { params: Params }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  const { token } = await params;
  const t = await getTranslations('link');

  const supabase = await createServerSupabase();
  const { data } = await supabase.rpc('location_link_info', { p_token: token });
  const info = data?.[0];

  return (
    <AppShell title={t('title')} end={<LanguageSwitcher />}>
      {info ? (
        <>
          <WelcomeHero icon={<MapPinHouse className="size-7" />} title={t('heading', { name: info.student_name })} subtitle={info.school_name} />
          <LocationShare token={token} />
        </>
      ) : (
        <Card>
          <EmptyState icon={<LinkIcon className="size-7" />} tone="gray" title={t('invalidTitle')} body={t('invalidBody')} />
        </Card>
      )}
    </AppShell>
  );
}
