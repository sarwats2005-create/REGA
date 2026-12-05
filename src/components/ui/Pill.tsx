import type { ReactNode } from 'react';
import type { Tone } from './Card';

/** Small status label. Colour = meaning (green good, orange needs attention, red problem, gray off). */
export function Pill({ tone = 'gray', icon, children }: { tone?: Tone; icon?: ReactNode; children: ReactNode }) {
  return (
    <span className="pill" data-tone={tone}>
      {icon}
      {children}
    </span>
  );
}
