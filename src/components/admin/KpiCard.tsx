'use client';

import type { ReactNode } from 'react';
import { AnimateIcon } from '@/components/icons/animated';
import { AnimatedNumber } from '@/components/ui/AnimatedNumber';

export type KpiTone = 'brand' | 'green' | 'red' | 'soft';

const TILE: Record<KpiTone, string | undefined> = { brand: 'lime', green: 'green', red: 'red', soft: undefined };

/**
 * A small number card: a soft-cornered icon tile, a big rolling number and one word. The icon plays once when
 * the card comes into view and again on hover (still with "reduce motion").
 */
export function KpiCard({ icon, value, label, tone = 'soft' }: { icon: ReactNode; value: number; label: string; tone?: KpiTone }) {
  return (
    <AnimateIcon animateOnView animateOnViewOnce animateOnHover asChild>
      <div className="kpi" data-tone={tone === 'brand' ? 'brand' : undefined}>
        <span aria-hidden className="icon-tile" data-tone={TILE[tone]}>
          {icon}
        </span>
        <span className="min-w-0">
          <span className="disp block text-[1.9rem] leading-none" aria-hidden>
            <AnimatedNumber value={value} />
          </span>
          <span className="kpi-label mt-1">
            <span className="sr-only">{value} </span>
            {label}
          </span>
        </span>
      </div>
    </AnimateIcon>
  );
}
