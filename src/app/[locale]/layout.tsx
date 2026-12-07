import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { Archivo, Inter, Noto_Kufi_Arabic, Noto_Sans_Arabic } from 'next/font/google';
import { NextIntlClientProvider } from 'next-intl';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { OfflineBanner } from '@/components/shell/OfflineBanner';
import { SwRegister } from '@/components/shell/SwRegister';
import { localeFromParams } from '@/i18n/params';
import { isRtl, routing } from '@/i18n/routing';
import '../globals.css';

const latin = Inter({ subsets: ['latin', 'latin-ext'], variable: '--font-latin', display: 'swap' });
// Noto Sans Arabic covers Kurdish Sorani letters (ڕ ڵ ۆ ێ ە) as well as Arabic.
const arabic = Noto_Sans_Arabic({
  subsets: ['arabic'],
  weight: ['300', '400', '500', '600', '700'],
  variable: '--font-arabic',
  display: 'swap',
});
// Display type (big condensed numbers and titles): Archivo with its width axis, Noto Kufi for Kurdish/Arabic.
const dispLatin = Archivo({ subsets: ['latin', 'latin-ext'], axes: ['wdth'], variable: '--font-disp-latin', display: 'swap' });
const dispArabic = Noto_Kufi_Arabic({ subsets: ['arabic'], variable: '--font-disp-arabic', display: 'swap' });

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: '#f4f6f9' },
    { media: '(prefers-color-scheme: dark)', color: '#07101f' },
  ],
  interactiveWidget: 'resizes-content',
};

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = await localeFromParams(params);
  const t = await getTranslations({ locale, namespace: 'app' });
  return {
    title: { default: t('name'), template: `%s · ${t('name')}` },
    description: t('description'),
    applicationName: t('name'),
    appleWebApp: { capable: true, title: t('name'), statusBarStyle: 'default' },
    formatDetection: { telephone: false },
    icons: {
      icon: [
        { url: '/icons/favicon-32.png', sizes: '32x32', type: 'image/png' },
        { url: '/icons/icon-192.png', sizes: '192x192', type: 'image/png' },
      ],
      apple: [{ url: '/icons/apple-touch-icon.png', sizes: '180x180' }],
    },
  };
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  const t = await getTranslations({ locale, namespace: 'common' });

  return (
    <html lang={locale} dir={isRtl(locale) ? 'rtl' : 'ltr'} className={`${latin.variable} ${arabic.variable} ${dispLatin.variable} ${dispArabic.variable}`}>
      <body>
        <NextIntlClientProvider>
          <a href="#main" className="skip-link">
            {t('skipToContent')}
          </a>
          <OfflineBanner />
          {children}
          <SwRegister />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
