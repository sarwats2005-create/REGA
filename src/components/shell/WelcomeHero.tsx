import type { ReactNode } from 'react';

/** The one loud card at the top of each home screen. */
export function WelcomeHero({ title, subtitle, icon }: { title: string; subtitle?: string; icon: ReactNode }) {
  return (
    <section className="bg-hero flex items-center gap-4 p-4">
      <span aria-hidden className="icon-tile xl" data-tone="glass">
        {icon}
      </span>
      <div className="min-w-0">
        <h2 className="disp text-[1.75rem]">{title}</h2>
        {subtitle ? <p className="mt-2 font-normal text-on-accent">{subtitle}</p> : null}
      </div>
    </section>
  );
}
