import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Building2, ChevronRight, House, ShieldCheck, Smartphone } from 'lucide-react';
import { AvatarPicker } from '@/components/avatar/AvatarPicker';
import { AppShell } from '@/components/shell/AppShell';
import { InstallPrompt } from '@/components/shell/InstallPrompt';
import { LanguageSwitcher } from '@/components/shell/LanguageSwitcher';
import { LogoutButton } from '@/components/shell/LogoutButton';
import { getNavLabels, roleNav, roleSideNav } from '@/components/shell/nav';
import { PasswordRow } from '@/components/shell/PasswordCard';
import { Card, IconTile } from '@/components/ui/Card';
import { Pill } from '@/components/ui/Pill';
import { Link } from '@/i18n/navigation';
import { localeFromParams } from '@/i18n/params';
import { getSession } from '@/lib/auth/profile';
import { requireAccount, ROLE_HOME } from '@/lib/auth/roles';
import { formatPhone } from '@/lib/phone';
import { APP_VERSION } from '@/lib/version';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'account' });
  return { title: t('title') };
}

/** Account, language, install app, privacy and log out: for every role. */
export default async function AccountPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  const { profile, school } = await requireAccount(locale);
  const { tempPassword } = await getSession();
  const t = await getTranslations();

  const labels = await getNavLabels();
  const nav = roleNav(profile.role, labels);
  const side = roleSideNav(profile.role, labels);
  const isStaff = profile.role === 'owner' || profile.role === 'admin';
  const roleLabel = t(`roles.${profile.role}`);

  return (
    <AppShell
      title={t('account.title')}
      back={nav ? undefined : { href: ROLE_HOME[profile.role], label: t('common.back') }}
      nav={nav}
      side={side ? { ...side, appName: t('app.name') } : undefined}
      navLabel={t('common.mainNav')}
    >
      <Card>
        <div className="flex flex-col items-center gap-3 text-center">
          <AvatarPicker kind={profile.role} id={profile.id} avatar={profile.avatar ?? null} />
          <p className="max-w-full break-words text-xl font-bold">{profile.full_name || roleLabel}</p>
          <Pill tone="blue">{roleLabel}</Pill>
          {school || profile.phone ? (
            <div className="flex flex-wrap justify-center gap-2">
              {school ? (
                <span className="info-chip" aria-label={t('account.school')}>
                  <Building2 aria-hidden className="size-4 flex-none" />
                  <span className="break-words">{school.name}</span>
                </span>
              ) : null}
              {profile.phone ? (
                <span className="info-chip" aria-label={t('account.phone')}>
                  <Smartphone aria-hidden className="size-4 flex-none" />
                  <bdi className="num">{formatPhone(profile.phone)}</bdi>
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      </Card>

      <ul className="list-card">
        <li>
          <LanguageSwitcher saveToProfile row />
        </li>
        {isStaff ? (
          <li>
            <PasswordRow temporary={tempPassword} />
          </li>
        ) : null}
        {profile.role === 'parent' ? (
          <li>
            <Link href="/parent/home" className="settings-row">
              <IconTile tone="blue" size="sm">
                <House className="size-[18px]" />
              </IconTile>
              <span className="settings-row-label">{t('myHome.changeTitle')}</span>
              <ChevronRight aria-hidden className="size-5 flex-none text-dove rtl:rotate-180" />
            </Link>
          </li>
        ) : null}
        <InstallPrompt row />
        <li>
          <Link href="/privacy" className="settings-row">
            <IconTile tone="green" size="sm">
              <ShieldCheck className="size-[18px]" />
            </IconTile>
            <span className="settings-row-label">{t('account.privacy')}</span>
            <ChevronRight aria-hidden className="size-5 flex-none text-dove rtl:rotate-180" />
          </Link>
        </li>
      </ul>

      <LogoutButton askFirst={profile.role === 'parent'} />
      <p className="text-center text-sm text-muted">{t('account.version', { version: APP_VERSION })}</p>
      <p className="text-center text-xs text-muted">
        <a href="https://www.vecteezy.com" target="_blank" rel="noopener noreferrer" className="underline">
          <bdi>{t('account.credits')}</bdi>
        </a>
      </p>
    </AppShell>
  );
}
