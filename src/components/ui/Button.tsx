'use client';

import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { Button as PressSpring } from '@animate-ui/react/primitives/buttons/button';
import { AnimateIcon, Loading03 } from '@/components/icons/animated';

export type ButtonVariant = 'primary' | 'secondary' | 'light' | 'silver' | 'ok' | 'danger' | 'ghost';
export type ButtonSize = 'sm' | 'md' | 'lg' | 'driver';

export function buttonClass(variant: ButtonVariant, size: ButtonSize, block?: boolean, extra = ''): string {
  return ['btn', `btn-${variant}`, `btn-${size}`, block ? 'w-full' : '', extra].filter(Boolean).join(' ');
}

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Shows a spinner and blocks a second tap while saving. */
  loading?: boolean;
  icon?: ReactNode;
  block?: boolean;
}

/**
 * Pill button. A tap springs it down a little (Animate UI) and plays its animated icon, if it has one.
 * "Reduce motion" on the phone turns both off.
 */
export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  icon,
  block = false,
  className = '',
  children,
  disabled,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <AnimateIcon animateOnTap asChild>
      <PressSpring asChild>
        <button
          type={type}
          disabled={disabled || loading}
          aria-busy={loading || undefined}
          className={buttonClass(variant, size, block, className)}
          {...rest}
        >
          {loading ? <Loading03 aria-hidden size={20} animate loop className="flex-none" /> : icon}
          <span>{children}</span>
        </button>
      </PressSpring>
    </AnimateIcon>
  );
}
