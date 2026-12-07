'use client';

import { useId } from 'react';
import { normalizeDigits } from '@/lib/phone';

/**
 * 4-digit PIN as four big boxes. It is ONE real input (typing, pasting, the phone's number pad and
 * screen readers work as usual) laid over four boxes that show the digits.
 */
export function PinBoxes({
  label,
  hint,
  error,
  value,
  onChange,
  hideLabel = false,
}: {
  /** The section title already says it: keep the label for screen readers only. */
  hideLabel?: boolean;
  label: string;
  hint?: string;
  error?: string | null;
  value: string;
  onChange: (pin: string) => void;
}) {
  const id = useId();
  const describedBy = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className={hideLabel ? 'sr-only' : 'font-semibold'}>
        {label}
      </label>
      <div className="pin-boxes" dir="ltr">
        <input
          id={id}
          className="pin-input"
          inputMode="numeric"
          autoComplete="off"
          maxLength={4}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy}
          onChange={(e) => onChange(normalizeDigits(e.target.value).replace(/\D/g, '').slice(0, 4))}
        />
        {[0, 1, 2, 3].map((i) => (
          <span key={i} aria-hidden className="pin-cell" data-next={i === Math.min(value.length, 3) ? '' : undefined}>
            {value[i] ?? ''}
          </span>
        ))}
      </div>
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
    </div>
  );
}
