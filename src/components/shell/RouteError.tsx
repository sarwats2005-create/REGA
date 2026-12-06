'use client';

import { useTranslations } from 'next-intl';
import { House, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { StatusScreen } from './StatusScreen';

/** Shown by every error.tsx: a calm picture, plain words, "Try again" and a way home. */
export function RouteError({ reset }: { reset: () => void }) {
  const t = useTranslations('common');
  return (
    <StatusScreen
      kind="broken"
      alert
      title={t('errorTitle')}
      body={t('errorBody')}
      primary={
        <Button block size="lg" icon={<RefreshCw aria-hidden className="size-5" />} onClick={reset}>
          {t('retry')}
        </Button>
      }
      secondary={
        <ButtonLink href="/" variant="secondary" block size="lg" icon={<House aria-hidden className="size-5" />}>
          {t('goHome')}
        </ButtonLink>
      }
    />
  );
}
