'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import type { Marker } from 'maplibre-gl';
import type { LatLng } from '@/lib/map/cities';
import { BUS_SVG } from './icons';
import { MapFrame } from './MapFrame';
import { useMap } from './useMap';

export interface AdminBus extends LatLng {
  /** Route id. */
  id: string;
  label: string;
  stale: boolean;
}

/**
 * The school admin's map: every bus of the school that is on the road now, with its route name.
 * The page reloads every 15 s; markers move in place. The view re-frames only when buses join or leave.
 */
export function AdminLiveMap({ buses, fallbackCenter }: { buses: AdminBus[]; fallbackCenter: LatLng }) {
  const t = useTranslations('map');
  const containerRef = useRef<HTMLDivElement>(null);
  const { map, lib, failed } = useMap(containerRef, { center: buses[0] ?? fallbackCenter, zoom: buses.length ? 13 : 12 });
  const markers = useRef(new Map<string, Marker>());
  const framedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!map || !lib) return;
    const seen = new Set<string>();
    for (const bus of buses) {
      seen.add(bus.id);
      let marker = markers.current.get(bus.id);
      if (!marker) {
        // The bus icon is the marker; the route name hangs under it (CSS .map-tag).
        const element = document.createElement('div');
        element.className = 'map-bus';
        element.innerHTML = BUS_SVG;
        const tag = document.createElement('span');
        tag.className = 'map-tag';
        element.append(tag);
        element.setAttribute('role', 'img');
        marker = new lib.Marker({ element }).setLngLat([bus.lng, bus.lat]).addTo(map);
        markers.current.set(bus.id, marker);
      } else {
        marker.setLngLat([bus.lng, bus.lat]);
      }
      const element = marker.getElement();
      const tag = element.querySelector('.map-tag');
      if (tag) tag.textContent = bus.label;
      element.classList.toggle('map-bus-stale', bus.stale);
      element.setAttribute('aria-label', `${bus.label}: ${bus.stale ? t('busStale') : t('bus')}`);
    }
    for (const [id, marker] of markers.current) {
      if (!seen.has(id)) {
        marker.remove();
        markers.current.delete(id);
      }
    }

    const key = buses
      .map((b) => b.id)
      .sort()
      .join(',');
    if (framedFor.current === key) return;
    framedFor.current = key;
    if (buses.length === 1 && buses[0]) {
      map.easeTo({ center: [buses[0].lng, buses[0].lat], zoom: 14, duration: 500 });
    } else if (buses.length > 1) {
      const bounds = new lib.LngLatBounds();
      for (const b of buses) bounds.extend([b.lng, b.lat]);
      map.fitBounds(bounds, { padding: 70, maxZoom: 15, duration: 500 });
    }
  }, [map, lib, buses, t]);

  useEffect(() => {
    const all = markers.current;
    return () => {
      for (const marker of all.values()) marker.remove();
      all.clear();
    };
  }, []);

  return <MapFrame containerRef={containerRef} ready={Boolean(map)} failed={failed} label={t('adminMapLabel')} />;
}
