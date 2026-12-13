'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { ArrowRight, House, KeyRound, LogIn, ShieldCheck, Smartphone } from 'lucide-react';
import { HomePinForm } from '@/components/parent/HomePinForm';
import { Button, buttonClass } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { EmptyState } from '@/components/ui/States';
import { getMyHomeSetup } from '@/lib/actions/home';
import { saveMyLocale } from '@/lib/actions/locale';
import { checkJoinPhone, finishJoin, markJoinOpened } from '@/lib/actions/login-link';
import type { ActionFail } from '@/lib/actions/result';
import { fieldError, useErrorText } from '@/lib/actions/use-error-text';
import { ERBIL } from '@/lib/map/cities';
import type { HomeSetup } from '@/lib/parent/home-setup';
import { normalizeDigits } from '@/lib/phone';

function onlyDigits(value: string, max: number): string {
  return normalizeDigits(value).replace(/\D/g, '').slice(0, max);
}

/**
 * The parent's first login, from the school's one-time link:
 * 1) the phone number the school saved (5 wrong tries kill the link), 2) a 4-digit PIN, typed twice,
 * 3) their home pin (owner rule 2026-12-13: only the parent sets it; one pin for all their children).
 * Then they go on to the consent screen. A parent who closes the page before step 3 is sent back to it (/parent/home).
 */
export function JoinFlow({ token }: { token: string }) {
  const t = useTranslations('join');
  const th = useTranslations('myHome');
  const tl = useTranslations('login');
  const locale = useLocale();
  const errorText = useErrorText();
  const [step, setStep] = useState<'phone' | 'pin' | 'home'>('phone');
  const [setup, setSetup] = useState<HomeSetup | null>(null);
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [pinAgain, setPinAgain] = useState('');
  const [problem, setProblem] = useState<ActionFail | null>(null);
  const [mismatch, setMismatch] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dead, setDead] = useState(false);
  const [later, setLater] = useState(false);

  // "Link opened" for the school: sent from this phone's browser, so link previews do not count.
  useEffect(() => {
    void markJoinOpened(token).catch(() => undefined);
  }, [token]);

  function handle(result: ActionFail) {
    if (result.error === 'linkInvalid') setDead(true);
    else if (result.error === 'joinLoginLater') setLater(true);
    else setProblem(result);
  }

  async function checkPhone(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setBusy(true);
    try {
      const result = await checkJoinPhone({ token, phone });
      if (result.ok) setStep('pin');
      else handle(result);
    } catch {
      setProblem({ ok: false, error: 'generic' });
    } finally {
      setBusy(false);
    }
  }

  async function savePin(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setMismatch(false);
    if (pin.length !== 4) {
      setProblem({ ok: false, error: 'pinInvalid', field: 'pin' });
      return;
    }
    if (pin !== pinAgain) {
      setMismatch(true);
      return;
    }
    setBusy(true);
    try {
      const result = await finishJoin({ token, phone, pin });
      if (result.ok) {
        await saveMyLocale(locale);
        // Now logged in: set the home right away, with the PIN just chosen.
        const home = await getMyHomeSetup().catch(() => null);
        if (home?.ok) {
          setSetup(home.data);
          setStep('home');
          setBusy(false);
          return;
        }
        window.location.replace(`/${locale}`);
        return;
      }
      if (result.field === 'phone') {
        setStep('phone');
        setPin('');
        setPinAgain('');
      }
      handle(result);
    } catch {
      setProblem({ ok: false, error: 'generic' });
    }
    setBusy(false);
  }

  if (dead) {
    return (
      <Card>
        <EmptyState icon={<KeyRound className="size-7" />} tone="gray" title={t('invalidTitle')} body={t('invalidBody')} />
      </Card>
    );
  }

  if (later) {
    return (
      <Card>
        <EmptyState icon={<LogIn className="size-7" />} tone="green" title={t('savedTitle')} body={t('savedBody')} />
        <a href={`/${locale}/login?as=parent`} className={`${buttonClass('primary', 'lg')} mt-4 w-full`}>
          <LogIn aria-hidden className="size-5 rtl:-scale-x-100" />
          <span>{tl('submit')}</span>
        </a>
      </Card>
    );
  }

  const generalError = problem && !problem.field ? errorText(problem) : null;

  if (step === 'home' && setup) {
    return (
      <Card>
        <CardHeader icon={<House className="size-5" />} tone="green" title={th('joinTitle')} hint={th('joinBody')} />
        <div className="mt-4">
          <HomePinForm
            area={setup.area}
            initial={setup.home ? { lat: setup.home.lat, lng: setup.home.lng } : null}
            fallbackCenter={setup.area ?? ERBIL}
            pin={pin}
            onSaved={() => window.location.replace(`/${locale}`)}
          />
        </div>
      </Card>
    );
  }

  return (
    <>
      {step === 'phone' ? (
        <Card>
          <CardHeader icon={<Smartphone className="size-5" />} tone="blue" title={t('phoneStep')} hint={t('phoneBody')} />
          <form onSubmit={checkPhone} noValidate className="mt-4 flex flex-col gap-4">
            <Field
              label={tl('phone')}
              hint={tl('phoneHint')}
              error={fieldError(problem, 'phone', errorText)}
              ltr
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              placeholder="0750 123 4567"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
            <Button
              type="submit"
              size="lg"
              block
              loading={busy}
              icon={<ArrowRight aria-hidden className="size-5 rtl:-scale-x-100" />}
            >
              {busy ? t('checking') : t('next')}
            </Button>
          </form>
        </Card>
      ) : (
        <Card>
          <CardHeader icon={<KeyRound className="size-5" />} tone="lime" title={t('pinStep')} hint={t('pinBody')} />
          <form onSubmit={savePin} noValidate className="mt-4 flex flex-col gap-4">
            <Field
              label={t('pin')}
              hint={t('pinHint')}
              error={fieldError(problem, 'pin', errorText)}
              ltr
              inputClassName="input-code"
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={4}
              autoFocus
              value={pin}
              onChange={(event) => setPin(onlyDigits(event.target.value, 4))}
            />
            <Field
              label={t('pinAgain')}
              error={mismatch ? t('pinMismatch') : null}
              ltr
              inputClassName="input-code"
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              maxLength={4}
              value={pinAgain}
              onChange={(event) => setPinAgain(onlyDigits(event.target.value, 4))}
            />
            <Button type="submit" size="lg" block loading={busy} icon={<LogIn aria-hidden className="size-5 rtl:-scale-x-100" />}>
              {busy ? t('finishing') : t('finish')}
            </Button>
          </form>
        </Card>
      )}
      {generalError ? <Notice tone="error">{generalError}</Notice> : null}
      <p className="flex items-start gap-2 text-sm text-muted">
        <ShieldCheck aria-hidden className="mt-0.5 size-4 flex-none text-ok" />
        {t('privacy')}
      </p>
    </>
  );
}
