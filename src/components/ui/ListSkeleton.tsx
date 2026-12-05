import { getTranslations } from 'next-intl/server';
import { Skeleton } from './Skeleton';

/** Loading screen shaped like a list page: top bar, a button, then rows. */
export async function ListSkeleton() {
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
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 px-4 pt-4 md:px-6">
        <Skeleton className="h-13 w-full" />
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="h-16 w-full rounded-card" />
        ))}
      </div>
    </div>
  );
}
