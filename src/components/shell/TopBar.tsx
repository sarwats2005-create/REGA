import type { ReactNode } from 'react';
import { BackLink as Back } from './BackLink';

export interface BackLink {
  href: string;
  label: string;
}

/** Sticky top bar: back link, the screen's name in big condensed type, and up to two actions. */
export function TopBar({ title, back, end, wide = false }: { title: string; back?: BackLink; end?: ReactNode; wide?: boolean }) {
  return (
    <header className="glass-bar sticky top-0 z-30 border-b border-line pt-safe">
      <div className={`mx-auto flex h-14 items-center ${wide ? 'max-w-3xl lg:max-w-6xl' : 'max-w-3xl'} gap-1 px-2 md:px-4`}>
        {back ? <Back href={back.href} label={back.label} /> : null}
        <h1 className={`disp min-w-0 flex-1 truncate text-[1.5rem] ${back ? 'ps-1' : 'ps-2'}`}>{title}</h1>
        {end ? <div className="flex flex-none items-center gap-1">{end}</div> : null}
      </div>
    </header>
  );
}
