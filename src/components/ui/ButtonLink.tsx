import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import { buttonClass, type ButtonSize, type ButtonVariant } from './Button';

/** A link that looks like a button (icon + word). */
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
    <Link href={href} className={buttonClass(variant, size, block, className)}>
      {icon}
      <span>{children}</span>
    </Link>
  );
}
