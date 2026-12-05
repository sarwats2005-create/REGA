'use client';

import { useEffect } from 'react';
// Imported here so the "install app" event is caught as early as possible.
import '@/lib/pwa/install-store';

/** Registers the service worker (offline page, app install, push alerts). Production only. */
export function SwRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return;
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.register('/sw.js', { scope: '/', updateViaCache: 'none' }).catch((error: unknown) => {
      // The app still works without it; only offline page and install are lost.
      console.warn('Service worker registration failed', error);
    });
  }, []);

  return null;
}
