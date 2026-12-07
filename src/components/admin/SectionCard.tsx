import type { ReactNode } from 'react';

/** One part of an edit screen: a small soft icon tile, the title, an optional action, then the content. */
export function SectionCard({
  icon,
  title,
  hint,
  action,
  children,
}: {
  icon: ReactNode;
  title: string;
  hint?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="surface flex flex-col gap-3 p-4 md:p-5">
      <div className="flex items-center gap-2.5">
        <span className="icon-tile sm soft-tile" aria-hidden>
          {icon}
        </span>
        <h2 className="min-w-0 flex-1 font-semibold">{title}</h2>
        {action}
      </div>
      {hint ? <p className="-mt-1 text-sm text-muted">{hint}</p> : null}
      {children}
    </section>
  );
}
