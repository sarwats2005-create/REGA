'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Route } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Field, SelectField } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { useRouter } from '@/i18n/navigation';
import type { ActionFail } from '@/lib/actions/result';
import { saveRoute } from '@/lib/actions/routes';
import { fieldError, useErrorText } from '@/lib/actions/use-error-text';
import type { RouteType } from '@/types/database';

export interface RouteValues {
  id: string;
  name: string;
  type: RouteType;
  startTime: string;
  busId: string | null;
  driverId: string | null;
}

/** A route's name, morning/afternoon, start time, bus and driver. */
export function RouteForm({
  route,
  buses,
  drivers,
}: {
  route?: RouteValues;
  buses: { id: string; plate: string }[];
  drivers: { id: string; fullName: string }[];
}) {
  const t = useTranslations('routes');
  const tc = useTranslations('common');
  const errorText = useErrorText();
  const router = useRouter();
  const isNew = !route;

  const [name, setName] = useState(route?.name ?? '');
  const [type, setType] = useState<RouteType>(route?.type ?? 'morning');
  const [startTime, setStartTime] = useState(route?.startTime ?? '07:00');
  const [busId, setBusId] = useState(route?.busId ?? '');
  const [driverId, setDriverId] = useState(route?.driverId ?? '');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ActionFail | null>(null);
  const [saved, setSaved] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    setSaved(false);
    try {
      const result = await saveRoute({
        id: route?.id ?? null,
        name,
        type,
        startTime,
        busId: busId || null,
        driverId: driverId || null,
      });
      if (!result.ok) {
        setProblem(result);
        return;
      }
      if (isNew) router.push(`/admin/routes/${result.data.id}`);
      else {
        setSaved(true);
        router.refresh();
      }
    } catch {
      setProblem({ ok: false, error: 'generic' });
    } finally {
      setBusy(false);
    }
  }

  const err = (field: string) => fieldError(problem, field, errorText);
  const general = problem && !problem.field ? errorText(problem) : null;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <Card>
        <CardHeader icon={<Route className="size-5" />} tone="blue" title={t('details')} />
        <div className="mt-4 flex flex-col gap-4">
          <Field label={t('name')} hint={t('nameHint')} value={name} error={err('name')} onChange={(e) => setName(e.target.value)} autoComplete="off" />
          <SelectField
            label={t('type')}
            value={type}
            onChange={(e) => setType(e.target.value === 'afternoon' ? 'afternoon' : 'morning')}
            options={[
              { value: 'morning', label: t('types.morning') },
              { value: 'afternoon', label: t('types.afternoon') },
            ]}
          />
          <Field
            label={t('startTime')}
            hint={t('startTimeHint')}
            type="time"
            ltr
            value={startTime}
            error={err('startTime')}
            onChange={(e) => setStartTime(e.target.value)}
          />
          <SelectField
            label={t('bus')}
            value={busId}
            hint={buses.length === 0 ? t('noBusesYet') : undefined}
            onChange={(e) => setBusId(e.target.value)}
            options={[{ value: '', label: t('chooseLater') }, ...buses.map((b) => ({ value: b.id, label: b.plate }))]}
          />
          <SelectField
            label={t('driver')}
            value={driverId}
            hint={drivers.length === 0 ? t('noDriversYet') : undefined}
            onChange={(e) => setDriverId(e.target.value)}
            options={[{ value: '', label: t('chooseLater') }, ...drivers.map((d) => ({ value: d.id, label: d.fullName }))]}
          />
        </div>
      </Card>
      {general ? <Notice tone="error">{general}</Notice> : null}
      {saved ? <Notice tone="success">{tc('saved')}</Notice> : null}
      <Button type="submit" size="lg" block loading={busy} variant={isNew ? 'primary' : 'secondary'}>
        {busy ? tc('saving') : isNew ? t('addButton') : t('saveDetails')}
      </Button>
    </form>
  );
}
