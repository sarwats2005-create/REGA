import { getTranslations } from 'next-intl/server';
import { MapPinned } from 'lucide-react';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Notice } from '@/components/ui/Notice';

/** Warning for admins while the school's location is not set (migration 0025): drivers can't finish trips at school. */
export async function SchoolPlaceMissing() {
  const t = await getTranslations('schoolPlace');
  return (
    <Notice
      tone="warn"
      action={
        <ButtonLink href="/admin/school-place" variant="secondary" size="md" icon={<MapPinned aria-hidden className="size-5" />}>
          {t('missingAction')}
        </ButtonLink>
      }
    >
      <strong className="block font-semibold">{t('missingTitle')}</strong>
      {t('missingBody')}
    </Notice>
  );
}
