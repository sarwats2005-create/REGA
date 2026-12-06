'use client';

import { SlidingNumber } from '@animate-ui/react/primitives/texts/sliding-number';

/**
 * A number whose digits roll to the new value (ETA minutes, stops done, buses on the road).
 * Wrap it in `.disp` for the big condensed look. Digits stay left-to-right in Kurdish/Arabic.
 */
export function AnimatedNumber({ value, className = '' }: { value: number; className?: string }) {
  return (
    <span className={`num inline-flex ${className}`}>
      <SlidingNumber number={value} initiallyStable />
    </span>
  );
}
