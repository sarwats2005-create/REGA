import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { Bus, EyeOff, History, MapPin, ShieldCheck } from 'lucide-react';
import { AppShell } from '@/components/shell/AppShell';
import { WelcomeHero } from '@/components/shell/WelcomeHero';
import { Card, IconTile, type Tone } from '@/components/ui/Card';
import { Link, redirect } from '@/i18n/navigation';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';
import { ConsentForm } from './ConsentForm';

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'consent' });
  return { title: t('title') };
}

const POINTS = [
  { key: 'p1', Icon: MapPin, tone: 'brand' },
  { key: 'p2', Icon: EyeOff, tone: 'purple' },
  { key: 'p3', Icon: Bus, tone: 'orange' },
  { key: 'p4', Icon: History, tone: 'green' },
] as const satisfies readonly { key: string; Icon: typeof MapPin; tone: Tone }[];

/** First login of a parent: what the home location is used for. The parent must accept. */
export default async function ConsentPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  const { profile } = await requireRole(locale, 'parent');
  if (profile.consent_at) return redirect({ href: '/parent', locale });
  const t = await getTranslations();

  return (
    <AppShell title={t('consent.title')}>
      <WelcomeHero icon={<ShieldCheck className="size-7" />} title={t('consent.heading')} subtitle={t('consent.intro')} />
      <Card>
        <ul className="flex flex-col gap-4">
          {POINTS.map(({ key, Icon, tone }) => (
            <li key={key} className="flex items-start gap-3">
              <IconTile tone={tone}>
                <Icon className="size-5" />
              </IconTile>
              <p className="flex-1 pt-1.5">{t(`consent.${key}`)}</p>
            </li>
          ))}
        </ul>
        <Link href="/privacy" className="mt-4 inline-flex min-h-12 items-center gap-2 font-semibold text-brand underline underline-offset-4">
          <ShieldCheck aria-hidden className="size-5" />
          {t('consent.readPolicy')}
        </Link>
      </Card>
      <ConsentForm />
    </AppShell>
  );
}
