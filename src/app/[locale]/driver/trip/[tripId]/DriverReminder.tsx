'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Bell } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { saveDriverPushSubscription } from '@/lib/actions/push';
import { phoneSubscription, pushSupported } from '@/lib/push/client';

type State = 'checking' | 'ask' | 'on' | 'none';

/**
 * "Trip still running" (owner 2026-12-14). A web app cannot keep a notification on screen by itself, so:
 *  1. the moment the driver leaves the app during a trip, the phone shows a notification that stays until tapped
 *     (it is closed again when the app is back in front, or when the trip ends);
 *  2. the server pushes the same reminder every 5 minutes while the phone sends no bus position (migration 0026).
 * Both need the phone's permission once ("Allow reminders").
 */
export function DriverReminder({ tripId }: { tripId: string }) {
  const t = useTranslations('driver');
  const locale = useLocale();
  const [state, setState] = useState<State>('checking');
  const [busy, setBusy] = useState(false);
  const tag = `${tripId}:still-running`;

  useEffect(() => {
    let alive = true;
    void (async () => {
      if (!pushSupported() || Notification.permission === 'denied') {
        if (alive) setState('none');
        return;
      }
      if (Notification.permission !== 'granted') {
        if (alive) setState('ask');
        return;
      }
      try {
        // Saved again on every trip, so a new phone or a new language is picked up.
        const subscription = await phoneSubscription();
        await saveDriverPushSubscription({ ...subscription.toJSON(), locale });
      } catch {
        // The notification on leaving the app still works without the server push.
      }
      if (alive) setState('on');
    })();
    return () => {
      alive = false;
    };
  }, [locale]);

  useEffect(() => {
    if (state !== 'on') return;
    async function closeMine() {
      const registration = await navigator.serviceWorker.getRegistration();
      for (const notification of (await registration?.getNotifications({ tag })) ?? []) notification.close();
    }
    async function onChange() {
      if (document.visibilityState === 'visible') {
        await closeMine();
        return;
      }
      const registration = await navigator.serviceWorker.getRegistration();
      await registration?.showNotification(t('reminderTitle'), {
        body: t('reminderBody'),
        tag,
        requireInteraction: true,
        icon: '/icons/icon-192.png',
        badge: '/icons/badge-72.png',
        lang: locale,
        data: { url: window.location.pathname },
      });
    }
    const listener = () => void onChange().catch(() => undefined);
    document.addEventListener('visibilitychange', listener);
    return () => {
      document.removeEventListener('visibilitychange', listener);
      // The trip ended (or the screen closed): no reminder left behind.
      void closeMine().catch(() => undefined);
    };
  }, [state, tag, t, locale]);

  async function allow() {
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'none' : 'ask');
        return;
      }
      const subscription = await phoneSubscription();
      await saveDriverPushSubscription({ ...subscription.toJSON(), locale });
      setState('on');
    } catch {
      setState('on');
    } finally {
      setBusy(false);
    }
  }

  if (state !== 'ask') return null;
  return (
    <Notice
      tone="info"
      action={
        <Button variant="secondary" size="md" loading={busy} onClick={() => void allow()} icon={<Bell aria-hidden className="size-5" />}>
          {t('notifyAllow')}
        </Button>
      }
    >
      {t('notifyAsk')}
    </Notice>
  );
}
