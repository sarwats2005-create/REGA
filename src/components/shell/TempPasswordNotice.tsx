import { getTranslations } from 'next-intl/server';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { Notice } from '@/components/ui/Notice';

/** Shown on the home screen while someone still uses the temporary password the owner gave them. */
export async function TempPasswordNotice() {
  const t = await getTranslations('password');
  return (
    <Notice
      tone="warn"
      action={
        <ButtonLink href="/account#password" variant="secondary" size="sm">
          {t('change')}
        </ButtonLink>
      }
    >
      {t('tempWarning')}
    </Notice>
  );
}
