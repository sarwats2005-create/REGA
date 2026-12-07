import type { Metadata } from 'next';
import type { ComponentType } from 'react';
import { getFormatter, getTranslations, setRequestLocale } from 'next-intl/server';
import {
  BadgeCheck,
  Bell,
  Building2,
  Bus,
  CalendarDays,
  ClipboardCheck,
  Database,
  EyeOff,
  House,
  Mail,
  Map as MapIcon,
  MessageCircle,
  Route,
  Server,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import { AppShell } from '@/components/shell/AppShell';
import { IconTile, type Tone } from '@/components/ui/Card';
import { localeFromParams } from '@/i18n/params';

const UPDATED = new Date('2026-12-06T00:00:00Z');

type Icon = ComponentType<{ className?: string }>;
/** The six promises, each with a picture that says what it is about. Colour = meaning. */
const POINTS: { key: 'p1' | 'p2' | 'p3' | 'p4' | 'p5' | 'p6'; icon: Icon; tone: Tone }[] = [
  { key: 'p1', icon: Building2, tone: 'brand' },
  { key: 'p2', icon: House, tone: 'blue' },
  { key: 'p3', icon: EyeOff, tone: 'green' },
  { key: 'p4', icon: Bus, tone: 'blue' },
  { key: 'p5', icon: Trash2, tone: 'green' },
  { key: 'p6', icon: Mail, tone: 'gray' },
];
const DETAILS: { key: 'd1' | 'd2' | 'd3' | 'd4' | 'd5' | 'd6' | 'd7' | 'd8'; icon: Icon }[] = [
  { key: 'd1', icon: Database },
  { key: 'd2', icon: ClipboardCheck },
  { key: 'd3', icon: Server },
  { key: 'd4', icon: Route },
  { key: 'd5', icon: Bell },
  { key: 'd6', icon: MapIcon },
  { key: 'd7', icon: BadgeCheck },
  { key: 'd8', icon: MessageCircle },
];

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
      {/* The one loud card: what this page is, and when it last changed. */}
      <section className="bg-hero flex flex-col gap-4 p-5 md:p-7">
        <span className="icon-tile lg" data-tone="lime" aria-hidden>
          <ShieldCheck className="size-6" />
        </span>
        <h1 className="disp text-4xl">{t('privacy.title')}</h1>
        <p className="max-w-md text-lg leading-relaxed">{t('privacy.intro')}</p>
        <p className="pill self-start" data-tone="glass">
          <CalendarDays aria-hidden className="size-4" />
          {t('privacy.updated', { date: format.dateTime(UPDATED, { dateStyle: 'long' }) })}
        </p>
      </section>

      <section className="surface p-4 md:p-6" aria-labelledby="privacy-short">
        <h2 id="privacy-short" className="lab mb-2">
          {t('privacy.shortTitle')}
        </h2>
        <ul className="stagger divide-y divide-line">
          {POINTS.map(({ key, icon: PointIcon, tone }) => (
            <li key={key} className="flex items-start gap-4 py-4 first:pt-2 last:pb-1">
              <IconTile tone={tone}>
                <PointIcon className="size-5" />
              </IconTile>
              <p className="flex-1 pt-2 leading-relaxed">{t(`privacy.${key}`)}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="surface p-4 md:p-6" aria-labelledby="privacy-details">
        <h2 id="privacy-details" className="lab mb-2">
          {t('privacy.detailsTitle')}
        </h2>
        <ul className="flex flex-col gap-2">
          {DETAILS.map(({ key, icon: DetailIcon }) => (
            <li key={key} className="inset flex items-start gap-3">
              <IconTile tone="gray" size="sm">
                <DetailIcon className="size-4" />
              </IconTile>
              <p className="flex-1 text-sm leading-relaxed text-muted">{t(`privacy.${key}`)}</p>
            </li>
          ))}
        </ul>
      </section>
    </AppShell>
  );
}
