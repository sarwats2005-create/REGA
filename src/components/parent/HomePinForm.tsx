'use client';

import { useState, type FormEvent } from 'react';
import { useTranslations } from 'next-intl';
import { House } from 'lucide-react';
import { PinPicker, type ServiceArea } from '@/components/map/PinPicker';
import { Button } from '@/components/ui/Button';
import { Field } from '@/components/ui/Field';
import { Notice } from '@/components/ui/Notice';
import { setMyHome } from '@/lib/actions/home';
import type { ActionFail } from '@/lib/actions/result';
import { fieldError, useErrorText } from '@/lib/actions/use-error-text';
import { distanceKm } from '@/lib/driver/geo';
import type { LatLng } from '@/lib/map/cities';
import { normalizeDigits } from '@/lib/phone';

const WEAK_M = 50;

/**
 * The parent sets their home (owner rule 2026-12-13): ONE pin for all their children, inside the school's circle.
 * On the join link the PIN was just chosen, so it is passed in (`pin`); everywhere else the parent types it again.
 * A weak GPS reading (> 50 m) that was not moved by hand asks "Move the pin onto your house first" before saving.
 */
export function HomePinForm({
  area,
  initial,
  fallbackCenter,
  pin: knownPin,
  onSaved,
}: {
  area: ServiceArea | null;
  initial: LatLng | null;
  fallbackCenter: LatLng;
  pin?: string;
  onSaved: () => void;
}) {
  const t = useTranslations('myHome');
  const tm = useTranslations('map');
  const errorText = useErrorText();
  const [point, setPoint] = useState<LatLng | null>(initial);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [askWeak, setAskWeak] = useState(false);
  const [pin, setPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<ActionFail | null>(null);

  const outside = Boolean(area && point && distanceKm(point, area) * 1000 > area.radiusM);

  async function save(event: FormEvent | null, anyway = false) {
    event?.preventDefault();
    setProblem(null);
    if (!point) {
      setProblem({ ok: false, error: 'locationInvalid', field: 'home' });
      return;
    }
    if (outside) return;
    if (!anyway && accuracy !== null && accuracy > WEAK_M) {
      setAskWeak(true);
      return;
    }
    const usePin = knownPin ?? pin;
    if (!/^\d{4}$/.test(usePin)) {
      setProblem({ ok: false, error: 'pinInvalid', field: 'pin' });
      return;
    }
    setAskWeak(false);
    setBusy(true);
    try {
      const result = await setMyHome({ lat: point.lat, lng: point.lng, pin: usePin });
      if (result.ok) {
        onSaved();
        return;
      }
      setProblem(result);
    } catch {
      setProblem({ ok: false, error: 'generic' });
    }
    setBusy(false);
  }

  const homeError = fieldError(problem, 'home', errorText);
  const general = problem && !problem.field ? errorText(problem) : null;

  return (
    <form onSubmit={(event) => void save(event)} noValidate className="flex flex-col gap-4">
      <ol className="flex list-decimal flex-col gap-1 ps-5 text-sm">
        <li>{t('step1')}</li>
        <li>{t('step2')}</li>
        <li>{t('step3')}</li>
      </ol>
      <PinPicker
        value={point}
        onChange={(next) => {
          setPoint(next);
          setAskWeak(false);
        }}
        onAccuracy={setAccuracy}
        fallbackCenter={point ?? fallbackCenter}
        allowRemove={false}
        area={area}
      />
      {area ? <p className="text-sm text-muted">{t('areaHint')}</p> : null}
      {outside ? <Notice tone="error">{t('outside')}</Notice> : null}
      {homeError ? <Notice tone="error">{point ? homeError : tm('tapToPin')}</Notice> : null}
      {askWeak && accuracy !== null ? (
        <Notice tone="warn">
          <p className="font-semibold">{t('weakTitle')}</p>
          <p>{t('weakBody', { meters: accuracy })}</p>
          <Button variant="secondary" className="mt-2" onClick={() => void save(null, true)} loading={busy}>
            {t('saveAnyway')}
          </Button>
        </Notice>
      ) : null}
      {knownPin === undefined ? (
        <Field
          label={t('pin')}
          hint={t('pinHint')}
          error={fieldError(problem, 'pin', errorText)}
          ltr
          inputClassName="input-code"
          type="password"
          inputMode="numeric"
          autoComplete="current-password"
          maxLength={4}
          value={pin}
          onChange={(event) => setPin(normalizeDigits(event.target.value).replace(/\D/g, '').slice(0, 4))}
        />
      ) : null}
      {general ? <Notice tone="error">{general}</Notice> : null}
      <Button type="submit" size="lg" block loading={busy} disabled={outside} icon={<House aria-hidden className="size-5" />}>
        {busy ? t('saving') : t('save')}
      </Button>
      <p className="text-sm text-muted">{t('privacy')}</p>
    </form>
  );
}
