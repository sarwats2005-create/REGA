import 'server-only';
import { timingSafeEqual } from 'node:crypto';
import { createTranslator } from 'next-intl';
import { sendNotification, setVapidDetails, WebPushError } from 'web-push';
import { z } from 'zod';
import { isRtl } from '@/i18n/routing';
import { cronSecret, vapidConfig } from '@/lib/env.server';
import type { createAdminSupabase } from '@/lib/supabase/admin';
import ar from '@/messages/ar.json';
import ckb from '@/messages/ckb.json';
import en from '@/messages/en.json';
import tr from '@/messages/tr.json';
import type { AppLocale } from '@/types/database';

// "Trip still running" (owner 2026-12-14, migration 0026). The database timer calls the app every 5 minutes
// while a trip runs; trips whose driver phone sent no bus position for 5 minutes get a push on the driver's
// own phone, in the driver's language. Gone phones (404 / 410) are removed.

type Admin = ReturnType<typeof createAdminSupabase>;

export const MESSAGES: Record<AppLocale, typeof en> = { ckb, ar, en, tr };

export const subscriptionShape = z.object({
  endpoint: z.url(),
  keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
});

/** Is this the database timer? Compares "Authorization: Bearer <secret>" in constant time. */
export function isCronCall(authorization: string | null): boolean {
  const secret = cronSecret();
  if (!secret || !authorization?.startsWith('Bearer ')) return false;
  const given = Buffer.from(authorization.slice('Bearer '.length));
  const expected = Buffer.from(secret);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export function reminderPayload(locale: AppLocale, tripId: string, routeName: string): string {
  const t = createTranslator({ locale, messages: MESSAGES[locale], namespace: 'driver' });
  return JSON.stringify({
    title: t('reminderTitle'),
    body: `${t('reminderBody')} (${routeName})`,
    url: `/${locale}/driver/trip/${tripId}`,
    tag: `${tripId}:still-running`,
    renotify: true,
    lang: locale,
    dir: isRtl(locale) ? 'rtl' : 'ltr',
  });
}

/** Sends the reminders that are due. Returns how many phones got one. */
export async function sendDriverReminders(admin: Admin): Promise<number> {
  const vapid = vapidConfig();
  if (!vapid) return 0;
  const { data: due, error } = await admin.rpc('trip_driver_reminders');
  if (error) {
    console.warn('Driver reminders: could not read', error.message);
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
      try {
        await sendNotification(subscription.data, reminderPayload(row.locale, row.trip_id, row.route_name), {
          TTL: 300,
          urgency: 'high',
          timeout: 8000,
        });
        sent += 1;
      } catch (sendError) {
        if (sendError instanceof WebPushError && (sendError.statusCode === 404 || sendError.statusCode === 410)) {
          dead.add(row.subscription_id);
        } else {
          console.warn('Driver reminders: send failed', sendError instanceof Error ? sendError.message : sendError);
        }
      }
    }),
  );
  if (dead.size > 0)
    await admin
      .from('push_subscriptions')
      .delete()
      .in('id', [...dead]);
  return sent;
}
