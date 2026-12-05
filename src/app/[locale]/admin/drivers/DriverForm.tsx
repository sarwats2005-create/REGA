'use client';

import { useState, type FormEvent } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { SteeringWheel } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card, CardHeader } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { ShareBox } from '@/components/ui/ShareBox';
import { useRouter } from '@/i18n/navigation';
import { saveDriver } from '@/lib/actions/drivers';
import type { ActionFail } from '@/lib/actions/result';
import { fieldError, useErrorText } from '@/lib/actions/use-error-text';
import { normalizeDigits } from '@/lib/phone';

export interface DriverValues {
  id: string;
  fullName: string;
  phone: string;
}

/** Add or change a driver. They log in with their phone and the 4-digit PIN set here. */
export function DriverForm({ driver }: { driver?: DriverValues }) {
  const t = useTranslations('drivers');
  const tc = useTranslations('common');
  const locale = useLocale();
  const errorText = useErrorText();
  const router = useRouter();
  const isNew = !driver;

  const [fullName, setFullName] = useState(driver?.fullName ?? '');
  const [phone, setPhone] = useState(driver?.phone ?? '');
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ActionFail | null>(null);
  const [saved, setSaved] = useState(false);
  const [login, setLogin] = useState<{ id: string; phone: string; pin: string } | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    setSaved(false);
    try {
      const result = await saveDriver({ id: driver?.id ?? null, fullName, phone, pin });
      if (!result.ok) {
        setProblem(result);
        return;
      }
      if (pin) setLogin({ id: result.data.id, phone, pin });
      else setSaved(true);
      setPin('');
      router.refresh();
    } catch {
      setProblem({ ok: false, error: 'generic' });
    } finally {
      setBusy(false);
    }
  }

  if (login) {
    const message = t('shareMessage', { url: `${window.location.origin}/${locale}/login`, phone: login.phone, pin: login.pin });
    return (
      <Card>
        <CardHeader icon={<SteeringWheel className="size-5" />} tone="green" title={isNew ? t('created') : t('pinChanged')} />
        <div className="mt-4 flex flex-col gap-4">
          <Notice tone="info">{t('shareHint')}</Notice>
          <ShareBox shown={`${login.phone} · PIN ${login.pin}`} message={message} whatsappPhone={login.phone} />
          {isNew ? (
            <ButtonLink href={`/admin/drivers/${login.id}`} variant="secondary" block>
              {t('openDriver')}
            </ButtonLink>
          ) : (
            <Button variant="ghost" block onClick={() => setLogin(null)}>
              {tc('done')}
            </Button>
          )}
        </div>
      </Card>
    );
  }

  const err = (field: string) => fieldError(problem, field, errorText);
  const general = problem && !problem.field ? errorText(problem) : null;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <Card>
        <CardHeader icon={<SteeringWheel className="size-5" />} tone="blue" title={t('details')} />
        <div className="mt-4 flex flex-col gap-4">
          <Field label={t('name')} value={fullName} error={err('fullName')} onChange={(e) => setFullName(e.target.value)} autoComplete="off" />
          <Field
            label={t('phone')}
            hint={isNew ? t('phoneHint') : t('phoneHintEdit')}
            type="tel"
            inputMode="tel"
            ltr
            autoComplete="off"
            placeholder="0750 123 4567"
            value={phone}
            error={err('phone')}
            onChange={(e) => setPhone(e.target.value)}
          />
          <Field
            label={isNew ? t('pin') : t('newPin')}
            hint={isNew ? t('pinHint') : t('pinHintEdit')}
            inputMode="numeric"
            autoComplete="off"
            ltr
            inputClassName="input-code"
            maxLength={4}
            value={pin}
            error={err('pin')}
            onChange={(e) => setPin(normalizeDigits(e.target.value).replace(/\D/g, '').slice(0, 4))}
          />
        </div>
      </Card>
      {general ? <Notice tone="error">{general}</Notice> : null}
      {saved ? <Notice tone="success">{tc('saved')}</Notice> : null}
      <Button type="submit" size="lg" block loading={busy}>
        {busy ? tc('saving') : isNew ? t('addButton') : tc('save')}
      </Button>
    </form>
  );
}
