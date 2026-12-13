'use client';

import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';
import { useLocale } from 'next-intl';
import type { Map as MapLibreMap, StyleSpecification } from 'maplibre-gl';
import { isRtl, type Locale } from '@/i18n/routing';
import type { LatLng } from '@/lib/map/cities';
import { carryOwnLayers, localizeStyle, mapStyleUrl, type MapLook } from '@/lib/map/style';

type MapLib = typeof import('maplibre-gl');

export interface MapState {
  map: MapLibreMap | null;
  lib: MapLib | null;
  failed: boolean;
  /** Street map or satellite. */
  look: MapLook;
  setLook: (look: MapLook) => void;
  /** Goes up each time a new map look has loaded: effects that add our own layers re-check on it. */
  styleKey: number;
}

/**
 * Makes a MapLibre map inside `ref` once. The map code (~800 kB) loads only on screens that show a map.
 *
 * Every map works like a phone map app (owner 2026-12-12, "like Google Maps"): one finger moves it,
 * two fingers zoom, turn it all the way round and tilt it, a double tap zooms in (double tap and slide
 * zooms with one finger), and it keeps gliding after a flick. The buttons (compass, zoom, map / satellite,
 * my location) are drawn by `MapControls`; a metric scale sits in the bottom corner. Dark mode follows the
 * phone, also while the map is open, and our own lines survive a change of look.
 */
export function useMap(
  ref: RefObject<HTMLDivElement | null>,
  initial: { center: LatLng; zoom: number },
  /** `dark`: true / false forces night / day colours (driver navigation); null or left out = follow the phone. */
  options: { dark?: boolean | null } = {},
): MapState {
  const locale = useLocale() as Locale;
  const [state, setState] = useState<{ map: MapLibreMap | null; lib: MapLib | null; failed: boolean }>({
    map: null,
    lib: null,
    failed: false,
  });
  const [look, setLookState] = useState<MapLook>('streets');
  const [styleKey, setStyleKey] = useState(0);
  const lookRef = useRef<MapLook>('streets');
  const forcedDark = options.dark ?? null;
  const darkRef = useRef<boolean | null>(forcedDark);

  useEffect(() => {
    let map: MapLibreMap | null = null;
    let observer: ResizeObserver | null = null;
    let cancelled = false;
    // If the map has not appeared after 20 s (no internet, blocked tiles), say so.
    const timer = window.setTimeout(() => {
      if (!cancelled && !map?.loaded()) setState((s) => (s.map ? s : { ...s, failed: true }));
    }, 20_000);

    import('maplibre-gl')
      .then((lib) => {
        if (cancelled || !ref.current) return;
        // The worker file is copied to public/ by scripts/copy-map-worker.ts.
        lib.setWorkerUrl(`/vendor/maplibre/${lib.getVersion()}/maplibre-gl-worker.mjs`);
        const made = new lib.Map({
          container: ref.current,
          style: mapStyleUrl('streets', darkRef.current ?? undefined),
          center: [initial.center.lng, initial.center.lat],
          zoom: initial.zoom,
          maxPitch: 70,
          attributionControl: { compact: true },
          // All gestures on: drag, pinch, two-finger turn + tilt, double tap, keyboard, flick.
          dragRotate: true,
          pitchWithRotate: true,
          touchPitch: true,
          touchZoomRotate: true,
          doubleClickZoom: true,
          keyboard: true,
          transformStyle: (_previous, next) => localizeStyle(next, locale),
        });
        made.addControl(new lib.ScaleControl({ unit: 'metric', maxWidth: 90 }), isRtl(locale) ? 'bottom-right' : 'bottom-left');
        made.once('load', () => {
          // MapLibre opens the "compact" credits at first; on a 360 px phone that covers the map. Start folded (ⓘ).
          made.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
          if (!cancelled) setState({ map: made, lib, failed: false });
        });
        made.on('style.load', () => {
          if (!cancelled) setStyleKey((k) => k + 1);
        });
        map = made;
        // Redraw when the box changes size (side menu, full screen, phone turned); otherwise tiles stay grey.
        observer = new ResizeObserver(() => made.resize());
        observer.observe(ref.current);
      })
      .catch(() => {
        if (!cancelled) setState((s) => ({ ...s, failed: true }));
      });

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      observer?.disconnect();
      map?.remove();
    };
    // The map is made once; later moves use flyTo / fitBounds.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const { map } = state;

  /** Load a look (keeps our own lines, the camera and the markers). */
  const apply = useCallback(
    (next: MapLook) => {
      if (!map) return;
      map.setStyle(mapStyleUrl(next, darkRef.current ?? undefined), {
        transformStyle: (previous: StyleSpecification | undefined, style: StyleSpecification) =>
          carryOwnLayers(previous, localizeStyle(style, locale)),
      });
    },
    [map, locale],
  );

  const setLook = useCallback(
    (next: MapLook) => {
      if (next === lookRef.current) return;
      lookRef.current = next;
      setLookState(next);
      apply(next);
    },
    [apply],
  );

  // The phone switches between light and dark: switch the street map with it.
  useEffect(() => {
    if (!map) return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => {
      if (lookRef.current === 'streets' && darkRef.current === null) apply('streets');
    };
    media.addEventListener('change', onChange);
    return () => media.removeEventListener('change', onChange);
  }, [map, apply]);

  // Day / night forced by the screen (driver navigation): load the other street map when it changes.
  useEffect(() => {
    if (!map || darkRef.current === forcedDark) return;
    darkRef.current = forcedDark;
    if (lookRef.current === 'streets') apply('streets');
  }, [map, forcedDark, apply]);

  return { ...state, look, setLook, styleKey };
}
