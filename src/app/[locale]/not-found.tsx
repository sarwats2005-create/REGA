import { getTranslations } from 'next-intl/server';
import { House } from 'lucide-react';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { StatusScreen } from '@/components/shell/StatusScreen';

export default async function NotFound() {
  const t = await getTranslations('common');
  return (
    <StatusScreen
      kind="lost"
      code="404"
      title={t('notFoundTitle')}
      body={t('notFoundBody')}
      primary={
        <ButtonLink href="/" block size="lg" icon={<House aria-hidden className="size-5" />}>
          {t('goHome')}
        </ButtonLink>
      }
    />
  );
}
