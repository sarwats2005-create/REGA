'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import type { Marker } from 'maplibre-gl';
import type { LatLng } from '@/lib/map/cities';
import { circleRing } from '@/lib/map/geometry';
import { MapControls } from './MapControls';
import { MapFrame } from './MapFrame';
import type { ServiceArea } from './PinPicker';
import { useMap } from './useMap';

const AREA = 'rega-view-area';

/**
 * A child's home on a map, LOOK ONLY (owner rule 2026-12-13: admins view homes, only the parent sets them).
 * The pin cannot be dragged and a tap does nothing. The school's service circle is drawn dashed, when given.
 */
export function HomeView({ home, area = null }: { home: LatLng; area?: ServiceArea | null }) {
  const t = useTranslations('map');
  const containerRef = useRef<HTMLDivElement>(null);
  const { map, lib, failed, look, setLook, styleKey } = useMap(containerRef, { center: home, zoom: 16 });
  const markerRef = useRef<Marker | null>(null);

  useEffect(() => {
    if (!map || !lib) return;
    markerRef.current?.remove();
    markerRef.current = new lib.Marker({ draggable: false, color: '#0250b0', scale: 1.2 }).setLngLat([home.lng, home.lat]).addTo(map);
    return () => {
      markerRef.current?.remove();
      markerRef.current = null;
    };
  }, [map, lib, home]);

  useEffect(() => {
    if (!map || !area || map.getSource(AREA)) return;
    map.addSource(AREA, {
      type: 'geojson',
      data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [circleRing(area, area.radiusM, 96)] } },
    });
    map.addLayer({
      id: AREA,
      type: 'line',
      source: AREA,
      paint: { 'line-color': '#0250b0', 'line-opacity': 0.7, 'line-width': 2, 'line-dasharray': [2, 2] },
    });
  }, [map, area, styleKey]);

  return (
    <MapFrame containerRef={containerRef} ready={Boolean(map)} failed={failed} label={t('pinMapLabel')}>
      {map ? <MapControls map={map} look={look} setLook={setLook} /> : null}
    </MapFrame>
  );
}
