'use client';

import type { ReactNode } from 'react';
import { AnimateIcon, ArrowRight01 } from '@/components/icons/animated';
import { Link } from '@/i18n/navigation';

/** One row inside a `.list-card`: a lead (avatar / plate), the text, an optional end and an arrow. */
export function RowLink({
  href,
  lead,
  title,
  subtitle,
  end,
  muted = false,
  arrow = true,
  wrap = false,
  badge,
}: {
  href: string;
  lead: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  end?: ReactNode;
  muted?: boolean;
  /** Off when a button (like Call) sits right after the row. */
  arrow?: boolean;
  /** Owner 2026-12-12: long names wrap onto more lines instead of ending in "…" (roomy row). */
  wrap?: boolean;
  /** A small round status icon on the lead's corner (`.row-badge`). */
  badge?: ReactNode;
}) {
  const text = wrap ? 'block break-words' : 'block truncate';
  return (
    <AnimateIcon animateOnHover animateOnTap asChild>
      <Link href={href} className={`list-row ${wrap ? 'list-row-roomy' : ''} ${muted ? 'opacity-60' : ''}`}>
        {badge ? (
          <span className="relative flex-none">
            {lead}
            {badge}
          </span>
        ) : (
          lead
        )}
        <span className="min-w-0 flex-1">
          <span className={`${text} font-medium`}>{title}</span>
          {subtitle ? <span className={`${text} text-sm text-muted ${wrap ? 'mt-0.5' : ''}`}>{subtitle}</span> : null}
        </span>
        {end ? <span className="flex flex-none items-center gap-1">{end}</span> : null}
        {arrow ? <ArrowRight01 aria-hidden size={20} className="flex-none text-dove rtl:rotate-180" /> : null}
      </Link>
    </AnimateIcon>
  );
}
