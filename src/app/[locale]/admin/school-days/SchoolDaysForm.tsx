'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { SaveBar } from '@/components/admin/SaveBar';
import { SectionCard } from '@/components/admin/SectionCard';
import { Clock01, Info } from '@/components/icons/animated';
import { Notice } from '@/components/ui/Notice';
import { TimePicker } from '@/components/ui/TimePicker';
import type { ActionFail } from '@/lib/actions/result';
import { saveSchoolDays, saveSchoolHours } from '@/lib/actions/school';
import { useErrorText } from '@/lib/actions/use-error-text';
import { hoursText, type SchoolHours } from '@/lib/school-hours';

/** The week as schools in Iraq see it: Saturday first. 0 = Sunday … 6 = Saturday. */
const WEEK = [6, 0, 1, 2, 3, 4, 5] as const;
const DAY_KEY = ['d0', 'd1', 'd2', 'd3', 'd4', 'd5', 'd6'] as const;
const SHORT_KEY = ['s0', 's1', 's2', 's3', 's4', 's5', 's6'] as const;
const shortKey = (day: number) => SHORT_KEY[day] ?? 's0';
/** One tap sets the whole week. */
const PRESETS: readonly (readonly number[])[] = [
  [0, 1, 2, 3, 4],
  [6, 0, 1, 2, 3, 4],
  [6, 0, 1, 2, 3],
];
const FORM_ID = 'school-days-form';

const sameDays = (a: Set<number>, b: readonly number[]) => a.size === b.length && b.every((d) => a.has(d));

/**
 * School days and school hours on one screen: a blue card with the number of school days,
 * quick choices, one switch per day (today marked), then the school hours. One save bar saves both.
 */
export function SchoolDaysForm({
  initialDays,
  initialHours,
  hoursReady,
  today,
}: {
  initialDays: number[];
  initialHours: SchoolHours;
  /** False until the school-hours database update is applied: the hours are shown but cannot be saved yet. */
  hoursReady: boolean;
  /** Today's weekday in Baghdad (0 = Sunday). */
  today: number;
}) {
  const t = useTranslations('schoolDays');
  const errorText = useErrorText();
  const [savedDays, setSavedDays] = useState<number[]>(initialDays);
  const [days, setDays] = useState<Set<number>>(() => new Set(initialDays));
  const [savedHours, setSavedHours] = useState(initialHours);
  const [hours, setHours] = useState(initialHours);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<ActionFail | null>(null);

  const daysDirty = !sameDays(days, savedDays);
  const hoursDirty = hours.start !== savedHours.start || hours.end !== savedHours.end;
  const dirty = daysDirty || hoursDirty;
  const hoursWrong = hours.start >= hours.end;

  function touched() {
    setSaved(false);
    setProblem(null);
  }
  function toggle(day: number) {
    touched();
    setDays((current) => {
      const next = new Set(current);
      if (next.has(day)) next.delete(day);
      else next.add(day);
      return next;
    });
  }
  function undo() {
    setDays(new Set(savedDays));
    setHours(savedHours);
    touched();
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!dirty) return;
    if (hoursDirty && hoursWrong) {
      setProblem({ ok: false, error: 'hoursInvalid' });
      return;
    }
    setBusy(true);
    setProblem(null);
    try {
      if (daysDirty) {
        const list = [...days].sort((a, b) => a - b);
        const result = await saveSchoolDays(list);
        if (!result.ok) {
          setProblem(result);
          return;
        }
        setSavedDays(list);
      }
      if (hoursDirty) {
        const result = await saveSchoolHours(hours);
        if (!result.ok) {
          setProblem(result);
          return;
        }
        setSavedHours(hours);
      }
      setSaved(true);
    } catch {
      setProblem({ ok: false, error: 'generic' });
    } finally {
      setBusy(false);
    }
  }

  // "Sunday – Thursday" when the days follow each other in the week, else "Sun, Tue, Thu".
  const ordered = WEEK.filter((d) => days.has(d));
  const first = ordered[0];
  const last = ordered[ordered.length - 1];
  const together = first !== undefined && last !== undefined && WEEK.indexOf(last) - WEEK.indexOf(first) === ordered.length - 1;
  const range =
    ordered.length === 0
      ? t('noneShort')
      : together && ordered.length > 1 && first !== undefined && last !== undefined
        ? t('range', { from: t(DAY_KEY[first]), to: t(DAY_KEY[last]) })
        : ordered.map((d) => t(ordered.length === 1 ? DAY_KEY[d] : SHORT_KEY[d])).join(t('listSeparator'));

  const presetLabel = (preset: readonly number[]) => {
    const a = preset[0] ?? 0;
    const b = preset[preset.length - 1] ?? 0;
    return t('range', { from: t(shortKey(a)), to: t(shortKey(b)) });
  };

  return (
    <>
      <form id={FORM_ID} onSubmit={submit} noValidate className="days-layout">
        <div className="days-col">
          <section className="bg-hero days-hero" aria-live="polite">
            <span className="disp num days-count">{days.size}</span>
            <div className="min-w-0 flex-1">
              <p className="text-lg font-medium">{t('perWeek', { count: days.size })}</p>
              <p className="opacity-85">{range}</p>
              <div className="days-bar" aria-hidden>
                {WEEK.map((d) => (
                  <span key={d} data-on={days.has(d) || undefined} />
                ))}
              </div>
            </div>
          </section>

          <div className="days-presets flex flex-wrap gap-2" role="group" aria-label={t('quick')}>
            {PRESETS.map((preset) => (
              <button
                key={preset.join()}
                type="button"
                className="chip"
                aria-pressed={sameDays(days, preset)}
                onClick={() => {
                  touched();
                  setDays(new Set(preset));
                }}
              >
                {presetLabel(preset)}
              </button>
            ))}
          </div>

          <div className="days-hours">
            <SectionCard icon={<Clock01 size={18} />} title={t('hoursTitle')} hint={t('hoursHint')}>
              {hoursReady ? (
                <div className="grid grid-cols-2 gap-3">
                  <TimePicker
                    label={t('starts')}
                    value={hours.start}
                    onChange={(start) => {
                      touched();
                      setHours((h) => ({ ...h, start }));
                    }}
                  />
                  <TimePicker
                    label={t('ends')}
                    value={hours.end}
                    error={hoursWrong ? t('endsBeforeStart') : null}
                    onChange={(end) => {
                      touched();
                      setHours((h) => ({ ...h, end }));
                    }}
                  />
                </div>
              ) : (
                <Notice tone="info">{t('hoursSoon', { hours: hoursText(hours) })}</Notice>
              )}
            </SectionCard>
          </div>

          <p className="days-note flex items-start gap-2 text-sm text-muted">
            <Info aria-hidden size={18} className="mt-0.5 flex-none" />
            {t('hint')}
          </p>
        </div>

        <section className="days-week surface px-4 py-1 md:px-5" aria-labelledby="week-title">
          <h2 id="week-title" className="sr-only">
            {t('title')}
          </h2>
          <ul className="rows-in-card">
            {WEEK.map((day) => {
              const on = days.has(day);
              return (
                <li key={day}>
                  <button type="button" role="switch" aria-checked={on} className="day-row" onClick={() => toggle(day)}>
                    <span className="flex min-w-0 flex-1 items-center gap-2">
                      <span className="truncate font-medium">{t(DAY_KEY[day])}</span>
                      {day === today ? (
                        <span className="pill" data-tone="lime">
                          {t('today')}
                        </span>
                      ) : null}
                    </span>
                    <span className="text-sm text-muted">{on ? t('school') : t('dayOff')}</span>
                    <span className="switch" aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        </section>
      </form>

      {days.size === 0 ? <Notice tone="warn">{t('none')}</Notice> : null}
      {problem ? <Notice tone="error">{errorText(problem)}</Notice> : null}
      <SaveBar formId={FORM_ID} dirty={dirty} busy={busy} saved={saved} onUndo={undo} />
    </>
  );
}
