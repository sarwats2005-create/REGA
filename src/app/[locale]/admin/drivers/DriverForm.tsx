'use client';

import { useId, useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { KeyRound, PenLine, SteeringWheel } from 'lucide-react';
import { PinBoxes } from '@/components/admin/PinBoxes';
import { SaveBar } from '@/components/admin/SaveBar';
import { InviteBox } from '@/components/admin/InviteBox';
import { SectionCard } from '@/components/admin/SectionCard';
import { Button } from '@/components/ui/Button';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card, CardHeader } from '@/components/ui/Card';
import { Field } from '@/components/ui/Field';
import { NameField } from '@/components/ui/NameField';
import { Notice } from '@/components/ui/Notice';
import { useRouter } from '@/i18n/navigation';
import { saveDriver } from '@/lib/actions/drivers';
import { toE164 } from '@/lib/phone';
import type { ActionFail } from '@/lib/actions/result';
import { fieldError, useErrorText } from '@/lib/actions/use-error-text';

export interface DriverValues {
  id: string;
  fullName: string;
  phone: string;
}

/** Add or change a driver. They log in with their phone and the 4-digit PIN set here. */
export function DriverForm({ driver }: { driver?: DriverValues }) {
  const t = useTranslations('drivers');
  const tc = useTranslations('common');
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
  const formId = useId();
  const [base, setBase] = useState({ fullName, phone });
  const dirty = !isNew && (fullName !== base.fullName || phone !== base.phone || pin !== '');
  function undo() {
    setFullName(base.fullName);
    setPhone(base.phone);
    setPin('');
    setProblem(null);
  }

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
      setBase({ fullName, phone });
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
    const e164 = toE164(login.phone);
    return (
      <div className="flex flex-col gap-4">
        <Card>
          <CardHeader icon={<SteeringWheel className="size-5" />} tone="green" title={isNew ? t('created') : t('pinChanged')} />
          <div className="mt-4 flex flex-col gap-3">
            <p className="text-sm text-muted">{t('pinOnce')}</p>
            <p className="inset disp num text-center text-4xl tracking-[0.3em]" dir="ltr">
              {login.pin}
            </p>
            <CopyButton text={login.pin} label={t('copyPin')} />
            <Notice tone="warn">{t('pinHintTell')}</Notice>
          </div>
        </Card>
        {e164 ? <InviteBox kind="driver" profileId={login.id} name={fullName} phone={e164} invitedAt={null} /> : null}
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
    );
  }

  const err = (field: string) => fieldError(problem, field, errorText);
  const general = problem && !problem.field ? errorText(problem) : null;

  return (
    <form id={formId} onSubmit={submit} noValidate className="flex flex-col gap-4">
      <SectionCard icon={<PenLine className="size-4" />} title={t('details')}>
        <NameField
          label={t('name')}
          value={fullName}
          error={err('fullName')}
          onValue={(value) => {
            setSaved(false);
            setFullName(value);
          }}
        />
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
          onChange={(e) => {
            setSaved(false);
            setPhone(e.target.value);
          }}
        />
      </SectionCard>
      <SectionCard icon={<KeyRound className="size-4" />} title={isNew ? t('pin') : t('newPin')}>
        <PinBoxes
          hideLabel
          label={isNew ? t('pin') : t('newPin')}
          hint={isNew ? t('pinHint') : t('pinHintEdit')}
          error={err('pin')}
          value={pin}
          onChange={(next) => {
            setSaved(false);
            setPin(next);
          }}
        />
      </SectionCard>
      {general ? <Notice tone="error">{general}</Notice> : null}
      {isNew ? (
        <Button type="submit" size="lg" block loading={busy}>
          {busy ? tc('saving') : t('addButton')}
        </Button>
      ) : (
        <SaveBar formId={formId} dirty={dirty} busy={busy} saved={saved} onUndo={undo} />
      )}
    </form>
  );
}

function CopyButton({ text, label }: { text: string; label: string }) {
  const t = useTranslations('share');
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="secondary"
      block
      onClick={() =>
        void navigator.clipboard
          .writeText(text)
          .then(() => {
            setCopied(true);
            window.setTimeout(() => setCopied(false), 2500);
          })
          .catch(() => undefined)
      }
      icon={<KeyRound aria-hidden className="size-5" />}
    >
      {copied ? t('copied') : label}
    </Button>
  );
}
