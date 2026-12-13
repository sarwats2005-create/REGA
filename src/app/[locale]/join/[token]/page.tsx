import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { KeyRound, LinkIcon } from 'lucide-react';
import { AppShell } from '@/components/shell/AppShell';
import { LanguageSwitcher } from '@/components/shell/LanguageSwitcher';
import { WelcomeHero } from '@/components/shell/WelcomeHero';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/States';
import { localeFromParams } from '@/i18n/params';
import { createAdminSupabase } from '@/lib/supabase/admin';
import { createServerSupabase } from '@/lib/supabase/server';
import { JoinFlow } from './JoinFlow';

type Params = Promise<{ locale: string; token: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'join' });
  // Never in search engines; never send the link to other sites. No name in the title (link previews show it).
  return { title: t('title'), robots: { index: false, follow: false }, referrer: 'no-referrer' };
}

/**
 * Public page from the school's one-time login link (plan 2026-12-09, Phase B). No login: the link is the key.
 * Shows only "Hello {parent name}" and the school; no child name before the phone number is right.
 */
export default async function JoinPage({ params }: { params: Params }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  const { token } = await params;
  const t = await getTranslations('join');

  // Server only: the link functions are not open to browsers. This read does not mark the link "opened".
  const { data } =
    token.length >= 20 && token.length <= 200
      ? await createAdminSupabase().rpc('server_login_link_info', { p_token: token, p_mark: false })
      : { data: null };
  const info = data?.[0];

  // The link is used up the moment the PIN is saved, and that login makes the page load again. A parent who is
  // logged in keeps the same flow (home step, then "install the app"), never "this link does not work".
  let resume: { name: string; step: 'home' | 'done' } | null = null;
  if (!info) {
    const supabase = await createServerSupabase();
    const { data: auth } = await supabase.auth.getUser();
    if (auth.user) {
      const { data: me } = await supabase.from('profiles').select('role, full_name').eq('id', auth.user.id).maybeSingle();
      if (me?.role === 'parent') {
        const { data: home } = await supabase.rpc('parent_home');
        resume = { name: me.full_name, step: (home ?? []).length > 0 ? 'done' : 'home' };
      }
    }
  }

  return (
    <AppShell title={t('title')} end={<LanguageSwitcher />}>
      {info || resume ? (
        <>
          <WelcomeHero
            icon={<KeyRound className="size-7" />}
            title={(info?.parent_name ?? resume?.name) ? t('hello', { name: info?.parent_name ?? resume?.name ?? '' }) : t('helloNoName')}
            subtitle={info?.school_name}
          />
          <JoinFlow token={token} resume={resume?.step} />
        </>
      ) : (
        <Card>
          <EmptyState icon={<LinkIcon className="size-7" />} tone="gray" title={t('invalidTitle')} body={t('invalidBody')} />
        </Card>
      )}
    </AppShell>
  );
}
