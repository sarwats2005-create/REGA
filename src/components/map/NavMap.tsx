'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import type { GeoJSONSource, Marker } from 'maplibre-gl';
import type { LatLng } from '@/lib/map/cities';
import { useMap } from './useMap';

const NAV_ARROW =
  '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 18-7-4-7 4z"/></svg>';

export interface NavMapFix extends LatLng {
  heading: number | null;
}

/** A colour from the design tokens (MapLibre needs a real colour, not var(--x)). */
const token = (name: string, fallback: string) =>
  (typeof window !== 'undefined' && getComputedStyle(document.documentElement).getPropertyValue(name).trim()) || fallback;

/**
 * The navigation map (Uber style): tilted, turned so the road ahead points up, following the bus.
 * Dragging the map stops following until `follow` is set again. `overview` shows the whole route flat.
 */
export function NavMap({
  bus,
  line,
  stop,
  follow,
  overview,
  onUserMove,
}: {
  bus: NavMapFix | null;
  line: [number, number][] | null;
  stop: (LatLng & { order: number }) | null;
  follow: boolean;
  overview: boolean;
  onUserMove: () => void;
}) {
  const t = useTranslations('map');
  const containerRef = useRef<HTMLDivElement>(null);
  const { map, lib, failed } = useMap(containerRef, { center: bus ?? stop ?? { lat: 36.19, lng: 44.01 }, zoom: 16 });
  const busMarker = useRef<Marker | null>(null);
  const stopMarker = useRef<Marker | null>(null);
  const bearing = useRef(0);
  const moveCb = useRef(onUserMove);
  useEffect(() => {
    moveCb.current = onUserMove;
  }, [onUserMove]);

  // Route line layers, once.
  useEffect(() => {
    if (!map) return;
    if (!map.getSource('nav-route')) {
      map.addSource('nav-route', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
      map.addLayer({
        id: 'nav-route-casing',
        type: 'line',
        source: 'nav-route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': token('--blue', '#4891d1'), 'line-width': 16, 'line-opacity': 0.25 },
      });
      map.addLayer({
        id: 'nav-route-line',
        type: 'line',
        source: 'nav-route',
        layout: { 'line-cap': 'round', 'line-join': 'round' },
        paint: { 'line-color': token('--blue', '#4891d1'), 'line-width': 7 },
      });
    }
    const userMoved = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) moveCb.current();
    };
    map.on('dragstart', userMoved);
    map.on('zoomstart', userMoved);
    return () => {
      map.off('dragstart', userMoved);
      map.off('zoomstart', userMoved);
    };
  }, [map]);

  useEffect(() => {
    const source = map?.getSource('nav-route') as GeoJSONSource | undefined;
    source?.setData(
      line && line.length > 1
        ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line } }
        : { type: 'FeatureCollection', features: [] },
    );
  }, [map, line]);

  // The bus: an orange arrow pointing up (the map turns, not the arrow).
  useEffect(() => {
    if (!map || !lib || !bus) return;
    if (!busMarker.current) {
      const element = document.createElement('div');
      element.className = 'map-bus';
      element.innerHTML = NAV_ARROW;
      element.setAttribute('aria-label', t('busHere'));
      busMarker.current = new lib.Marker({ element, pitchAlignment: 'map', rotationAlignment: 'map' }).setLngLat([bus.lng, bus.lat]).addTo(map);
    }
    busMarker.current.setLngLat([bus.lng, bus.lat]);
    if (bus.heading !== null) bearing.current = bus.heading;
    busMarker.current.setRotation(bearing.current);
  }, [map, lib, bus, t]);

  // The stop the bus drives to.
  useEffect(() => {
    if (!map || !lib) return;
    stopMarker.current?.remove();
    stopMarker.current = null;
    if (!stop) return;
    const element = document.createElement('div');
    element.className = 'map-stop map-stop-next';
    element.textContent = String(stop.order);
    stopMarker.current = new lib.Marker({ element }).setLngLat([stop.lng, stop.lat]).addTo(map);
  }, [map, lib, stop]);

  // Camera: follow (tilted, heading up) or overview (whole route, flat).
  useEffect(() => {
    if (!map || !lib) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (overview && line && line.length > 1) {
      const bounds = new lib.LngLatBounds();
      for (const c of line) bounds.extend(c);
      map.fitBounds(bounds, { padding: { top: 170, bottom: 280, left: 50, right: 50 }, pitch: 0, bearing: 0, duration: reduce ? 0 : 800 });
      return;
    }
    if (follow && bus) {
      map.easeTo({
        center: [bus.lng, bus.lat],
        bearing: bearing.current,
        pitch: 55,
        zoom: 17,
        padding: { top: 140, bottom: 300, left: 0, right: 0 },
        duration: reduce ? 0 : 900,
      });
    }
  }, [map, lib, bus, follow, overview, line]);

  useEffect(
    () => () => {
      busMarker.current?.remove();
      stopMarker.current?.remove();
    },
    [],
  );

  return (
    <div className="nav-map absolute inset-0 bg-[var(--map-bg)]" role="region" aria-label={t('driverMapLabel')}>
      <div ref={containerRef} className="h-full w-full" />
      {!map && !failed ? <div aria-hidden className="skeleton absolute inset-0 rounded-none" /> : null}
    </div>
  );
}
