'use client';

import { useCallback, useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { Baby } from 'lucide-react';
import { GRADES, isGrade, stageOf, type Grade } from '@/lib/grades';
import { playTick, unlockTick } from '@/lib/ui/tick';

/**
 * The class, picked never typed (owner 2026-12-12). Owner 2026-12-13: a sideways number slider
 * (KG as a baby icon, 1 … 12): swipe or tap, the middle number is the class, each step clicks like a gear and buzzes lightly.
 * Keyboard: arrows, Home, End. An old class that is not on the list shows "Class missing".
 */
export function GradePicker({
  label,
  lead,
  value,
  onChange,
  error,
  showMissing,
}: {
  label: string;
  /** Shown before the label (the form's step number). */
  lead?: ReactNode;
  value: string;
  onChange: (grade: Grade) => void;
  error?: string | null;
  /** Show "Class missing" when nothing valid is picked (edit of an old student). */
  showMissing?: boolean;
}) {
  const t = useTranslations('students');
  const labelId = useId();
  const track = useRef<HTMLDivElement>(null);
  const quietUntil = useRef(0);
  const gradeAt = (index: number): Grade => GRADES[index] ?? 'KG';
  const picked = isGrade(value) ? GRADES.indexOf(value) : null;
  const [center, setCenter] = useState<number | null>(picked);

  const step = () => track.current?.firstElementChild?.getBoundingClientRect().width ?? 56;

  const scrollToIndex = useCallback((index: number, smooth: boolean) => {
    const el = track.current;
    if (!el) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    el.scrollTo({ left: index * step(), behavior: smooth && !reduce ? 'smooth' : 'auto' });
  }, []);

  // Start on the saved class, and follow it when it changes from outside (Undo).
  // (The scroll event then moves the highlight; no click and no onChange inside the quiet time.)
  useEffect(() => {
    const el = track.current;
    if (picked === null || !el || Math.round(Math.abs(el.scrollLeft) / step()) === picked) return;
    quietUntil.current = performance.now() + 250;
    scrollToIndex(picked, false);
  }, [picked, scrollToIndex]);

  function onScroll() {
    const el = track.current;
    if (!el) return;
    const index = Math.min(GRADES.length - 1, Math.max(0, Math.round(Math.abs(el.scrollLeft) / step())));
    if (index === center) return;
    setCenter(index);
    if (performance.now() < quietUntil.current) return;
    playTick();
    onChange(gradeAt(index));
  }

  function choose(index: number) {
    unlockTick();
    if (index === center) {
      if (picked !== index) {
        playTick();
        onChange(gradeAt(index));
      }
      return;
    }
    scrollToIndex(index, true);
  }

  function onKey(event: KeyboardEvent) {
    const now = center ?? 0;
    const next =
      event.key === 'ArrowRight' || event.key === 'ArrowUp'
        ? now + (center === null ? 0 : 1)
        : event.key === 'ArrowLeft' || event.key === 'ArrowDown'
          ? now - 1
          : event.key === 'Home'
            ? 0
            : event.key === 'End'
              ? GRADES.length - 1
              : null;
    if (next === null) return;
    event.preventDefault();
    unlockTick();
    choose(Math.min(GRADES.length - 1, Math.max(0, next)));
  }

  const text = (index: number) => {
    const grade = gradeAt(index);
    const stage = stageOf(grade);
    return grade === 'KG' || !stage ? t('stages.kg') : t('classOf', { grade, stage: t(`stages.${stage}`) });
  };
  const centerStage = center === null ? null : stageOf(gradeAt(center));

  return (
    <div className="flex flex-col gap-1.5">
      <div
        className="grade-wheel"
        role="slider"
        tabIndex={0}
        aria-labelledby={labelId}
        aria-valuemin={0}
        aria-valuemax={GRADES.length - 1}
        aria-valuenow={picked ?? undefined}
        aria-valuetext={picked === null ? t('gradeMissing') : text(picked)}
        aria-invalid={error ? true : undefined}
        onKeyDown={onKey}
        onPointerDown={unlockTick}
        onTouchStart={unlockTick}
      >
        <div className="grade-wheel-head">
          <span className="flex items-center gap-2.5 font-bold">
            {lead}
            <span id={labelId}>{label}</span>
          </span>
          <span className="text-sm text-muted">{centerStage ? t(`stages.${centerStage}`) : null}</span>
        </div>
        <div dir="ltr">
          <div ref={track} className="grade-wheel-track" onScroll={onScroll} aria-hidden>
            {GRADES.map((grade, index) => (
              <span
                key={grade}
                className="grade-wheel-item num"
                data-dist={center === null ? 9 : Math.abs(index - center)}
                onClick={() => choose(index)}
              >
                {grade === 'KG' ? <Baby className="size-[1.1em]" strokeWidth={1.75} /> : grade}
              </span>
            ))}
          </div>
          <span className="grade-wheel-mark" aria-hidden />
        </div>
      </div>
      {error ? (
        <p role="alert" className="text-sm font-semibold text-bad">
          {error}
        </p>
      ) : showMissing && picked === null ? (
        <p className="text-sm font-semibold text-warn">{t('gradeMissing')}</p>
      ) : null}
    </div>
  );
}
