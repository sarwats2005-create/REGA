import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { ChevronRight, Globe, ShieldCheck } from 'lucide-react';
import { AvatarPicker } from '@/components/avatar/AvatarPicker';
import { AppShell } from '@/components/shell/AppShell';
import { InstallPrompt } from '@/components/shell/InstallPrompt';
import { LanguageSwitcher } from '@/components/shell/LanguageSwitcher';
import { LogoutButton } from '@/components/shell/LogoutButton';
import { getNavLabels, roleNav, roleSideNav } from '@/components/shell/nav';
import { PasswordCard } from '@/components/shell/PasswordCard';
import { Card, CardHeader, IconTile } from '@/components/ui/Card';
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
        <div className="flex items-center gap-4">
          <AvatarPicker kind={profile.role} id={profile.id} avatar={profile.avatar ?? null} />
          <div className="min-w-0">
            <p className="truncate text-lg font-bold">{profile.full_name || roleLabel}</p>
            <p className="text-muted">{roleLabel}</p>
          </div>
        </div>
        {school || profile.phone ? (
          <dl className="mt-4 divide-y divide-line border-t border-line">
            {school ? <Row label={t('account.school')} value={school.name} /> : null}
            {profile.phone ? <Row label={t('account.phone')} value={<bdi className="num">{formatPhone(profile.phone)}</bdi>} /> : null}
          </dl>
        ) : null}
      </Card>

      <Card>
        <CardHeader icon={<Globe className="size-5" />} tone="gray" title={t('common.language')} />
        <div className="mt-4">
          <LanguageSwitcher saveToProfile wide />
        </div>
      </Card>

      {isStaff ? <PasswordCard temporary={tempPassword} /> : null}

      <InstallPrompt />

      <Card className="p-2 md:p-2">
        <Link href="/privacy" className="surface-tap flex min-h-14 items-center gap-3 rounded-xl px-2">
          <IconTile tone="green" size="sm">
            <ShieldCheck className="size-4" />
          </IconTile>
          <span className="flex-1 font-semibold">{t('account.privacy')}</span>
          <ChevronRight aria-hidden className="size-5 text-muted rtl:rotate-180" />
        </Link>
      </Card>

      <LogoutButton askFirst={profile.role === 'parent'} />
      <p className="text-center text-sm text-muted">{t('account.version', { version: APP_VERSION })}</p>
    </AppShell>
  );
}

function Row({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <dt className="text-muted">{label}</dt>
      <dd className="min-w-0 truncate font-semibold">{value}</dd>
    </div>
  );
}
