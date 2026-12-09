'use client';

import { useLocale, useTranslations } from 'next-intl';
import { ShareBox } from '@/components/ui/ShareBox';
import { Notice } from '@/components/ui/Notice';

/** A new admin's login: shown ONCE, to pass on by WhatsApp or read out. */
export function AdminCredentials({ email, password }: { email: string; password: string }) {
  const t = useTranslations('owner');
  const locale = useLocale();
  const loginUrl = `${window.location.origin}/${locale}/login`;
  return (
    <div className="flex flex-col gap-3">
      <Notice tone="info">{t('credentialsBody')}</Notice>
      <dl className="flex flex-col gap-1">
        <dt className="text-sm text-muted">{t('adminEmail')}</dt>
        <dd className="font-semibold">
          <bdi className="num">{email}</bdi>
        </dd>
        <dt className="mt-2 text-sm text-muted">{t('tempPassword')}</dt>
      </dl>
      <ShareBox secret shown={password} message={t('credentialsMessage', { url: loginUrl, email, password })} />
    </div>
  );
}
