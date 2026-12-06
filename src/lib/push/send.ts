import 'server-only';
import { createTranslator } from 'next-intl';
import { sendNotification, setVapidDetails, WebPushError } from 'web-push';
import { z } from 'zod';
import { isRtl } from '@/i18n/routing';
import { vapidConfig } from '@/lib/env.server';
import { baghdadClock } from '@/lib/parent/status';
import type { createAdminSupabase } from '@/lib/supabase/admin';
import ar from '@/messages/ar.json';
import ckb from '@/messages/ckb.json';
import en from '@/messages/en.json';
import tr from '@/messages/tr.json';
import type { AppLocale } from '@/types/database';

// Phone alerts. Each alert is sent ONCE (push_log), only to the child's own parents, in each
// parent's language. Phones that are gone (404 / 410) are removed.
// If the push service has a short problem (no answer, 429, 5xx), the alert is released again,
// so the next tick (15 s later) tries once more. Phones show alerts with the same tag only once.

export type AlertKind = 'trip_started' | 'five_min' | 'picked_up' | 'absent' | 'dropped_off';

export interface Alert {
  studentId: string;
  kind: AlertKind;
  /** The child's first name, shown to their own parents only. */
  name: string;
  /** When it happened (ISO), for picked up / absent / dropped off. */
  at?: string | null;
}

export interface AlertTrip {
  id: string;
  schoolId: string;
  routeName: string;
}

type Admin = ReturnType<typeof createAdminSupabase>;

const MESSAGES: Record<AppLocale, typeof en> = { ckb, ar, en, tr };

const subscriptionShape = z.object({
  endpoint: z.url(),
  keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
});

function payload(locale: AppLocale, alert: Alert, trip: AlertTrip): string {
  const t = createTranslator({ locale, messages: MESSAGES[locale], namespace: 'push' });
  const values = { name: alert.name, route: trip.routeName, time: alert.at ? baghdadClock(new Date(alert.at)) : '' };
  return JSON.stringify({
    title: t(`${alert.kind}.title`, values),
    body: t(`${alert.kind}.body`, values),
    url: alert.kind === 'trip_started' ? `/${locale}/parent` : `/${locale}/parent/child/${alert.studentId}`,
    tag: alert.kind === 'trip_started' ? `${trip.id}:start` : `${trip.id}:${alert.kind}:${alert.studentId}`,
    lang: locale,
    dir: isRtl(locale) ? 'rtl' : 'ltr',
  });
}

/**
 * Is it worth trying this send again later? Yes for a short problem (timeout, no connection,
 * 429 too many, 5xx server trouble); no for a refused phone (other 4xx), which would fail again.
 */
export function retryable(error: unknown): boolean {
  if (error instanceof WebPushError) return error.statusCode === 429 || error.statusCode >= 500;
  return true;
}

/** Sends the alerts that were not sent before. Returns how many phones got one. */
export async function sendAlerts(admin: Admin, trip: AlertTrip, alerts: Alert[]): Promise<number> {
  const vapid = vapidConfig();
  if (!vapid || alerts.length === 0) return 0;

  // Claim each alert. Only rows that are new come back, so two ticks never send twice.
  const { data: claimed, error } = await admin
    .from('push_log')
    .upsert(
      alerts.map((a) => ({ trip_id: trip.id, student_id: a.studentId, school_id: trip.schoolId, kind: a.kind })),
      { onConflict: 'trip_id,student_id,kind', ignoreDuplicates: true },
    )
    .select('student_id, kind');
  if (error) {
    console.warn('Alerts: could not record', error.message);
    return 0;
  }
  const fresh = alerts.filter((a) => (claimed ?? []).some((c) => c.student_id === a.studentId && c.kind === a.kind));
  if (fresh.length === 0) return 0;

  const { data: recipients } = await admin.rpc('trip_alert_recipients', {
    p_trip_id: trip.id,
    p_student_ids: [...new Set(fresh.map((a) => a.studentId))],
  });
  if (!recipients?.length) return 0;

  // "Trip started" once per phone; the others once per child per phone.
  const messages = new Map<string, { subscriptionId: string; subscription: unknown; locale: AppLocale; alert: Alert }>();
  const retry = new Set<Alert>();
  for (const alert of fresh) {
    for (const r of recipients.filter((x) => x.student_id === alert.studentId)) {
      const key = alert.kind === 'trip_started' ? `${r.subscription_id}:start` : `${r.subscription_id}:${alert.kind}:${alert.studentId}`;
      if (!messages.has(key)) messages.set(key, { subscriptionId: r.subscription_id, subscription: r.subscription, locale: r.locale, alert });
    }
  }

  setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  const dead = new Set<string>();
  let sent = 0;
  await Promise.all(
    [...messages.values()].map(async (m) => {
      const subscription = subscriptionShape.safeParse(m.subscription);
      if (!subscription.success) {
        dead.add(m.subscriptionId);
        return;
      }
      try {
        await sendNotification(subscription.data, payload(m.locale, m.alert, trip), { TTL: 900, urgency: 'high', timeout: 8000 });
        sent += 1;
      } catch (sendError) {
        if (sendError instanceof WebPushError && (sendError.statusCode === 404 || sendError.statusCode === 410)) {
          dead.add(m.subscriptionId);
        } else {
          if (retryable(sendError)) retry.add(m.alert);
          console.warn('Alerts: send failed', sendError instanceof Error ? sendError.message : sendError);
        }
      }
    }),
  );
  if (dead.size > 0) await admin.from('push_subscriptions').delete().in('id', [...dead]);
  // Release the alerts that hit a short problem: the next tick sends them again.
  for (const alert of retry) {
    const { error: releaseError } = await admin
      .from('push_log')
      .delete()
      .eq('trip_id', trip.id)
      .eq('student_id', alert.studentId)
      .eq('kind', alert.kind);
    if (releaseError) console.warn('Alerts: could not release for retry', releaseError.message);
  }
  return sent;
}
