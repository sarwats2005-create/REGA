'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { ArrowRight, House } from 'lucide-react';
import type { ServiceArea } from '@/components/map/PinPicker';
import { HomePinForm } from '@/components/parent/HomePinForm';
import { ButtonLink } from '@/components/ui/ButtonLink';
import { EmptyState } from '@/components/ui/States';
import type { LatLng } from '@/lib/map/cities';

/** The pin form, then "Home saved" with a button back to the parent home screen. */
export function MyHomeForm({ area, initial, fallbackCenter }: { area: ServiceArea | null; initial: LatLng | null; fallbackCenter: LatLng }) {
  const t = useTranslations('myHome');
  const [saved, setSaved] = useState(false);
  if (saved) {
    return (
      <div className="flex flex-col gap-4">
        <EmptyState icon={<House className="size-7" />} tone="green" title={t('savedTitle')} body={t('savedBody')} />
        <ButtonLink href="/parent" size="lg" block icon={<ArrowRight aria-hidden className="size-5 rtl:-scale-x-100" />}>
          {t('continue')}
        </ButtonLink>
      </div>
    );
  }
  return <HomePinForm area={area} initial={initial} fallbackCenter={fallbackCenter} onSaved={() => setSaved(true)} />;
}
