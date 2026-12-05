import type { LatLng } from '@/lib/map/cities';

/** Straight-line distance in km between two points (good enough for "how far is the next stop"). */
export function distanceKm(a: LatLng, b: LatLng): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

export type NavApp = 'google' | 'waze';
export const NAV_APPS: NavApp[] = ['google', 'waze'];

/** Opens turn-by-turn directions in the driver's map app (a normal link, not the Google Maps JS API). */
export function navigateUrl(app: NavApp, to: LatLng): string {
  const ll = `${to.lat.toFixed(6)},${to.lng.toFixed(6)}`;
  return app === 'waze'
    ? `https://waze.com/ul?ll=${ll}&navigate=yes`
    : `https://www.google.com/maps/dir/?api=1&destination=${ll}&travelmode=driving`;
}

// The driver's choice is kept on this phone only.
const NAV_KEY = 'rega-nav-app';
const NAV_EVENT = 'rega-nav-app-change';

export function readNavApp(): NavApp {
  try {
    return localStorage.getItem(NAV_KEY) === 'waze' ? 'waze' : 'google';
  } catch {
    return 'google';
  }
}

export function saveNavApp(app: NavApp): void {
  try {
    localStorage.setItem(NAV_KEY, app);
  } catch {
    // Private mode: the choice lasts until the page closes.
  }
  window.dispatchEvent(new Event(NAV_EVENT));
}

export function subscribeNavApp(onChange: () => void): () => void {
  window.addEventListener(NAV_EVENT, onChange);
  window.addEventListener('storage', onChange);
  return () => {
    window.removeEventListener(NAV_EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}
