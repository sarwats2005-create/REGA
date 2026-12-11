'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import { buttonClass, type ButtonVariant } from '@/components/ui/Button';

/**
 * A driver button that acts only after it is held down for `seconds` (owner 2026-12-11: "Absent"
 * needs a 3-second hold, so it is never marked by a brush of the thumb). A fill grows across the button
 * and the seconds count down; letting go early cancels. A short tap shows how to use it.
 * Works with a finger, a mouse, and the keyboard (hold Enter or Space).
 */
export function HoldButton({
  seconds = 3,
  label,
  holdHint,
  holdingLabel,
  tapHint,
  icon,
  variant = 'secondary',
  onConfirm,
}: {
  seconds?: number;
  label: string;
  /** Small line under the label, e.g. "Hold 3 s". */
  holdHint: string;
  /** While held, e.g. "Keep holding… 2". */
  holdingLabel: (secondsLeft: number) => string;
  /** Shown after a short tap, e.g. "Hold the button for 3 seconds". */
  tapHint: string;
  icon?: ReactNode;
  variant?: ButtonVariant;
  onConfirm: () => void;
}) {
  const [progress, setProgress] = useState(0);
  const [hint, setHint] = useState(false);
  const frame = useRef<number | null>(null);
  const startedAt = useRef(0);
  const confirmRef = useRef(onConfirm);
  const hintTimer = useRef<number | null>(null);
  useEffect(() => {
    confirmRef.current = onConfirm;
  }, [onConfirm]);

  useEffect(
    () => () => {
      if (frame.current !== null) cancelAnimationFrame(frame.current);
      if (hintTimer.current !== null) window.clearTimeout(hintTimer.current);
    },
    [],
  );

  const holding = progress > 0;

  // The progress is drawn from JavaScript (not a CSS transition), so it still shows with "reduce motion" on.
  function tick(now: number) {
    const p = Math.min(1, (now - startedAt.current) / (seconds * 1000));
    if (p >= 1) {
      frame.current = null;
      setProgress(0);
      navigator.vibrate?.([30, 50, 70]);
      confirmRef.current();
      return;
    }
    setProgress(Math.max(p, 0.001));
    frame.current = requestAnimationFrame(tick);
  }

  function start() {
    if (frame.current !== null) return;
    setHint(false);
    navigator.vibrate?.(15);
    startedAt.current = performance.now();
    frame.current = requestAnimationFrame(tick);
  }

  function stop() {
    if (frame.current === null) return;
    cancelAnimationFrame(frame.current);
    frame.current = null;
    // Let go within half a second: the driver probably tapped. Show how it works.
    if (performance.now() - startedAt.current < 500) {
      setHint(true);
      if (hintTimer.current !== null) window.clearTimeout(hintTimer.current);
      hintTimer.current = window.setTimeout(() => setHint(false), 3000);
    }
    setProgress(0);
  }

  const left = Math.max(1, Math.ceil(seconds * (1 - progress)));

  return (
    <div className="relative">
      <button
        type="button"
        className={buttonClass(variant, 'driver', true, 'relative touch-none overflow-hidden select-none')}
        style={{ WebkitTouchCallout: 'none' }}
        aria-label={`${label}. ${holdHint}`}
        onPointerDown={(event) => {
          if (event.button !== 0) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          start();
        }}
        onPointerUp={stop}
        onPointerCancel={stop}
        onLostPointerCapture={stop}
        onKeyDown={(event) => {
          if ((event.key === 'Enter' || event.key === ' ') && !event.repeat) {
            event.preventDefault();
            start();
          }
        }}
        onKeyUp={(event) => {
          if (event.key === 'Enter' || event.key === ' ') stop();
        }}
        onBlur={stop}
        onContextMenu={(event) => event.preventDefault()}
      >
        {/* The fill grows from the start side (the right in Kurdish and Arabic). */}
        <span
          aria-hidden
          className="pointer-events-none absolute inset-y-0 start-0 bg-[color-mix(in_srgb,var(--warn)_40%,transparent)]"
          style={{ inlineSize: `${progress * 100}%` }}
        />
        <span className="relative flex flex-none items-center">{icon}</span>
        <span className="relative flex min-w-0 flex-col items-start leading-tight">
          <span className="truncate">{holding ? holdingLabel(left) : label}</span>
          {!holding ? <span className="max-w-full truncate text-xs font-normal text-muted">{holdHint}</span> : null}
        </span>
      </button>
      {hint ? (
        <p role="status" className="absolute inset-x-0 -top-10 z-10 mx-auto w-fit rounded-full bg-ink px-3 py-1.5 text-xs font-medium text-app">
          {tapHint}
        </p>
      ) : null}
    </div>
  );
}
