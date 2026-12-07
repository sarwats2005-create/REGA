'use client';

import { AnimateIcon, PhoneCall } from '@/components/icons/animated';

/** Round "call" button next to a person. Opens the phone's dialer. */
export function CallButton({ phone, label }: { phone: string; label: string }) {
  return (
    <AnimateIcon animateOnHover animateOnTap asChild>
      <a href={`tel:${phone}`} className="call-btn" aria-label={label} title={label}>
        <PhoneCall aria-hidden size={20} />
      </a>
    </AnimateIcon>
  );
}
