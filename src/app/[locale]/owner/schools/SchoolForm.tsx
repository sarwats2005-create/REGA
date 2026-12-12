'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { School, UserPlus } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card, CardHeader } from '@/components/ui/Card';
import { Field, SelectField } from '@/components/ui/Field';
import { NameField } from '@/components/ui/NameField';
import { Notice } from '@/components/ui/Notice';
import { useRouter } from '@/i18n/navigation';
import { localeNames, locales, type Locale } from '@/i18n/routing';
import { saveSchool, type NewAdmin } from '@/lib/actions/owner';
import type { ActionError, ActionFail } from '@/lib/actions/result';
import { fieldError, useErrorText } from '@/lib/actions/use-error-text';
import { PLANS } from '@/lib/validation';
import { AdminCredentials } from './AdminCredentials';

export interface SchoolValues {
  id: string;
  name: string;
  city: string;
  plan: string;
  busLimit: number;
  active: boolean;
  defaultLocale: Locale;
}

type Plan = (typeof PLANS)[number];
const asPlan = (plan: string): Plan => (PLANS.includes(plan as Plan) ? (plan as Plan) : 'trial');

/** Add a school (with its first admin) or change a school's details. */
export function SchoolForm({ school }: { school?: SchoolValues }) {
  const t = useTranslations('owner');
  const tc = useTranslations('common');
  const errorText = useErrorText();
  const router = useRouter();
  const isNew = !school;

  const [name, setName] = useState(school?.name ?? '');
  const [city, setCity] = useState(school?.city ?? '');
  const [plan, setPlan] = useState<Plan>(asPlan(school?.plan ?? 'trial'));
  const [busLimit, setBusLimit] = useState(String(school?.busLimit ?? 2));
  const [active, setActive] = useState(school?.active ?? true);
  const [defaultLocale, setDefaultLocale] = useState<Locale>(school?.defaultLocale ?? 'ckb');
  const [adminName, setAdminName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ActionFail | null>(null);
  const [saved, setSaved] = useState(false);
  const [created, setCreated] = useState<{ id: string; admin: NewAdmin | null; adminError: string | null } | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setProblem(null);
    setSaved(false);
    const limit = Number.parseInt(busLimit, 10);
    if (!Number.isFinite(limit)) {
      setProblem({ ok: false, error: 'busLimitInvalid', field: 'busLimit' });
      return;
    }
    setBusy(true);
    try {
      const result = await saveSchool(
        { id: school?.id ?? null, name, city, plan, busLimit: limit, active, defaultLocale },
        isNew ? { fullName: adminName, email: adminEmail } : undefined,
      );
      if (!result.ok) {
        setProblem(result);
        return;
      }
      if (!isNew) {
        setSaved(true);
        router.refresh();
      } else if (result.data.admin || result.data.adminError) {
        setCreated(result.data);
      } else {
        router.push(`/owner/schools/${result.data.id}`);
      }
    } catch {
      setProblem({ ok: false, error: 'generic' });
    } finally {
      setBusy(false);
    }
  }

  if (created) {
    return (
      <Card>
        <CardHeader icon={<School className="size-5" />} tone="green" title={t('schoolCreated')} />
        <div className="mt-4 flex flex-col gap-4">
          {created.admin ? (
            <AdminCredentials email={created.admin.email} password={created.admin.tempPassword} />
          ) : (
            <Notice tone="error">
              {t('adminFailed', { reason: errorText({ ok: false, error: (created.adminError ?? 'generic') as ActionError }) })}
            </Notice>
          )}
          <ButtonLink href={`/owner/schools/${created.id}`} size="lg" block>
            {t('openSchool')}
          </ButtonLink>
        </div>
      </Card>
    );
  }

  const general = problem && !problem.field ? errorText(problem) : null;
  const err = (field: string) => fieldError(problem, field, errorText);

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-6">
      <Card>
        <CardHeader icon={<School className="size-5" />} title={t('schoolDetails')} />
        <div className="mt-4 flex flex-col gap-4">
          <Field label={t('name')} value={name} error={err('name')} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          <Field label={t('city')} hint={t('cityHint')} value={city} onChange={(e) => setCity(e.target.value)} autoComplete="off" />
          <SelectField
            label={t('plan')}
            value={plan}
            onChange={(e) => setPlan(asPlan(e.target.value))}
            options={PLANS.map((value) => ({ value, label: t(`plans.${value}`) }))}
          />
          <Field
            label={t('busLimit')}
            hint={t('busLimitHint')}
            type="number"
            inputMode="numeric"
            min={0}
            max={500}
            ltr
            value={busLimit}
            error={err('busLimit')}
            onChange={(e) => setBusLimit(e.target.value)}
          />
          <SelectField
            label={t('language')}
            hint={t('languageHint')}
            value={defaultLocale}
            onChange={(e) => setDefaultLocale(e.target.value as Locale)}
            options={locales.map((value) => ({ value, label: localeNames[value] }))}
          />
          <label className="check-row">
            <input type="checkbox" checked={active} onChange={(e) => setActive(e.target.checked)} />
            <span className="flex flex-col">
              <span className="font-semibold">{t('activeLabel')}</span>
              <span className="text-sm text-muted">{t('activeHint')}</span>
            </span>
          </label>
        </div>
      </Card>

      {isNew ? (
        <Card>
          <CardHeader icon={<UserPlus className="size-5" />} tone="purple" title={t('firstAdmin')} hint={t('firstAdminHint')} />
          <div className="mt-4 flex flex-col gap-4">
            <NameField label={t('adminName')} value={adminName} error={err('adminName')} onValue={setAdminName} />
            <Field
              label={t('adminEmail')}
              type="email"
              inputMode="email"
              ltr
              autoComplete="off"
              value={adminEmail}
              error={err('adminEmail')}
              onChange={(e) => setAdminEmail(e.target.value)}
            />
          </div>
        </Card>
      ) : null}

      {general ? <Notice tone="error">{general}</Notice> : null}
      {saved ? <Notice tone="success">{tc('saved')}</Notice> : null}
      <Button type="submit" size="lg" block loading={busy}>
        {busy ? tc('saving') : isNew ? t('create') : tc('save')}
      </Button>
    </form>
  );
}
