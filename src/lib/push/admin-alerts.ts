import 'server-only';
import { createTranslator } from 'next-intl';
import { sendNotification, setVapidDetails, WebPushError } from 'web-push';
import { isRtl } from '@/i18n/routing';
import { vapidConfig } from '@/lib/env.server';
import type { createAdminSupabase } from '@/lib/supabase/admin';
import type { AppLocale } from '@/types/database';
import { MESSAGES, subscriptionShape } from './driver-reminders';

// Silent-trip alert (migration 0030, plan D3.3). A running trip that has had no bus position from ANY
// source for 3 minutes (counted from the start when there is none) sends ONE push to the school's admins.
// The database claims each trip in one update, so two overlapping server ticks never alert twice.

type Admin = ReturnType<typeof createAdminSupabase>;

export function silentPayload(locale: AppLocale, routeId: string, tripId: string, routeName: string, minutes: number): string {
  const t = createTranslator({ locale, messages: MESSAGES[locale], namespace: 'today' });
  return JSON.stringify({
    title: t('silentAlertTitle'),
    body: t('silentAlertBody', { route: routeName, min: minutes }),
    url: `/${locale}/admin/today/${routeId}`,
    tag: `${tripId}:silent`,
    renotify: true,
    lang: locale,
    dir: isRtl(locale) ? 'rtl' : 'ltr',
  });
}

/** Sends the silent-trip alerts that are due. Returns how many phones got one. */
export async function sendSilentAlerts(admin: Admin): Promise<number> {
  const vapid = vapidConfig();
  if (!vapid) return 0;
  const { data: due, error } = await admin.rpc('trip_silent_alerts');
  if (error) {
    console.warn('Silent alerts: could not read', error.message);
    return 0;
  }
  if (!due?.length) return 0;

  setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  const dead = new Set<string>();
  let sent = 0;
  await Promise.all(
    due.map(async (row) => {
      const subscription = subscriptionShape.safeParse(row.subscription);
      if (!subscription.success) {
        dead.add(row.subscription_id);
        return;
      }
      const minutes = Math.max(3, Math.round((Date.now() - Date.parse(row.silent_since)) / 60_000));
      try {
        await sendNotification(subscription.data, silentPayload(row.locale, row.route_id, row.trip_id, row.route_name, minutes), {
          TTL: 300,
          urgency: 'high',
          timeout: 8000,
        });
        sent += 1;
      } catch (sendError) {
        if (sendError instanceof WebPushError && (sendError.statusCode === 404 || sendError.statusCode === 410)) {
          dead.add(row.subscription_id);
        } else {
          console.warn('Silent alerts: send failed', sendError instanceof Error ? sendError.message : sendError);
        }
      }
    }),
  );
  if (dead.size > 0) await admin.from('push_subscriptions').delete().in('id', [...dead]);
  if (sent > 0) console.info(`silent-alert sent=${sent} trips=${new Set(due.map((r) => r.trip_id)).size}`);
  return sent;
}
