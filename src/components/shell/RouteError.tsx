'use client';

import { useTranslations } from 'next-intl';
import { RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ErrorState } from '@/components/ui/States';

/** Shown by every error.tsx: plain words and a retry button. */
export function RouteError({ reset }: { reset: () => void }) {
  const t = useTranslations('common');
  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 pb-safe pt-safe">
      <Card>
        <ErrorState
          title={t('errorTitle')}
          body={t('errorBody')}
          action={
            <Button block size="lg" icon={<RefreshCw aria-hidden className="size-5" />} onClick={reset}>
              {t('retry')}
            </Button>
          }
        />
      </Card>
    </div>
  );
}
