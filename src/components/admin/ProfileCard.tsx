import type { ReactNode } from 'react';

/** Top of an edit screen: the avatar, the name, one short line, status pills and (optionally) a Call button. */
export function ProfileCard({
  lead,
  title,
  subtitle,
  pills,
  end,
}: {
  lead: ReactNode;
  title: string;
  subtitle?: ReactNode;
  pills?: ReactNode;
  end?: ReactNode;
}) {
  return (
    <section className="surface flex items-center gap-4 p-4 md:p-5">
      {lead}
      <div className="min-w-0 flex-1">
        <h2 className="truncate text-xl leading-tight font-semibold">{title}</h2>
        {subtitle ? <p className="mt-0.5 truncate text-muted">{subtitle}</p> : null}
        {pills ? <div className="mt-2 flex flex-wrap gap-1.5">{pills}</div> : null}
      </div>
      {end}
    </section>
  );
}
