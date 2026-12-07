'use client';

import { useId, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Button } from './Button';
import { Sheet } from './Sheet';

const pad = (n: number) => String(n).padStart(2, '0');
const MINUTES = Array.from({ length: 12 }, (_, i) => i * 5);

/**
 * A time ('HH:MM', 24 hours) shown big like a clock. Tapping it opens a sheet: Morning / Afternoon,
 * then big hour buttons and minute buttons (every 5 minutes), then Done. No typing, no tiny wheels.
 */
export function TimePicker({
  label,
  value,
  onChange,
  hint,
  error,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  hint?: string;
  error?: string | null;
}) {
  const t = useTranslations('timePicker');
  const tc = useTranslations('common');
  const id = useId();
  const [open, setOpen] = useState(false);
  const [hour, setHour] = useState(0);
  const [minute, setMinute] = useState(0);
  const [half, setHalf] = useState<'am' | 'pm'>('am');

  const valid = /^\d\d:\d\d/.test(value);

  function start() {
    const h = valid ? Number(value.slice(0, 2)) : 7;
    const m = valid ? Number(value.slice(3, 5)) : 0;
    setHour(h);
    setMinute(m);
    setHalf(h >= 12 ? 'pm' : 'am');
    setOpen(true);
  }

  function done() {
    onChange(`${pad(hour)}:${pad(minute)}`);
    setOpen(false);
  }

  const hours = Array.from({ length: 12 }, (_, i) => (half === 'am' ? i : i + 12));

  return (
    <div className="flex flex-col gap-1.5">
      <p id={`${id}-label`} className="font-semibold">
        {label}
      </p>
      <button
        type="button"
        className="time-field"
        onClick={start}
        aria-haspopup="dialog"
        aria-labelledby={`${id}-label ${id}-value`}
        aria-describedby={error ? `${id}-error` : hint ? `${id}-hint` : undefined}
        data-invalid={error ? true : undefined}
      >
        <span id={`${id}-value`} className="disp num">
          {valid ? value.slice(0, 5) : '--:--'}
        </span>
        <span className="text-sm text-muted">{t('tapToChange')}</span>
      </button>
      {hint && !error ? (
        <p id={`${id}-hint`} className="text-sm text-muted">
          {hint}
        </p>
      ) : null}
      {error ? (
        <p id={`${id}-error`} role="alert" className="text-sm font-semibold text-bad">
          {error}
        </p>
      ) : null}

      <Sheet open={open} onClose={() => setOpen(false)} title={label} closeLabel={tc('close')}>
        {open ? (
          <div className="flex flex-col gap-3">
            <p className="time-big disp num" aria-live="polite">
              <span>{pad(hour)}</span>:{pad(minute)}
            </p>
            <div className="segmented" role="group" aria-label={t('half')}>
              {(['am', 'pm'] as const).map((key) => (
                <button
                  key={key}
                  type="button"
                  aria-pressed={half === key}
                  onClick={() => {
                    setHalf(key);
                    setHour((h) => (key === 'am' ? h % 12 : (h % 12) + 12));
                  }}
                >
                  {t(key)}
                </button>
              ))}
            </div>
            <p className="font-semibold">{t('hour')}</p>
            <div className="time-grid" role="group" aria-label={t('hour')}>
              {hours.map((h) => (
                <button key={h} type="button" className={`num ${h < 6 ? 'dim' : ''}`} aria-pressed={hour === h} onClick={() => setHour(h)}>
                  {pad(h)}
                </button>
              ))}
            </div>
            <p className="font-semibold">{t('minutes')}</p>
            <div className="time-grid" role="group" aria-label={t('minutes')}>
              {MINUTES.map((m) => (
                <button key={m} type="button" className="num" aria-pressed={minute === m} onClick={() => setMinute(m)}>
                  {pad(m)}
                </button>
              ))}
            </div>
            <Button size="lg" block onClick={done}>
              {t('done')}
            </Button>
          </div>
        ) : null}
      </Sheet>
    </div>
  );
}
