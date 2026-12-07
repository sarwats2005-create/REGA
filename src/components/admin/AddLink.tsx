'use client';

import { AnimateIcon, PlusSign } from '@/components/icons/animated';
import { Link } from '@/i18n/navigation';

/** The screen's one blue button: "Add" on phones, the full words ("Add a student") on computers. */
export function AddLink({ href, short, label }: { href: string; short: string; label: string }) {
  return (
    <AnimateIcon animateOnHover animateOnTap asChild>
      <Link href={href} className="btn btn-primary flex-none gap-1.5 px-4" aria-label={label}>
        <PlusSign aria-hidden size={20} />
        <span className="lg:hidden">{short}</span>
        <span className="hidden lg:inline">{label}</span>
      </Link>
    </AnimateIcon>
  );
}
