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
}: {
  href: string;
  lead: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  end?: ReactNode;
  muted?: boolean;
  /** Off when a button (like Call) sits right after the row. */
  arrow?: boolean;
}) {
  return (
    <AnimateIcon animateOnHover animateOnTap asChild>
      <Link href={href} className={`list-row ${muted ? 'opacity-60' : ''}`}>
        {lead}
        <span className="min-w-0 flex-1">
          <span className="block truncate font-medium">{title}</span>
          {subtitle ? <span className="block truncate text-sm text-muted">{subtitle}</span> : null}
        </span>
        {end ? <span className="flex flex-none items-center gap-1">{end}</span> : null}
        {arrow ? <ArrowRight01 aria-hidden size={20} className="flex-none text-dove rtl:rotate-180" /> : null}
      </Link>
    </AnimateIcon>
  );
}
