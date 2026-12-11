'use client';

import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Check } from 'lucide-react';
import { LogoutButton } from '@/components/shell/LogoutButton';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Notice } from '@/components/ui/Notice';
import { useRouter } from '@/i18n/navigation';
import { acceptConsent } from '@/lib/actions/consent';
import { useErrorText } from '@/lib/actions/use-error-text';

/** "I agree" tick box + one button. Without agreeing, the only way on is to log out. */
export function ConsentForm() {
  const t = useTranslations('consent');
  const errorText = useErrorText();
  const router = useRouter();
  const [agreed, setAgreed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function accept() {
    setError(null);
    startTransition(async () => {
      const result = await acceptConsent();
      if (!result.ok) {
        setError(errorText(result));
        return;
      }
      router.replace('/parent');
      router.refresh();
    });
  }

  return (
    <Card className="flex flex-col gap-4">
      <label className="check-row">
        <input type="checkbox" checked={agreed} onChange={(e) => setAgreed(e.target.checked)} />
        <span className="font-semibold">{t('agree')}</span>
      </label>
      {error ? <Notice tone="error">{error}</Notice> : null}
      <Button size="lg" block disabled={!agreed} loading={pending} onClick={accept} icon={<Check aria-hidden className="size-5" />}>
        {t('accept')}
      </Button>
      <p className="text-sm text-muted">{t('declineHint')}</p>
      <LogoutButton askFirst />
    </Card>
  );
}
