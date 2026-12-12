'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { CircleCheck, House, ShieldCheck } from 'lucide-react';
import { PinPicker } from '@/components/map/PinPicker';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Notice } from '@/components/ui/Notice';
import { EmptyState } from '@/components/ui/States';
import { saveHomeFromLink } from '@/lib/actions/location-link';
import type { ActionFail } from '@/lib/actions/result';
import { useErrorText } from '@/lib/actions/use-error-text';
import { ERBIL, type LatLng } from '@/lib/map/cities';

/** The parent stands at home, taps "Use my location", checks the pin, then saves. */
export function LocationShare({ token }: { token: string }) {
  const t = useTranslations('link');
  const errorText = useErrorText();
  const [point, setPoint] = useState<LatLng | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ActionFail | null>(null);
  const [done, setDone] = useState(false);
  const [askWeak, setAskWeak] = useState(false);

  async function save(anyway = false) {
    if (!point) return;
    // A weak GPS reading (> 50 m) that the parent did not fix by hand: ask them to move the pin first.
    if (!anyway && accuracy !== null && accuracy > 50) {
      setAskWeak(true);
      return;
    }
    setAskWeak(false);
    setBusy(true);
    setProblem(null);
    try {
      const result = await saveHomeFromLink({ token, lat: point.lat, lng: point.lng });
      if (result.ok) setDone(true);
      else setProblem(result);
    } catch {
      setProblem({ ok: false, error: 'generic' });
    } finally {
      setBusy(false);
    }
  }

  if (done) {
    return (
      <Card>
        <EmptyState icon={<CircleCheck className="size-7" />} tone="green" title={t('doneTitle')} body={t('doneBody')} />
      </Card>
    );
  }

  return (
    <>
      <Card>
        <CardHeader icon={<House className="size-5" />} tone="green" title={t('stepsTitle')} />
        <ol className="mt-3 flex list-decimal flex-col gap-1 ps-6 text-muted">
          <li>{t('step1')}</li>
          <li>{t('step2')}</li>
          <li>{t('step3')}</li>
        </ol>
        <div className="mt-4">
          <PinPicker
            value={point}
            onChange={(next) => {
              setPoint(next);
              setAskWeak(false);
            }} fallbackCenter={ERBIL} allowRemove={false} onAccuracy={setAccuracy} />
        </div>
      </Card>
      {problem ? <Notice tone="error">{errorText(problem)}</Notice> : null}
      {askWeak && accuracy !== null ? (
        <Notice tone="warn">
          <span className="block font-semibold">{t('weakTitle')}</span>
          <span className="block">{t('weakBody', { meters: accuracy })}</span>
          <Button variant="ghost" size="sm" className="mt-2" onClick={() => void save(true)}>
            {t('saveAnyway')}
          </Button>
        </Notice>
      ) : null}
      <Button size="lg" block disabled={!point} loading={busy} onClick={() => void save()} icon={<House aria-hidden className="size-5" />}>
        {busy ? t('saving') : t('save')}
      </Button>
      <p className="flex items-start gap-2 text-sm text-muted">
        <ShieldCheck aria-hidden className="mt-0.5 size-4 flex-none text-ok" />
        {t('privacy')}
      </p>
    </>
  );
}
