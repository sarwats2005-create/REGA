'use client';

import { useEffect, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Bell, BellOff, Share } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Notice } from '@/components/ui/Notice';
import { removePushSubscription, savePushSubscription } from '@/lib/actions/push';
import { isIos, isStandalone } from '@/lib/pwa/install-store';
import { cleanEnv } from '@/lib/env';

type State = 'loading' | 'unsupported' | 'iphone' | 'blocked' | 'off' | 'on';

const VAPID_PUBLIC_KEY = cleanEnv(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) ?? '';

function keyBytes(base64url: string): Uint8Array<ArrayBuffer> {
  const base64 = (base64url + '='.repeat((4 - (base64url.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(base64);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function pushSupported(): boolean {
  return 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window && VAPID_PUBLIC_KEY !== '';
}

async function readState(): Promise<State> {
  if (!pushSupported()) return isIos() && !isStandalone() ? 'iphone' : 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  const registration = await navigator.serviceWorker.getRegistration();
  const existing = await registration?.pushManager.getSubscription();
  return existing && Notification.permission === 'granted' ? 'on' : 'off';
}

/** "Turn on alerts" card. On iPhone, alerts only work in the installed app, so we show how first. */
export function PushAlerts() {
  const t = useTranslations('parent.alerts');
  const locale = useLocale();
  const [state, setState] = useState<State>('loading');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let alive = true;
    readState()
      .then((next) => {
        if (alive) setState(next);
      })
      .catch(() => {
        if (alive) setState('unsupported');
      });
    return () => {
      alive = false;
    };
  }, []);

  async function turnOn() {
    setBusy(true);
    setFailed(false);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== 'granted') {
        setState(permission === 'denied' ? 'blocked' : 'off');
        return;
      }
      const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' });
      await navigator.serviceWorker.ready;
      const subscription =
        (await registration.pushManager.getSubscription()) ??
        (await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(VAPID_PUBLIC_KEY) }));
      const result = await savePushSubscription({ ...subscription.toJSON(), locale });
      if (!result.ok) throw new Error(result.error);
      setState('on');
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setBusy(true);
    setFailed(false);
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await removePushSubscription(subscription.endpoint);
        await subscription.unsubscribe();
      }
      setState('off');
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  if (state === 'loading') return null;

  return (
    <Card>
      <CardHeader
        icon={state === 'on' ? <Bell className="size-5" /> : <BellOff className="size-5" />}
        tone={state === 'on' ? 'green' : 'blue'}
        title={state === 'iphone' ? t('iphoneTitle') : t('title')}
        hint={state === 'on' ? t('on') : t('body')}
      />
      <div className="mt-4 flex flex-col gap-3">
        {state === 'iphone' ? (
          <Notice tone="info" action={<Share aria-hidden className="mt-0.5 size-5 flex-none" />}>
            {t('iphoneSteps')}
          </Notice>
        ) : null}
        {state === 'unsupported' ? <Notice tone="info">{t('unsupported')}</Notice> : null}
        {state === 'blocked' ? <Notice tone="warn">{t('blocked')}</Notice> : null}
        {failed ? <Notice tone="error">{t('failed')}</Notice> : null}
        {state === 'off' ? (
          <Button variant="secondary" size="lg" block loading={busy} onClick={() => void turnOn()} icon={<Bell aria-hidden className="size-5" />}>
            {t('turnOn')}
          </Button>
        ) : null}
        {state === 'on' ? (
          <Button variant="ghost" size="lg" block loading={busy} onClick={() => void turnOff()} icon={<BellOff aria-hidden className="size-5" />}>
            {t('turnOff')}
          </Button>
        ) : null}
      </div>
    </Card>
  );
}
