'use client';

import type { ReactNode } from 'react';
import { CheckmarkCircle02, Info, TriangleAlert } from '@/components/icons/animated';

const STYLE = {
  error: { Icon: TriangleAlert, className: 'notice notice-error' },
  success: { Icon: CheckmarkCircle02, className: 'notice notice-success' },
  warn: { Icon: TriangleAlert, className: 'notice notice-warn' },
  info: { Icon: Info, className: 'notice notice-info' },
} as const;

/** A tinted message box: what happened, in one sentence. Its icon plays once when it appears. */
export function Notice({ tone, children, action }: { tone: keyof typeof STYLE; children: ReactNode; action?: ReactNode }) {
  const { Icon, className } = STYLE[tone];
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={className}>
      <Icon aria-hidden size={20} animateOnView className="mt-0.5 flex-none" />
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}
