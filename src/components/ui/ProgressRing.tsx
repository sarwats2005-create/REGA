import type { ReactNode } from 'react';

/**
 * A round progress ring (GoTaxi countdown style): stops done, minutes until a trip starts.
 * `value` is 0–1. The ring fills clockwise from the top; the text in the middle is yours.
 */
export function ProgressRing({
  value,
  size = 48,
  stroke = 5,
  tone = 'ink',
  label,
  children,
}: {
  value: number;
  size?: number;
  stroke?: number;
  /** ink on light cards, onAccent on the orange hero. */
  tone?: 'ink' | 'onAccent';
  label?: string;
  children?: ReactNode;
}) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const v = Math.min(1, Math.max(0, value));
  const color = tone === 'ink' ? 'var(--ink)' : 'var(--on-accent)';
  const track = tone === 'ink' ? 'var(--s3)' : 'color-mix(in srgb, var(--on-accent) 16%, transparent)';
  return (
    <span
      className="relative inline-grid flex-none place-items-center"
      style={{ inlineSize: size, blockSize: size }}
      role={label ? 'img' : undefined}
      aria-label={label}
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} aria-hidden className="absolute inset-0 -rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke={track} strokeWidth={stroke} />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          fill="none"
          stroke={color}
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={`${c * v} ${c}`}
          style={{ transition: 'stroke-dasharray 600ms var(--ease-drawer)' }}
        />
      </svg>
      <span className="relative flex flex-col items-center justify-center leading-none">{children}</span>
    </span>
  );
}
