'use client';

import { useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { LogIn } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import type { Locale } from '@/i18n/routing';
import { saveMyLocale } from '@/lib/actions/locale';
import { loginErrorKey } from '@/lib/auth/auth-errors';
import { DriverLoginResponse, PIN_PATTERN } from '@/lib/auth/driver-login-contract';
import { normalizeDigits, toE164 } from '@/lib/phone';
import { getBrowserSupabase } from '@/lib/supabase/client';

export type Who = 'parent' | 'driver' | 'staff';

/** After any successful login: remember the language, then open the right home screen. */
async function finishLogin(locale: Locale): Promise<void> {
  await saveMyLocale(locale);
  window.location.replace(`/${locale}`);
}

function onlyDigits(value: string, max: number): string {
  return normalizeDigits(value).replace(/\D/g, '').slice(0, max);
}

/** The login form for the role picked on the first screen (no tabs: one job per screen). */
export function LoginForm({ who }: { who: Who }) {
  return who === 'staff' ? <StaffLogin /> : <PinLogin who={who} />;
}

// ── Parent and driver: phone number + 4-digit PIN ───────────────────
// Parents chose their PIN on the one-time link from the school; drivers get theirs from the school.
function PinLogin({ who }: { who: 'parent' | 'driver' }) {
  const t = useTranslations('login');
  const locale = useLocale();
  const [phone, setPhone] = useState('');
  const [pin, setPin] = useState('');
  const [phoneError, setPhoneError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setError(null);
    setPhoneError(null);
    const normalized = toE164(phone);
    if (!normalized) {
      setPhoneError(t('errors.phoneInvalid'));
      return;
    }
    if (!PIN_PATTERN.test(pin)) {
      setError(t('errors.pinInvalid'));
      return;
    }
    setBusy(true);
    let result: DriverLoginResponse | null = null;
    try {
      const response = await fetch(who === 'parent' ? '/api/auth/parent-login' : '/api/auth/driver-login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: normalized, pin }),
      });
      const parsed = DriverLoginResponse.safeParse(await response.json());
      result = parsed.success ? parsed.data : null;
    } catch {
      setBusy(false);
      setError(t('errors.network'));
      return;
    }

    if (result?.ok) {
      await finishLogin(locale);
      return;
    }
    setBusy(false);
    setPin('');
    if (!result) setError(t('errors.generic'));
    else if (result.error === 'locked') setError(t('errors.locked', { minutes: result.minutes ?? 15 }));
    else if (result.error === 'pin_wrong') setError(t('errors.pinWrong'));
    else if (result.error === 'invalid') setError(t('errors.pinInvalid'));
    else if (result.error === 'rate_limited') setError(t('errors.tooManyRequests'));
    else setError(t('errors.generic'));
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Field
        label={t('phone')}
        hint={t('phoneHint')}
        error={phoneError}
        ltr
        type="tel"
        inputMode="tel"
        autoComplete="tel"
        placeholder="0750 123 4567"
        value={phone}
        onChange={(event) => setPhone(event.target.value)}
      />
      <Field
        label={t('pin')}
        hint={who === 'parent' ? t('pinHintParent') : t('pinHint')}
        error={error}
        ltr
        inputClassName="input-code"
        type="password"
        inputMode="numeric"
        autoComplete="off"
        maxLength={4}
        value={pin}
        onChange={(event) => setPin(onlyDigits(event.target.value, 4))}
      />
      <Button type="submit" size="lg" block loading={busy} icon={<LogIn aria-hidden className="size-5 rtl:-scale-x-100" />}>
        {busy ? t('submitting') : t('submit')}
      </Button>
      {who === 'parent' ? <p className="text-sm text-muted">{t('forgotPinParent')}</p> : null}
    </form>
  );
}

// ── Owner and school admins: email + password ───────────────────────
function StaffLogin() {
  const t = useTranslations('login');
  const locale = useLocale();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setEmailError(null);
    setPasswordError(null);
    const cleanEmail = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) {
      setEmailError(t('errors.emailInvalid'));
      return;
    }
    if (!password) {
      setPasswordError(t('errors.passwordRequired'));
      return;
    }
    setBusy(true);
    const { error } = await getBrowserSupabase().auth.signInWithPassword({ email: cleanEmail, password });
    if (error) {
      setBusy(false);
      setPasswordError(t(`errors.${loginErrorKey(error, 'password')}`));
      return;
    }
    await finishLogin(locale);
  }

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Field
        label={t('email')}
        error={emailError}
        ltr
        type="email"
        inputMode="email"
        autoComplete="username"
        placeholder="name@school.com"
        value={email}
        onChange={(event) => setEmail(event.target.value)}
      />
      <Field
        label={t('password')}
        error={passwordError}
        ltr
        type="password"
        autoComplete="current-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      <Button type="submit" size="lg" block loading={busy} icon={<LogIn aria-hidden className="size-5 rtl:-scale-x-100" />}>
        {busy ? t('submitting') : t('submit')}
      </Button>
    </form>
  );
}
