'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { CircleCheck, LinkIcon, LogIn, Phone } from 'lucide-react';
import { PinBoxes } from '@/components/admin/PinBoxes';
import { Button } from '@/components/ui/Button';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card, CardHeader } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { EmptyState } from '@/components/ui/States';
import { saveMyLocale } from '@/lib/actions/locale';
import { checkLinkPhone, finishLink, markLinkOpened, type LinkStepResult } from '@/lib/actions/login-link';
import { toE164 } from '@/lib/phone';

type Step = 'phone' | 'pin' | 'dead' | 'pinSaved';

/**
 * First login of a parent: 1) type the phone the school saved, 2) choose a 4-digit PIN (twice).
 * Then the parent is logged in and goes on to the consent screen.
 */
export function JoinFlow({ token }: { token: string }) {
  const t = useTranslations('join');
  const tl = useTranslations('login');
  const locale = useLocale();
  const [step, setStep] = useState<Step>('phone');
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [pinAgain, setPinAgain] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Counts as "opened" only on a real phone (a WhatsApp preview runs no script).
  useEffect(() => {
    void markLinkOpened(token).catch(() => undefined);
  }, [token]);

  function show(result: LinkStepResult): void {
    switch (result.status) {
      case 'wrongPhone':
        setError(t('wrongPhone', { count: result.triesLeft }));
        break;
      case 'dead':
        setStep('dead');
        break;
      case 'pinSaved':
        setStep('pinSaved');
        break;
      case 'phoneInvalid':
        setError(tl('errors.phoneInvalid'));
        break;
      case 'pinInvalid':
        setError(tl('errors.pinInvalid'));
        break;
      case 'pinMismatch':
        setError(t('pinMismatch'));
        break;
      default:
        setError(tl('errors.generic'));
    }
  }

  async function checkPhone(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (!toE164(phone)) {
      setError(tl('errors.phoneInvalid'));
      return;
    }
    setBusy(true);
    try {
      const result = await checkLinkPhone(token, phone);
      if (result.status === 'ok') setStep('pin');
      else show(result);
    } catch {
      setError(tl('errors.network'));
    } finally {
      setBusy(false);
    }
  }

  async function savePin(event: FormEvent) {
    event.preventDefault();
    setError(null);
    if (pin.length !== 4) {
      setError(tl('errors.pinInvalid'));
      return;
    }
    if (pin !== pinAgain) {
      setError(t('pinMismatch'));
      return;
    }
    setBusy(true);
    try {
      const result = await finishLink(token, phone, pin, pinAgain);
      if (result.status === 'ok') {
        await saveMyLocale(locale);
        // Full reload: the home screen sends a new parent to the consent screen first.
        window.location.replace(`/${locale}`);
        return;
      }
      show(result);
      setBusy(false);
    } catch {
      setError(tl('errors.network'));
      setBusy(false);
    }
  }

  if (step === 'dead') {
    return (
      <Card>
        <EmptyState
          icon={<LinkIcon className="size-7" />}
          tone="gray"
          title={t('deadTitle')}
          body={t('deadBody')}
          action={
            <ButtonLink href="/login?as=parent" variant="secondary" icon={<LogIn aria-hidden className="size-5 rtl:-scale-x-100" />}>
              {t('goLogin')}
            </ButtonLink>
          }
        />
      </Card>
    );
  }

  if (step === 'pinSaved') {
    return (
      <Card>
        <EmptyState
          icon={<CircleCheck className="size-7" />}
          tone="green"
          title={t('pinSavedTitle')}
          body={t('pinSavedBody')}
          action={
            <ButtonLink href="/login?as=parent" size="lg" icon={<LogIn aria-hidden className="size-5 rtl:-scale-x-100" />}>
              {t('goLogin')}
            </ButtonLink>
          }
        />
      </Card>
    );
  }

  if (step === 'phone') {
    return (
      <Card>
        <CardHeader icon={<Phone className="size-5" />} title={t('phoneStep')} />
        <form onSubmit={checkPhone} noValidate className="flex flex-col gap-4">
          <p className="text-muted">{t('phoneIntro')}</p>
          <Field
            label={tl('phone')}
            hint={tl('phoneHint')}
            error={error}
            ltr
            type="tel"
            inputMode="tel"
            autoComplete="tel"
            placeholder="0750 123 4567"
            value={phone}
            onChange={(event) => setPhone(event.target.value)}
          />
          <Button type="submit" size="lg" block loading={busy}>
            {busy ? t('checking') : t('next')}
          </Button>
        </form>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader icon={<LogIn className="size-5 rtl:-scale-x-100" />} title={t('pinStep')} />
      <form onSubmit={savePin} noValidate className="flex flex-col gap-4">
        <p className="text-muted">{t('pinIntro')}</p>
        <PinBoxes label={t('pin')} value={pin} onChange={setPin} />
        <PinBoxes label={t('pinAgain')} value={pinAgain} onChange={setPinAgain} error={error} />
        <Notice tone="info">{t('pinRemember')}</Notice>
        <Button type="submit" size="lg" block loading={busy} icon={<LogIn aria-hidden className="size-5 rtl:-scale-x-100" />}>
          {busy ? tl('submitting') : t('savePin')}
        </Button>
      </form>
    </Card>
  );
}
