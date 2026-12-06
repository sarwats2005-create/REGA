'use client';

import type { ReactNode } from 'react';
import { AnimateIcon, ArrowRight01 } from '@/components/icons/animated';
import { Link } from '@/i18n/navigation';
import { IconTile, type Tone } from './Card';

/** One tappable row in a list: icon, name, small details, a status pill and an arrow that nudges on tap. */
export function ListRow({
  href,
  icon,
  tone = 'brand',
  title,
  subtitle,
  end,
  muted = false,
  lead,
}: {
  href: string;
  icon: ReactNode;
  tone?: Tone;
  title: string;
  subtitle?: ReactNode;
  end?: ReactNode;
  /** Turned-off items look faded. */
  muted?: boolean;
  /** Something else at the start instead of the icon tile (e.g. a progress ring). */
  lead?: ReactNode;
}) {
  return (
    <AnimateIcon animateOnHover animateOnTap asChild>
      <Link
        href={href}
        className={`surface surface-tap flex min-h-16 items-center gap-3 p-3 ${muted ? 'opacity-60' : ''}`}
      >
        {lead ?? <IconTile tone={tone}>{icon}</IconTile>}
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium">{title}</p>
          {subtitle ? <div className="truncate text-sm text-muted">{subtitle}</div> : null}
        </div>
        {end ? <div className="flex flex-none items-center gap-1">{end}</div> : null}
        <ArrowRight01 aria-hidden size={20} className="flex-none text-dove rtl:rotate-180" />
      </Link>
    </AnimateIcon>
  );
}
