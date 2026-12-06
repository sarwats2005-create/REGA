'use client';

import { useSyncExternalStore } from 'react';
import { useTranslations } from 'next-intl';
import { WifiOff01 } from '@/components/icons/animated';

function subscribe(onChange: () => void): () => void {
  window.addEventListener('online', onChange);
  window.addEventListener('offline', onChange);
  return () => {
    window.removeEventListener('online', onChange);
    window.removeEventListener('offline', onChange);
  };
}

/** Red banner at the top whenever the phone has no internet. */
export function OfflineBanner() {
  const t = useTranslations('common');
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true,
  );
  if (online) return null;

  return (
    <div
      role="alert"
      className="fixed inset-x-0 top-0 z-50 flex items-center justify-center gap-2 bg-ink px-4 pt-[max(0.5rem,env(safe-area-inset-top))] pb-2 text-center text-sm font-semibold text-app"
    >
      <WifiOff01 aria-hidden size={16} animate className="flex-none" />
      <span>{t('offline')}</span>
    </div>
  );
}
