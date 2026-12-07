'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import type { Feature, LineString } from 'geojson';
import type { GeoJSONSource, Marker } from 'maplibre-gl';
import { X } from 'lucide-react';
import { AnimateIcon, Expand } from '@/components/icons/animated';
import type { LatLng } from '@/lib/map/cities';
import { MapFrame } from './MapFrame';
import { useFullScreen } from './useFullScreen';
import { useMap } from './useMap';

export interface MapStop extends LatLng {
  id: string;
  order: number;
  name: string;
}

const LINE = 'route-line';

/** The route's stops as numbered pins, joined in order (straight lines, not road directions), with a Full screen button. */
export function RouteMap({ stops, fallbackCenter, className = '' }: { stops: MapStop[]; fallbackCenter: LatLng; className?: string }) {
  const t = useTranslations('map');
  const tc = useTranslations('common');
  const containerRef = useRef<HTMLDivElement>(null);
  const [full, setFull] = useFullScreen(containerRef);
  const first = stops[0];
  const { map, lib, failed } = useMap(containerRef, {
    center: first ? { lat: first.lat, lng: first.lng } : fallbackCenter,
    zoom: 13,
  });
  const markersRef = useRef<Marker[]>([]);

  useEffect(() => {
    if (!map || !lib) return;
    for (const marker of markersRef.current) marker.remove();
    markersRef.current = stops.map((stop) => {
      const element = document.createElement('div');
      element.className = 'map-stop';
      element.textContent = String(stop.order);
      element.title = `${stop.order}. ${stop.name}`;
      element.setAttribute('aria-label', `${stop.order}. ${stop.name}`);
      return new lib.Marker({ element }).setLngLat([stop.lng, stop.lat]).addTo(map);
    });

    const data: Feature<LineString> = {
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: stops.map((s) => [s.lng, s.lat]) },
    };
    const source = map.getSource<GeoJSONSource>(LINE);
    if (source) {
      source.setData(data);
    } else {
      map.addSource(LINE, { type: 'geojson', data });
      map.addLayer({
        id: LINE,
        type: 'line',
        source: LINE,
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': '#0250b0', 'line-width': 4, 'line-opacity': 0.75, 'line-dasharray': [2, 1.5] },
      });
    }

    if (stops.length === 1 && first) {
      map.easeTo({ center: [first.lng, first.lat], zoom: 15, duration: 400 });
    } else if (stops.length > 1) {
      const bounds = new lib.LngLatBounds();
      for (const stop of stops) bounds.extend([stop.lng, stop.lat]);
      map.fitBounds(bounds, { padding: 56, maxZoom: 16, duration: 400 });
    }
  }, [map, lib, stops, first]);

  useEffect(
    () => () => {
      for (const marker of markersRef.current) marker.remove();
    },
    [],
  );

  return (
    <MapFrame
      containerRef={containerRef}
      ready={Boolean(map)}
      failed={failed}
      label={t('routeMapLabel')}
      tall
      full={full}
      className={`map-tools ${className}`}
    >
      <AnimateIcon animateOnHover animateOnTap asChild>
        <button
          type="button"
          className="map-chip absolute end-3 top-[calc(env(safe-area-inset-top,0px)+0.75rem)] z-[2]"
          aria-pressed={full}
          onClick={() => setFull((open) => !open)}
        >
          {full ? <X aria-hidden className="size-5" /> : <Expand aria-hidden size={20} />}
          <span>{full ? tc('close') : t('fullScreen')}</span>
        </button>
      </AnimateIcon>
    </MapFrame>
  );
}
