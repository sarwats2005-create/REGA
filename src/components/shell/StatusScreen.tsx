import type { ReactNode } from 'react';

/** The little scene on top of an error screen: a bus on a road, in the app colours.
 *  "lost" = a map pin with a question mark (page not found), "broken" = a warning badge (something failed). */
function BusScene({ kind }: { kind: 'lost' | 'broken' }) {
  return (
    <svg viewBox="0 0 240 150" aria-hidden className="h-auto w-full max-w-[15rem]">
      <circle cx="120" cy="78" r="70" fill="var(--accent-soft)" />
      <circle cx="196" cy="30" r="14" fill="var(--lime)" />
      <rect x="24" y="126" width="192" height="8" rx="4" fill="var(--silver)" />
      <rect x="60" y="128" width="22" height="4" rx="2" fill="var(--s1)" />
      <rect x="110" y="128" width="22" height="4" rx="2" fill="var(--s1)" />
      <rect x="160" y="128" width="22" height="4" rx="2" fill="var(--s1)" />
      <g>
        <rect x="70" y="52" width="100" height="62" rx="16" fill="var(--accent)" />
        <rect x="80" y="62" width="36" height="24" rx="6" fill="var(--s1)" opacity="0.9" />
        <rect x="124" y="62" width="36" height="24" rx="6" fill="var(--s1)" opacity="0.9" />
        <circle cx="94" cy="116" r="11" fill="var(--ink)" />
        <circle cx="94" cy="116" r="4" fill="var(--silver)" />
        <circle cx="146" cy="116" r="11" fill="var(--ink)" />
        <circle cx="146" cy="116" r="4" fill="var(--silver)" />
        <rect x="160" y="94" width="10" height="8" rx="3" fill="var(--lime)" />
      </g>
      {kind === 'lost' ? (
        <g>
          <path d="M184 44c-11 0-20 9-20 20 0 15 20 34 20 34s20-19 20-34c0-11-9-20-20-20z" fill="var(--ink)" />
          <text x="184" y="72" textAnchor="middle" fontSize="22" fontWeight="700" fill="var(--lime)" fontFamily="sans-serif">
            ?
          </text>
        </g>
      ) : (
        <g>
          <circle cx="184" cy="60" r="20" fill="var(--danger)" />
          <rect x="181" y="47" width="6" height="16" rx="3" fill="var(--on-danger)" />
          <circle cx="184" cy="70" r="3.5" fill="var(--on-danger)" />
        </g>
      )}
    </svg>
  );
}

/** Full-screen calm status page (not found, something went wrong): picture, big title, one short sentence,
 *  one primary action and an optional quiet second action. */
export function StatusScreen({
  kind,
  code,
  title,
  body,
  primary,
  secondary,
  alert = false,
}: {
  kind: 'lost' | 'broken';
  code?: string;
  title: string;
  body: string;
  primary: ReactNode;
  secondary?: ReactNode;
  alert?: boolean;
}) {
  return (
    <main id="main" className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-5 pb-safe pt-safe">
      <div role={alert ? 'alert' : undefined} className="surface rise-in flex flex-col items-center gap-4 px-5 py-8 text-center">
        <BusScene kind={kind} />
        {code ? (
          <p className="disp num text-6xl text-brand" aria-hidden>
            {code}
          </p>
        ) : null}
        <h1 className="text-2xl font-semibold">{title}</h1>
        <p className="max-w-xs text-muted">{body}</p>
        <div className="mt-2 flex w-full max-w-xs flex-col gap-3">
          {primary}
          {secondary}
        </div>
      </div>
    </main>
  );
}
