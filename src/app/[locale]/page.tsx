import { setRequestLocale } from 'next-intl/server';
import { AccountProblem } from '@/components/shell/AccountProblem';
import { redirect } from '@/i18n/navigation';
import { localeFromParams } from '@/i18n/params';
import { getSession } from '@/lib/auth/profile';
import { accountState, ROLE_HOME } from '@/lib/auth/roles';

/**
 * The app's front door (also where the installed app opens).
 * Logged out → login. Logged in → that role's home screen, in the user's own language.
 */
export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);

  const { userId, profile, school } = await getSession();
  if (!userId) {
    redirect({ href: '/login', locale });
  }

  const state = accountState(profile, school);
  if (state === 'ok' && profile) {
    redirect({ href: ROLE_HOME[profile.role], locale: profile.locale });
  }

  return <AccountProblem kind={state === 'turned-off' ? 'turned-off' : 'no-profile'} />;
}
