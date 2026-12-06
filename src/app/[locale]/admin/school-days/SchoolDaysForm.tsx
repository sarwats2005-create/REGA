'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { CalendarDays, Check } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Notice } from '@/components/ui/Notice';
import { saveSchoolDays } from '@/lib/actions/school';
import type { ActionFail } from '@/lib/actions/result';
import { useErrorText } from '@/lib/actions/use-error-text';

/** The week as schools in Iraq see it: Saturday first. 0 = Sunday … 6 = Saturday. */
const WEEK = [6, 0, 1, 2, 3, 4, 5] as const;
const DAY_KEY = ['d0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6'] as const;

export function SchoolDaysForm({ initial }: { initial: number[] }) {
  const t = useTranslations('schoolDays');
  const errorText = useErrorText();
  const [days, setDays] = useState<Set<number>>(() => new Set(initial));
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<ActionFail | null>(null);

  function toggle(day: number) {
    setSaved(false);
    setDays((current) => {
      const next = new Set(current);
      if (next.has(day)) next.delete(day);
      else next.add(day);
      return next;
    });
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setProblem(null);
    setSaved(false);
    try {
      const result = await saveSchoolDays([...days].sort((a, b) => a - b));
      if (!result.ok) setProblem(result);
      else setSaved(true);
    } catch {
      setProblem({ ok: false, error: 'generic' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader
        icon={<CalendarDays className="size-5" />}
        tone="blue"
        title={t('title')}
        hint={t('count', { count: days.size })}
      />
      <form onSubmit={submit} className="mt-4 flex flex-col gap-4">
        <p className="text-muted">{t('hint')}</p>
        <div className="flex flex-wrap gap-2" role="group" aria-label={t('title')}>
          {WEEK.map((day) => {
            const on = days.has(day);
            return (
              <button key={day} type="button" className="chip" aria-pressed={on} onClick={() => toggle(day)}>
                {on ? <Check aria-hidden className="size-4" /> : null}
                {t(DAY_KEY[day])}
              </button>
            );
          })}
        </div>
        {days.size === 0 ? <Notice tone="warn">{t('none')}</Notice> : null}
        {saved ? <Notice tone="success">{t('saved')}</Notice> : null}
        {problem ? <Notice tone="error">{errorText(problem)}</Notice> : null}
        <Button type="submit" size="lg" block loading={busy}>
          {busy ? t('saving') : t('save')}
        </Button>
      </form>
    </Card>
  );
}
