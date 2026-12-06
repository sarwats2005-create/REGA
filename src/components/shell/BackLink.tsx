'use client';

import { AnimateIcon, ArrowLeft01 } from '@/components/icons/animated';
import { Link } from '@/i18n/navigation';

/** "Back" in the top bar. The arrow points left in English and right in Kurdish/Arabic, and nudges on tap. */
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <AnimateIcon animateOnHover animateOnTap asChild>
      <Link href={href} className="btn btn-ghost btn-sm">
        <ArrowLeft01 aria-hidden size={20} className="flex-none rtl:rotate-180" />
        <span>{label}</span>
      </Link>
    </AnimateIcon>
  );
}
