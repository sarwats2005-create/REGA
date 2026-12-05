import { defineRouting } from 'next-intl/routing';

export const locales = ['ckb', 'ar', 'en', 'tr'] as const;
export type Locale = (typeof locales)[number];

/** Names shown in the language picker, each in its own language. */
export const localeNames: Record<Locale, string> = {
  ckb: 'کوردی',
  ar: 'العربية',
  en: 'English',
  tr: 'Türkçe',
};

export function isRtl(locale: string): boolean {
  return locale === 'ckb' || locale === 'ar';
}

export function isLocale(value: unknown): value is Locale {
  return typeof value === 'string' && (locales as readonly string[]).includes(value);
}

export const routing = defineRouting({
  locales,
  defaultLocale: 'ckb',
  localePrefix: 'always',
  // Kurdish is the default. A logged-in user's own language is saved on their profile
  // and the home screen sends them there.
  localeDetection: false,
});
