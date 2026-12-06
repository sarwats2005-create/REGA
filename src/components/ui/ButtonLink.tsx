'use client';

import type { ReactNode } from 'react';
import { Button as PressSpring } from '@animate-ui/react/primitives/buttons/button';
import { AnimateIcon } from '@/components/icons/animated';
import { Link } from '@/i18n/navigation';
import { buttonClass, type ButtonSize, type ButtonVariant } from './Button';

/** A link that looks like a button (icon + word), with the same tap spring. */
export function ButtonLink({
  href,
  variant = 'primary',
  size = 'md',
  icon,
  block = false,
  className = '',
  children,
}: {
  href: string;
  variant?: ButtonVariant;
  size?: ButtonSize;
  icon?: ReactNode;
  block?: boolean;
  className?: string;
  children: ReactNode;
}) {
  return (
    <AnimateIcon animateOnTap animateOnHover asChild>
      <PressSpring asChild>
        <Link href={href} className={buttonClass(variant, size, block, className)}>
          {icon}
          <span>{children}</span>
        </Link>
      </PressSpring>
    </AnimateIcon>
  );
}
