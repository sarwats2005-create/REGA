'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import type { Map as MapLibreMap, Marker } from 'maplibre-gl';
import { distanceKm } from '@/lib/driver/geo';
import type { LatLng } from '@/lib/map/cities';
import { BUS_SVG, HOME_SVG } from './icons';
import { MapFrame } from './MapFrame';
import { useMap } from './useMap';

/** How long the bus takes to glide to a new position. Positions arrive about every 5 s. */
const GLIDE_MS = 2500;
/** A jump longer than this (GPS glitch, phone was offline) is drawn at once, not glided. */
const GLIDE_MAX_KM = 2;

type LngLatBoundsClass = typeof import('maplibre-gl')['LngLatBounds'];

function frame(map: MapLibreMap, Bounds: LngLatBoundsClass, points: LatLng[]): void {
  if (points.length === 1 && points[0]) {
    map.easeTo({ center: [points[0].lng, points[0].lat], zoom: 15, duration: 500 });
  } else if (points.length > 1) {
    const bounds = new Bounds();
    for (const p of points) bounds.extend([p.lng, p.lat]);
    map.fitBounds(bounds, { padding: 70, maxZoom: 16, duration: 500 });
  }
}

/**
 * The parent's map: their own home and the bus, nothing else. The bus glides between
 * positions and turns grey when it has not moved on the map for a while (`stale`).
 */
export function ParentMap({
  home,
  bus,
  stale,
  fallbackCenter,
}: {
  home: LatLng | null;
  bus: LatLng | null;
  stale: boolean;
  fallbackCenter: LatLng;
}) {
  const t = useTranslations('map');
  const containerRef = useRef<HTMLDivElement>(null);
  const { map, lib, failed } = useMap(containerRef, { center: bus ?? home ?? fallbackCenter, zoom: bus || home ? 15 : 12 });
  const homeMarker = useRef<Marker | null>(null);
  const busMarker = useRef<Marker | null>(null);
  /** Where the bus is drawn right now (part-way through a glide). */
  const drawn = useRef<LatLng | null>(null);
  const glide = useRef(0);
  const framedFor = useRef<string | null>(null);

  // Own home pin.
  useEffect(() => {
    if (!map || !lib) return;
    homeMarker.current?.remove();
    homeMarker.current = null;
    if (!home) return;
    const element = document.createElement('div');
    element.className = 'map-home';
    element.innerHTML = HOME_SVG;
    element.setAttribute('role', 'img');
    element.setAttribute('aria-label', t('yourHome'));
    homeMarker.current = new lib.Marker({ element }).setLngLat([home.lng, home.lat]).addTo(map);
  }, [map, lib, home, t]);

  // The bus: glide from where it is drawn to the new position.
  useEffect(() => {
    if (!map || !lib) return;
    cancelAnimationFrame(glide.current);
    if (!bus) {
      busMarker.current?.remove();
      busMarker.current = null;
      drawn.current = null;
      return;
    }
    if (!busMarker.current) {
      const element = document.createElement('div');
      element.className = 'map-bus';
      element.innerHTML = BUS_SVG;
      element.setAttribute('role', 'img');
      busMarker.current = new lib.Marker({ element }).setLngLat([bus.lng, bus.lat]).addTo(map);
      drawn.current = bus;
      return;
    }
    const marker = busMarker.current;
    const from = drawn.current ?? bus;
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (reduceMotion || distanceKm(from, bus) > GLIDE_MAX_KM) {
      marker.setLngLat([bus.lng, bus.lat]);
      drawn.current = bus;
      return;
    }
    const start = performance.now();
    const step = (time: number) => {
      const k = Math.min(1, (time - start) / GLIDE_MS);
      const eased = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
      const point = { lat: from.lat + (bus.lat - from.lat) * eased, lng: from.lng + (bus.lng - from.lng) * eased };
      marker.setLngLat([point.lng, point.lat]);
      drawn.current = point;
      if (k < 1) glide.current = requestAnimationFrame(step);
    };
    glide.current = requestAnimationFrame(step);
  }, [map, lib, bus]);

  // Grey bus when the position is old.
  useEffect(() => {
    const element = busMarker.current?.getElement();
    if (!element) return;
    element.classList.toggle('map-bus-stale', stale);
    element.setAttribute('aria-label', stale ? t('busStale') : t('bus'));
  }, [map, bus, stale, t]);

  // Show the home and the bus together; follow the bus if it leaves the screen.
  useEffect(() => {
    if (!map || !lib) return;
    const points = [home, bus].filter((p): p is LatLng => Boolean(p));
    const key = `${home ? 'home' : ''}:${bus ? 'bus' : ''}`;
    if (framedFor.current !== key) {
      framedFor.current = key;
      frame(map, lib.LngLatBounds, points);
    } else if (bus && !map.getBounds().contains([bus.lng, bus.lat])) {
      frame(map, lib.LngLatBounds, points);
    }
  }, [map, lib, home, bus]);

  useEffect(
    () => () => {
      cancelAnimationFrame(glide.current);
      homeMarker.current?.remove();
      busMarker.current?.remove();
    },
    [],
  );

  return <MapFrame containerRef={containerRef} ready={Boolean(map)} failed={failed} label={t('parentMapLabel')} tall />;
}
