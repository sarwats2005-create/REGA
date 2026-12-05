import { notFound } from 'next/navigation';
import { isLocale, type Locale } from './routing';

/** Reads the [locale] part of the URL; unknown languages show "not found". */
export async function localeFromParams(params: Promise<{ locale: string }>): Promise<Locale> {
  const { locale } = await params;
  if (!isLocale(locale)) notFound();
  return locale;
}
