import { getTranslations } from 'next-intl/server';

export function Skeleton({ className = '' }: { className?: string }) {
  return <div aria-hidden className={`skeleton ${className}`} />;
}

/** Loading screen with the same shape as a real page (top bar, hero card, content card). */
export async function PageSkeleton() {
  const t = await getTranslations('common');
  return (
    <div className="flex min-h-dvh flex-col" aria-busy="true">
      <span className="sr-only" role="status">
        {t('loading')}
      </span>
      <div className="glass-bar sticky top-0 border-b border-line/70 pt-safe">
        <div className="mx-auto flex h-14 max-w-3xl items-center px-4">
          <Skeleton className="h-6 w-40" />
        </div>
      </div>
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-4 pt-4 md:px-6">
        <Skeleton className="h-28 w-full rounded-hero" />
        <Skeleton className="h-48 w-full rounded-card" />
      </div>
    </div>
  );
}
