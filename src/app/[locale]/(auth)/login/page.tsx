import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Bus, ChevronRight, School, ShieldCheck, SteeringWheel, Users } from 'lucide-react';
import { BackLink } from '@/components/shell/BackLink';
import { LanguageSwitcher } from '@/components/shell/LanguageSwitcher';
import type { Tone } from '@/components/ui/Card';
import { Link, redirect } from '@/i18n/navigation';
import { localeFromParams } from '@/i18n/params';
import { getSession } from '@/lib/auth/profile';
import { LoginForm, type Who } from './LoginForm';

type Role = {
  who: Who;
  label: 'tabParent' | 'tabDriver' | 'tabStaff';
  hint: 'roleParentHint' | 'roleDriverHint' | 'roleStaffHint';
  tone: Tone;
  Icon: typeof Users;
};
const ROLE: Record<Who, Role> = {
  parent: { who: 'parent', label: 'tabParent', hint: 'roleParentHint', tone: 'lime', Icon: Users },
  driver: { who: 'driver', label: 'tabDriver', hint: 'roleDriverHint', tone: 'blue', Icon: SteeringWheel },
  staff: { who: 'staff', label: 'tabStaff', hint: 'roleStaffHint', tone: 'gray', Icon: School },
};
const ROLES = [ROLE.parent, ROLE.driver, ROLE.staff];
const INTRO = { parent: 'parentIntro', driver: 'driverIntro', staff: 'staffIntro' } as const;

function asWho(value: string | string[] | undefined): Who | null {
  return value === 'parent' || value === 'driver' || value === 'staff' ? value : null;
}

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'login' });
  return { title: t('title') };
}

/** Login in two calm steps: 1) "Who are you?" with three big cards, 2) only that person's login. */
export default async function LoginPage({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{ as?: string | string[] }>;
}) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);

  const { userId } = await getSession();
  if (userId) {
    redirect({ href: '/', locale });
  }

  const who = asWho((await searchParams).as);
  return who ? <RoleLogin who={who} /> : <ChooseRole />;
}

async function PrivacyNote({ className = '' }: { className?: string }) {
  const t = await getTranslations('login');
  return (
    <p className={`flex items-start gap-3 text-sm text-muted ${className}`}>
      <ShieldCheck aria-hidden className="mt-0.5 size-5 flex-none text-ok" />
      <span>
        {t('privacyNote')}{' '}
        <Link href="/privacy" className="font-medium text-brand underline underline-offset-4">
          {t('privacyLink')}
        </Link>
      </span>
    </p>
  );
}

/** Step 1: the bold blue welcome, with the three roles on a light sheet. */
async function ChooseRole() {
  const t = await getTranslations();
  const hl = (chunks: ReactNode) => <mark className="login-mark">{chunks}</mark>;

  return (
    <div className="login-hero flex min-h-dvh flex-col">
      <header className="pt-safe">
        <div className="mx-auto flex max-w-md items-center justify-between gap-2 px-4 py-3">
          <span className="flex items-center gap-2.5">
            <span aria-hidden className="icon-tile" data-tone="lime">
              <Bus className="size-5" />
            </span>
            <span className="disp text-[1.6rem]">{t('app.name')}</span>
          </span>
          <LanguageSwitcher onDark />
        </div>
      </header>

      <div className="relative mx-auto w-full max-w-md flex-1 overflow-hidden px-5 pt-4 pb-10">
        <span aria-hidden className="login-ring" />
        <h1 className="disp relative text-[3.4rem] rtl:text-[2.35rem] rtl:leading-[1.45] [html[lang=tr]_&]:text-[2.75rem]">{t.rich('login.heroTitle', { hl })}</h1>
      </div>

      <main id="main" className="login-sheet rise-in">
        <div className="mx-auto flex w-full max-w-md flex-col gap-3 px-4 pt-6 pb-safe">
          <h2 className="mb-1 text-lg font-medium">{t('login.subtitle')}</h2>
          <ul className="stagger flex flex-col gap-3">
            {ROLES.map(({ who, label, hint, tone, Icon }) => (
              <li key={who}>
                <Link href={`/login?as=${who}`} className="surface surface-tap flex items-center gap-4 p-3.5">
                  <span aria-hidden className="icon-tile xl" data-tone={tone}>
                    <Icon className="size-7" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-lg font-semibold">{t(`login.${label}`)}</span>
                    <span className="mt-0.5 block text-sm leading-snug text-muted">{t(`login.${hint}`)}</span>
                  </span>
                  <span aria-hidden className="grid size-10 flex-none place-items-center rounded-full bg-soft">
                    <ChevronRight className="size-5 rtl:-scale-x-100" />
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <PrivacyNote className="mt-3 justify-center px-2" />
        </div>
      </main>
    </div>
  );
}

/** Step 2: a calm light page with only the chosen person's login. */
async function RoleLogin({ who }: { who: Who }) {
  const t = await getTranslations();
  const role = ROLE[who];
  const { Icon } = role;

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="pt-safe">
        <div className="mx-auto flex max-w-md items-center justify-between gap-2 px-2 py-3">
          <BackLink href="/login" label={t('common.back')} />
          <LanguageSwitcher />
        </div>
      </header>

      <main id="main" className="rise-in mx-auto flex w-full max-w-md flex-1 flex-col gap-6 px-5 pt-2 pb-safe">
        <div className="flex flex-col gap-4">
          <span aria-hidden className="icon-tile xl" data-tone={role.tone}>
            <Icon className="size-8" />
          </span>
          <div>
            <p className="lab">{t(`login.${role.label}`)}</p>
            <h1 className="disp mt-2 text-[2.9rem] rtl:text-[2.1rem] rtl:leading-[1.3]">{t('login.title')}</h1>
            <p className="mt-3 text-muted">{t(`login.${INTRO[who]}`)}</p>
          </div>
        </div>

        <LoginForm who={who} />

        <PrivacyNote className="surface mt-auto p-4" />
      </main>
    </div>
  );
}
