import type { ButtonHTMLAttributes, ReactNode } from 'react';
import { LoaderCircle } from 'lucide-react';

export type ButtonVariant = 'primary' | 'secondary' | 'ok' | 'danger' | 'ghost';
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
    <button
      type={type}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass(variant, size, block, className)}
      {...rest}
    >
      {loading ? <LoaderCircle aria-hidden className="size-5 flex-none animate-spin" /> : icon}
      <span>{children}</span>
    </button>
  );
}
