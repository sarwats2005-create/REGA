'use client';

import type { ReactNode } from 'react';
import { motion, useMotionValue, useReducedMotion, useTransform, type PanInfo } from 'motion/react';
import { Check, X } from 'lucide-react';

/** How far (px) the card must be dragged before it counts. */
const THRESHOLD = 110;

/**
 * The next stop as a card the driver can swipe (GoTaxi "swipe right to request"):
 * right = done (picked up / dropped off), left = absent. The big buttons under it do the same,
 * and every tap or swipe can be undone for 10 seconds. Directions are physical (same in RTL).
 */
export function SwipeStop({
  children,
  behind,
  onRight,
  onLeft,
  rightLabel,
  leftLabel,
}: {
  children: ReactNode;
  /** How many more stops wait behind this one (draws the stacked cards). */
  behind: number;
  onRight: () => void;
  onLeft: () => void;
  rightLabel: string;
  leftLabel: string;
}) {
  const reduce = useReducedMotion();
  const x = useMotionValue(0);
  const rotate = useTransform(x, [-200, 200], reduce ? [0, 0] : [-6, 6]);
  const rightShow = useTransform(x, [20, THRESHOLD], [0, 1]);
  const leftShow = useTransform(x, [-THRESHOLD, -20], [1, 0]);

  function end(_: PointerEvent | MouseEvent | TouchEvent, info: PanInfo) {
    if (info.offset.x > THRESHOLD) onRight();
    else if (info.offset.x < -THRESHOLD) onLeft();
  }

  return (
    <div className="relative pt-4">
      {behind > 1 ? <div aria-hidden className="surface absolute inset-x-6 top-0 bottom-6 opacity-40" /> : null}
      {behind > 0 ? <div aria-hidden className="surface absolute inset-x-3 top-2 bottom-3 opacity-70" /> : null}

      {/* What a swipe will do, shown under the card as it moves. */}
      <div aria-hidden dir="ltr" className="absolute inset-x-0 top-4 bottom-0 flex items-center justify-between rounded-[1.5rem] px-5">
        <motion.span style={{ opacity: leftShow }} className="flex items-center gap-2 font-medium text-muted">
          <X className="size-6" /> {leftLabel}
        </motion.span>
        <motion.span style={{ opacity: rightShow }} className="flex items-center gap-2 font-medium text-ok">
          {rightLabel} <Check className="size-6" strokeWidth={2.4} />
        </motion.span>
      </div>

      <motion.div
        drag="x"
        dragConstraints={{ left: 0, right: 0 }}
        dragElastic={0.7}
        dragSnapToOrigin
        onDragEnd={end}
        style={{ x, rotate }}
        whileTap={reduce ? undefined : { scale: 0.99 }}
        className="surface relative cursor-grab touch-pan-y border-line-2 p-4 active:cursor-grabbing"
      >
        {children}
        <div dir="ltr" className="mt-3 flex items-center justify-between text-xs text-dove" aria-hidden>
          <span className="flex items-center gap-1.5">← {leftLabel}</span>
          <span className="flex items-center gap-1.5">
            {rightLabel} →
          </span>
        </div>
      </motion.div>
    </div>
  );
}
