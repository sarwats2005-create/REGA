'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { useRouter } from '@/i18n/navigation';
import type { ActionFail } from '@/lib/actions/result';
import { saveRoute } from '@/lib/actions/routes';
import { fieldError, useErrorText } from '@/lib/actions/use-error-text';
import { defaultRouteStart, type SchoolHours } from '@/lib/school-hours';
import { RouteDetailsFields, RouteFitNotice, type BusOption, type DriverOption, type RouteDetailsValues } from './RouteDetails';

/** Add a route: name, morning/afternoon, start time, bus and driver. Stops are added on the next screen. */
export function RouteForm({ buses, drivers, hours }: { buses: BusOption[]; drivers: DriverOption[]; hours: SchoolHours }) {
  const t = useTranslations('routes');
  const tc = useTranslations('common');
  const errorText = useErrorText();
  const router = useRouter();

  const [values, setValues] = useState<RouteDetailsValues>({
    name: '',
    type: 'morning',
    startTime: defaultRouteStart('morning', hours),
    busId: '',
    driverId: '',
  });
  // Until the admin picks a time, Morning / Afternoon also moves the time to fit the school hours.
  const [timeTouched, setTimeTouched] = useState(false);
  function change(next: RouteDetailsValues) {
    if (next.startTime !== values.startTime) setTimeTouched(true);
    else if (next.type !== values.type && !timeTouched) next = { ...next, startTime: defaultRouteStart(next.type, hours) };
    setValues(next);
  }
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ActionFail | null>(null);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    try {
      const result = await saveRoute({
        id: null,
        name: values.name,
        type: values.type,
        startTime: values.startTime,
        busId: values.busId || null,
        driverId: values.driverId || null,
      });
      if (!result.ok) {
        setProblem(result);
        return;
      }
      router.push(`/admin/routes/${result.data.id}`);
    } catch {
      setProblem({ ok: false, error: 'generic' });
    } finally {
      setBusy(false);
    }
  }

  const general = problem && !problem.field ? errorText(problem) : null;

  return (
    <form onSubmit={submit} noValidate className="flex flex-col gap-4">
      <RouteDetailsFields
        values={values}
        onChange={change}
        errors={{ name: fieldError(problem, 'name', errorText), startTime: fieldError(problem, 'startTime', errorText) }}
        buses={buses}
        drivers={drivers}
        hours={hours}
      />
      <RouteFitNotice type={values.type} startTime={values.startTime} hours={hours} />
      {general ? <Notice tone="error">{general}</Notice> : null}
      <Button type="submit" size="lg" block loading={busy}>
        {busy ? tc('saving') : t('addButton')}
      </Button>
    </form>
  );
}
