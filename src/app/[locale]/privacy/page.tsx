import type { Metadata } from 'next';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import { Check, Info, ShieldCheck } from 'lucide-react';
import { AppShell } from '@/components/shell/AppShell';
import { Card, CardHeader, IconTile } from '@/components/ui/Card';
import { localeFromParams } from '@/i18n/params';

const UPDATED = new Date('2026-12-06T00:00:00Z');
const POINTS = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6'] as const;
const DETAILS = ['d1', 'd2', 'd3', 'd4', 'd5', 'd6', 'd7', 'd8'] as const;

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'privacy' });
  return { title: t('title') };
}

/** Public privacy page (linked from login and the parent consent screen). */
export default async function PrivacyPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  const t = await getTranslations();
  const format = await getFormatter();

  return (
    <AppShell title={t('privacy.title')} back={{ href: '/', label: t('common.back') }}>
      <Card>
        <CardHeader
          icon={<ShieldCheck className="size-5" />}
          tone="green"
          title={t('privacy.intro')}
          hint={t('privacy.updated', { date: format.dateTime(UPDATED, { dateStyle: 'long' }) })}
        />
        <ul className="mt-5 flex flex-col gap-4">
          {POINTS.map((key) => (
            <li key={key} className="flex items-start gap-3">
              <IconTile tone="green" size="sm">
                <Check className="size-4" />
              </IconTile>
              <p className="flex-1">{t(`privacy.${key}`)}</p>
            </li>
          ))}
        </ul>
      </Card>
      <Card>
        <CardHeader icon={<Info className="size-5" />} tone="blue" title={t('privacy.detailsTitle')} />
        <ul className="mt-4 flex list-disc flex-col gap-3 ps-5">
          {DETAILS.map((key) => (
            <li key={key}>{t(`privacy.${key}`)}</li>
          ))}
        </ul>
      </Card>
    </AppShell>
  );
}
