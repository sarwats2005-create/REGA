'use client';

import { useState, type FormEvent } from 'react';
import { useLocale, useNow, useTranslations } from 'next-intl';
import { Bus, LogIn, School, Send, Users } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import type { Locale } from '@/i18n/routing';
import { saveMyLocale } from '@/lib/actions/locale';
import { loginErrorKey, type LoginErrorKey } from '@/lib/auth/auth-errors';
import { DriverLoginResponse, PIN_PATTERN } from '@/lib/auth/driver-login-contract';
import { formatPhone, normalizeDigits, toE164 } from '@/lib/phone';
import { getBrowserSupabase } from '@/lib/supabase/client';

type Who = 'parent' | 'driver' | 'staff';

const TABS = [
  { key: 'parent', label: 'tabParent', Icon: Users },
  { key: 'driver', label: 'tabDriver', Icon: Bus },
  { key: 'staff', label: 'tabStaff', Icon: School },
] as const;

/** After any successful login: remember the language, then open the right home screen. */
async function finishLogin(locale: Locale): Promise<void> {
  await saveMyLocale(locale);
  window.location.replace(`/${locale}`);
}

function onlyDigits(value: string, max: number): string {
  return normalizeDigits(value).replace(/\D/g, '').slice(0, max);
}

/** Wraps a phone number so it reads left-to-right inside Kurdish/Arabic sentences. */
function isolate(text: string): string {
  return `⁦${text}⁩`;
}

export function LoginForm() {
  const t = useTranslations('login');
  const [who, setWho] = useState<Who>('parent');

  return (
    <div className="surface p-4 md:p-6">
      <p id="login-who" className="mb-3 font-semibold text-muted">
        {t('subtitle')}
      </p>
      <div role="tablist" aria-labelledby="login-who" className="segmented">
        {TABS.map(({ key, label, Icon }) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={`tab-${key}`}
            aria-selected={who === key}
            aria-controls={`panel-${key}`}
            onClick={() => setWho(key)}
            className="segment"
          >
            <Icon aria-hidden className="size-5" />
            <span>{t(label)}</span>
          </button>
        ))}
      </div>

      <div role="tabpanel" id={`panel-${who}`} aria-labelledby={`tab-${who}`} className="mt-5">
        {who === 'parent' ? <ParentLogin /> : who === 'driver' ? <DriverLogin /> : <StaffLogin />}
      </div>
    </div>
  );
}

// ── Parent: phone number → SMS code ─────────────────────────────────
function ParentLogin() {
  const t = useTranslations('login');
  const locale = useLocale();
  const now = useNow({ updateInterval: 1000 });
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [e164, setE164] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<LoginErrorKey | 'phoneInvalid' | 'codeInvalid' | null>(null);
  const [busy, setBusy] = useState(false);
  const [resendAt, setResendAt] = useState(0);
  const wait = Math.max(0, Math.ceil((resendAt - now.getTime()) / 1000));

  async function sendCode(event?: FormEvent) {
    event?.preventDefault();
    setError(null);
    const normalized = toE164(phone);
    if (!normalized) {
      setError('phoneInvalid');
      return;
    }
    setBusy(true);
    const { error: authError } = await getBrowserSupabase().auth.signInWithOtp({
      phone: normalized,
      options: { shouldCreateUser: false, channel: 'sms' },
    });
    setBusy(false);
    if (authError) {
      setError(loginErrorKey(authError, 'otp-send'));
      return;
    }
    setE164(normalized);
    setCode('');
    setStep('code');
    setResendAt(Date.now() + 60_000);
  }

  async function verify(token: string) {
    setError(null);
    if (token.length !== 6) {
      setError('codeInvalid');
      return;
    }
    setBusy(true);
    const { error: authError } = await getBrowserSupabase().auth.verifyOtp({ phone: e164, token, type: 'sms' });
    if (authError) {
      setBusy(false);
      setError(loginErrorKey(authError, 'otp-verify'));
      return;
    }
    await finishLogin(locale);
  }

  const errorText = error ? t(`errors.${error}`) : null;

  if (step === 'phone') {
    return (
      <form onSubmit={sendCode} noValidate className="flex flex-col gap-4">
        <Field
          label={t('phone')}
          hint={t('phoneHint')}
          error={errorText}
          ltr
          type="tel"
          inputMode="tel"
          autoComplete="tel"
          placeholder="0750 123 4567"
          value={phone}
          onChange={(event) => setPhone(event.target.value)}
        />
        <Button type="submit" size="lg" block loading={busy} icon={<Send aria-hidden className="size-5 rtl:-scale-x-100" />}>
          {busy ? t('sending') : t('sendCode')}
        </Button>
      </form>
    );
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        void verify(code);
      }}
      noValidate
      className="flex flex-col gap-4"
    >
      <p className="inset text-sm">{t('codeSent', { phone: isolate(formatPhone(e164)) })}</p>
      <Field
        label={t('code')}
        error={errorText}
        ltr
        inputClassName="input-code"
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={6}
        autoFocus
        value={code}
        onChange={(event) => {
          const next = onlyDigits(event.target.value, 6);
          setCode(next);
          // Log in as soon as all 6 digits are there (like native apps).
          if (next.length === 6 && !busy) void verify(next);
        }}
      />
      <Button type="submit" size="lg" block loading={busy} icon={<LogIn aria-hidden className="size-5 rtl:-scale-x-100" />}>
        {busy ? t('verifying') : t('verify')}
      </Button>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setStep('phone');
            setError(null);
          }}
        >
          {t('changePhone')}
        </Button>
        <Button variant="ghost" size="sm" disabled={wait > 0 || busy} onClick={() => void sendCode()}>
          {wait > 0 ? t('resendIn', { seconds: wait }) : t('resend')}
        </Button>
      </div>
    </form>
  );
}

// ── Driver: phone number + 4-digit PIN ──────────────────────────────
function DriverLogin() {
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
      const response = await fetch('/api/auth/driver-login', {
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
        hint={t('pinHint')}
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
