import { getTranslations } from 'next-intl/server';
import { House, MapPin } from 'lucide-react';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Card } from '@/components/ui/Card';
import { EmptyState } from '@/components/ui/States';

export default async function NotFound() {
  const t = await getTranslations('common');
  return (
    <main id="main" className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center px-4 pb-safe pt-safe">
      <Card>
        <EmptyState
          icon={<MapPin className="size-7" />}
          tone="gray"
          title={t('notFoundTitle')}
          body={t('notFoundBody')}
          action={
            <ButtonLink href="/" block size="lg" icon={<House aria-hidden className="size-5" />}>
              {t('goHome')}
            </ButtonLink>
          }
        />
      </Card>
    </main>
  );
}
