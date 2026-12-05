import type { ReactNode } from 'react';
import { CircleCheck, Info, TriangleAlert } from 'lucide-react';

const STYLE = {
  error: { Icon: TriangleAlert, className: 'notice notice-error' },
  success: { Icon: CircleCheck, className: 'notice notice-success' },
  warn: { Icon: TriangleAlert, className: 'notice notice-warn' },
  info: { Icon: Info, className: 'notice notice-info' },
} as const;

/** A coloured message box with an icon: what happened, in one sentence. */
export function Notice({ tone, children, action }: { tone: keyof typeof STYLE; children: ReactNode; action?: ReactNode }) {
  const { Icon, className } = STYLE[tone];
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={className}>
      <Icon aria-hidden className="mt-0.5 size-5 flex-none" />
      <div className="min-w-0 flex-1">{children}</div>
      {action}
    </div>
  );
}
