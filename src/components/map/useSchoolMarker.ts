'use client';

import { useEffect } from 'react';
import { useTranslations } from 'next-intl';
import type { Map as MapLibreMap } from 'maplibre-gl';
import type { LatLng } from '@/lib/map/cities';
import { SCHOOL_SVG } from './icons';

type MapLib = typeof import('maplibre-gl');

/**
 * The school's own pin (owner 2026-12-14, migration 0025), shown on every parent, driver and admin map.
 * A DOM marker, so it stays across a change of look. A tap shows the word "School".
 */
export function useSchoolMarker(map: MapLibreMap | null, lib: MapLib | null, school: LatLng | null | undefined) {
  const t = useTranslations('map');
  const lat = school?.lat;
  const lng = school?.lng;
  useEffect(() => {
    if (!map || !lib || lat === undefined || lng === undefined) return;
    const element = document.createElement('div');
    element.className = 'map-school';
    element.innerHTML = SCHOOL_SVG;
    element.setAttribute('role', 'img');
    element.setAttribute('aria-label', t('school'));
    const popup = new lib.Popup({ offset: 22, closeButton: false }).setText(t('school'));
    const marker = new lib.Marker({ element }).setLngLat([lng, lat]).setPopup(popup).addTo(map);
    return () => {
      marker.remove();
    };
  }, [map, lib, lat, lng, t]);
}
