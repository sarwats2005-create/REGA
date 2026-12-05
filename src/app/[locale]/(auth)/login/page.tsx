import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Bus } from 'lucide-react';
import { LanguageSwitcher } from '@/components/shell/LanguageSwitcher';
import { Link, redirect } from '@/i18n/navigation';
import { localeFromParams } from '@/i18n/params';
import { getSession } from '@/lib/auth/profile';
import { LoginForm } from './LoginForm';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'login' });
  return { title: t('title') };
}

export default async function LoginPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);

  const { userId } = await getSession();
  if (userId) {
    redirect({ href: '/', locale });
  }

  const t = await getTranslations();

  return (
    <div className="login-bg flex min-h-dvh flex-col">
      <header className="pt-safe">
        <div className="mx-auto flex max-w-md items-center justify-between gap-2 px-4 py-3">
          <span className="flex items-center gap-2 text-white">
            <span aria-hidden className="icon-tile" data-tone="glass">
              <Bus className="size-5" />
            </span>
            <span className="text-xl font-bold">{t('app.name')}</span>
          </span>
          <LanguageSwitcher onDark />
        </div>
      </header>

      <main id="main" className="rise-in mx-auto flex w-full max-w-md flex-1 flex-col px-4 pb-safe">
        <h1 className="py-5 text-3xl leading-tight font-bold text-white">{t('app.tagline')}</h1>
        <LoginForm />
        <p className="mt-6 text-center text-sm text-muted">
          {t('login.privacyNote')}{' '}
          <Link href="/privacy" className="font-semibold text-brand underline underline-offset-4">
            {t('login.privacyLink')}
          </Link>
        </p>
      </main>
    </div>
  );
}
