'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Link2, MapPinHouse } from 'lucide-react';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Notice } from '@/components/ui/Notice';
import { ShareBox } from '@/components/ui/ShareBox';
import type { ActionFail } from '@/lib/actions/result';
import { createLocationLink } from '@/lib/actions/students';
import { useErrorText } from '@/lib/actions/use-error-text';

/**
 * "Send location link": a one-time link for the parent. They open it at home, tap
 * "Share my location", and the home pin is saved. The link works once, for 7 days.
 */
export function LocationLinkCard({
  studentId,
  hasHome,
  homeInfo,
  parentPhone,
}: {
  studentId: string;
  hasHome: boolean;
  homeInfo: string | null;
  parentPhone?: string;
}) {
  const t = useTranslations('students');
  const errorText = useErrorText();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ActionFail | null>(null);
  const [link, setLink] = useState<{ url: string; expiresText: string } | null>(null);

  async function make() {
    setBusy(true);
    setProblem(null);
    try {
      const result = await createLocationLink(studentId);
      if (result.ok) setLink(result.data);
      else setProblem(result);
    } catch {
      setProblem({ ok: false, error: 'generic' });
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <CardHeader icon={<MapPinHouse className="size-5" />} tone="blue" title={t('linkTitle')} hint={t('linkHint')} />
      <div className="mt-4 flex flex-col gap-3">
        {homeInfo ? <Notice tone={hasHome ? 'success' : 'info'}>{homeInfo}</Notice> : null}
        {problem ? <Notice tone="error">{errorText(problem)}</Notice> : null}
        {link ? (
          <>
            <ShareBox shown={link.url} message={t('linkMessage', { url: link.url })} whatsappPhone={parentPhone} />
            <p className="text-sm text-muted">
              {t('linkExpires', { date: link.expiresText })}
            </p>
          </>
        ) : (
          <Button variant="secondary" block loading={busy} onClick={() => void make()} icon={<Link2 aria-hidden className="size-5" />}>
            {t('linkMake')}
          </Button>
        )}
      </div>
    </Card>
  );
}
