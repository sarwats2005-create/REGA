import { getTranslations } from 'next-intl/server';
import { RotateCw } from 'lucide-react';
import { ButtonLink } from './ButtonLink';
import { Card } from './Card';
import { ErrorState } from './States';

/** "Could not load" card with a button that loads the same page again. */
export async function LoadError({ retryHref }: { retryHref: string }) {
  const t = await getTranslations('common');
  return (
    <Card>
      <ErrorState
        title={t('errorTitle')}
        body={t('errorBody')}
        action={
          <ButtonLink href={retryHref} variant="secondary" block icon={<RotateCw aria-hidden className="size-5" />}>
            {t('retry')}
          </ButtonLink>
        }
      />
    </Card>
  );
}
