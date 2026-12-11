'use client';

import { useEffect, useState, type RefObject } from 'react';
import { useLocale } from 'next-intl';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { isRtl } from '@/i18n/routing';
import type { LatLng } from '@/lib/map/cities';
import { localizeStyle, mapStyleUrl } from '@/lib/map/style';

type MapLib = typeof import('maplibre-gl');

export interface MapState {
  map: MapLibreMap | null;
  lib: MapLib | null;
  failed: boolean;
}

/**
 * Makes a MapLibre map inside `ref` once. The map code (~800 kB) loads only on screens
 * that show a map. Rotation and tilt are off by default (a flat map is easier for parents and admins);
 * driver maps pass `rotate` so two fingers can turn the map all the way round (owner 2026-12-11).
 * The compass button then turns it back to north.
 */
export function useMap(
  ref: RefObject<HTMLDivElement | null>,
  initial: { center: LatLng; zoom: number; rotate?: boolean },
): MapState {
  const locale = useLocale();
  const [state, setState] = useState<MapState>({ map: null, lib: null, failed: false });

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
          style: mapStyleUrl(),
          center: [initial.center.lng, initial.center.lat],
          zoom: initial.zoom,
          attributionControl: { compact: true },
          dragRotate: Boolean(initial.rotate),
          pitchWithRotate: false,
          touchPitch: false,
          transformStyle: (_previous, next) => localizeStyle(next, locale),
        });
        if (!initial.rotate) made.touchZoomRotate.disableRotation();
        made.addControl(
          new lib.NavigationControl({ showCompass: Boolean(initial.rotate), visualizePitch: false }),
          isRtl(locale) ? 'top-left' : 'top-right',
        );
        made.once('load', () => {
          // MapLibre opens the "compact" credits at first; on a 360 px phone that covers the map. Start folded (ⓘ).
          made.getContainer().querySelector('.maplibregl-ctrl-attrib')?.classList.remove('maplibregl-compact-show');
          if (!cancelled) setState({ map: made, lib, failed: false });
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

  return state;
}
