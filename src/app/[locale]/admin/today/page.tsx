import { setRequestLocale } from 'next-intl/server';
import { redirect } from '@/i18n/navigation';
import { localeFromParams } from '@/i18n/params';
import { requireRole } from '@/lib/auth/roles';

/** "Today" now lives on the admin home (cards, live map and routes). Old links and bookmarks land there. */
export default async function TodayPage({ params }: { params: Promise<{ locale: string }> }) {
  const locale = await localeFromParams(params);
  setRequestLocale(locale);
  await requireRole(locale, 'admin');
  return redirect({ href: '/admin', locale });
}
