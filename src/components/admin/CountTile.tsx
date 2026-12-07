'use client';

import type { ReactNode } from 'react';
import { AnimateIcon } from '@/components/icons/animated';
import { Link } from '@/i18n/navigation';

/** One tap to a section: icon tile, the count and the section's name. The icon plays on hover / tap. */
export function CountTile({
  href,
  icon,
  label,
  value,
  wide = false,
}: {
  href: string;
  icon: ReactNode;
  label: string;
  value: string;
  /** Full row on phones (long values such as "5 days a week"). */
  wide?: boolean;
}) {
  return (
    <AnimateIcon animateOnHover animateOnTap asChild>
      <Link href={href} className={`surface surface-tap flex min-h-[4.5rem] items-center gap-3 p-3.5 ${wide ? 'col-span-2 lg:col-span-1' : ''}`}>
        <span aria-hidden className="icon-tile">
          {icon}
        </span>
        <span className="min-w-0">
          <span className="num block text-lg font-semibold leading-tight">{value}</span>
          <span className="block truncate text-sm text-muted">{label}</span>
        </span>
      </Link>
    </AnimateIcon>
  );
}
