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
  const { map, lib, failed, styleKey } = useMap(containerRef, { center: bus ?? stop ?? { lat: 36.19, lng: 44.01 }, zoom: 16 });
  const busMarker = useRef<Marker | null>(null);
  const stopMarker = useRef<Marker | null>(null);
  const bearing = useRef(0);
  /** The zoom the driver chose with two fingers; following keeps it. */
  const followZoom = useRef(17);
  /** A finger is on the map: do not move the camera under it. */
  const touching = useRef(false);
  const moveCb = useRef(onUserMove);
  useEffect(() => {
    moveCb.current = onUserMove;
  }, [onUserMove]);

  // Route line layers (again after the phone switches light / dark).
  useEffect(() => {
    if (!map || map.getSource('rega-nav-route')) return;
    map.addSource('rega-nav-route', { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id: 'rega-nav-route-casing',
      type: 'line',
      source: 'rega-nav-route',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': token('--blue', '#0250b0'), 'line-width': 16, 'line-opacity': 0.25 },
    });
    map.addLayer({
      id: 'rega-nav-route-line',
      type: 'line',
      source: 'rega-nav-route',
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': token('--blue', '#0250b0'), 'line-width': 7 },
    });
  }, [map, styleKey]);

  useEffect(() => {
    if (!map) return;
    // Pan or turn the map with a finger: stop following, so the driver can look around.
    // Pinch zoom keeps following, at the new zoom (like phone map apps).
    const userMoved = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) moveCb.current();
    };
    const userZoomed = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) followZoom.current = map.getZoom();
    };
    const box = map.getCanvasContainer();
    const fingers = (e: TouchEvent) => {
      touching.current = e.touches.length > 0;
    };
    map.on('dragstart', userMoved);
    map.on('rotatestart', userMoved);
    map.on('zoom', userZoomed);
    box.addEventListener('touchstart', fingers, { passive: true });
    box.addEventListener('touchend', fingers, { passive: true });
    box.addEventListener('touchcancel', fingers, { passive: true });
    return () => {
      map.off('dragstart', userMoved);
      map.off('rotatestart', userMoved);
      map.off('zoom', userZoomed);
      box.removeEventListener('touchstart', fingers);
      box.removeEventListener('touchend', fingers);
      box.removeEventListener('touchcancel', fingers);
    };
  }, [map]);

  useEffect(() => {
    const source = map?.getSource('rega-nav-route') as GeoJSONSource | undefined;
    source?.setData(
      line && line.length > 1
        ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: line } }
        : { type: 'FeatureCollection', features: [] },
    );
  }, [map, line, styleKey]);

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

  // Camera: follow (tilted, heading up) or overview (whole route, flat). Runs on each new GPS point.
  const busLat = bus?.lat;
  const busLng = bus?.lng;
  useEffect(() => {
    if (!map || !lib) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (overview && line && line.length > 1) {
      const bounds = new lib.LngLatBounds();
      for (const c of line) bounds.extend(c);
      map.fitBounds(bounds, { padding: { top: 170, bottom: 280, left: 50, right: 50 }, pitch: 0, bearing: 0, duration: reduce ? 0 : 800 });
      return;
    }
    if (follow && busLat !== undefined && busLng !== undefined && !touching.current) {
      map.easeTo({
        center: [busLng, busLat],
        bearing: bearing.current,
        pitch: 55,
        zoom: followZoom.current,
        padding: { top: 140, bottom: 300, left: 0, right: 0 },
        duration: reduce ? 0 : 900,
      });
    }
  }, [map, lib, busLat, busLng, follow, overview, line]);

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
