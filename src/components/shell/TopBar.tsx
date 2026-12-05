import type { ReactNode } from 'react';
import { ChevronLeft } from 'lucide-react';
import { Link } from '@/i18n/navigation';

export interface BackLink {
  href: string;
  label: string;
}

export function TopBar({ title, back, end }: { title: string; back?: BackLink; end?: ReactNode }) {
  return (
    <header className="glass-bar sticky top-0 z-30 border-b border-line/70 pt-safe">
      <div className="mx-auto flex h-14 max-w-3xl items-center gap-1 px-2 md:px-4">
        {back ? (
          <Link href={back.href} className="btn btn-ghost btn-sm">
            {/* Points "back": left in English, right in Kurdish/Arabic. */}
            <ChevronLeft aria-hidden className="size-5 rtl:rotate-180" />
            <span>{back.label}</span>
          </Link>
        ) : null}
        <h1 className={`min-w-0 flex-1 truncate text-lg font-bold ${back ? '' : 'ps-2'}`}>{title}</h1>
        {end ? <div className="flex flex-none items-center gap-1">{end}</div> : null}
      </div>
    </header>
  );
}
