'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import type { Marker } from 'maplibre-gl';
import type { LatLng } from '@/lib/map/cities';
import { BUS_SVG } from './icons';
import { MapFrame } from './MapFrame';
import { useMap } from './useMap';

export interface DriverMapStop extends LatLng {
  id: string;
  order: number;
  name: string;
  done: boolean;
}

/**
 * Driver's map: the bus (this phone) and the stops. Done stops are grey; the next one has a ring.
 * The view moves only when the next stop changes, so the driver can look around freely.
 */
export function DriverMap({
  bus,
  stops,
  nextId,
  fallbackCenter,
}: {
  bus: LatLng | null;
  stops: DriverMapStop[];
  nextId: string | null;
  fallbackCenter: LatLng;
}) {
  const t = useTranslations('map');
  const containerRef = useRef<HTMLDivElement>(null);
  const first = stops.find((s) => !s.done) ?? stops[0];
  const { map, lib, failed } = useMap(containerRef, {
    center: bus ?? (first ? { lat: first.lat, lng: first.lng } : fallbackCenter),
    zoom: 14,
  });
  const stopMarkers = useRef<Marker[]>([]);
  const busMarker = useRef<Marker | null>(null);
  const framedFor = useRef<string | null | undefined>(undefined);

  // Stops.
  useEffect(() => {
    if (!map || !lib) return;
    for (const marker of stopMarkers.current) marker.remove();
    stopMarkers.current = stops.map((stop) => {
      const element = document.createElement('div');
      element.className = `map-stop ${stop.done ? 'map-stop-done' : ''} ${stop.id === nextId ? 'map-stop-next' : ''}`;
      element.textContent = String(stop.order);
      element.setAttribute('aria-label', `${stop.order}. ${stop.name}`);
      return new lib.Marker({ element }).setLngLat([stop.lng, stop.lat]).addTo(map);
    });
  }, [map, lib, stops, nextId]);

  // The bus.
  useEffect(() => {
    if (!map || !lib || !bus) return;
    if (!busMarker.current) {
      const element = document.createElement('div');
      element.className = 'map-bus';
      element.innerHTML = BUS_SVG;
      element.setAttribute('aria-label', t('busHere'));
      busMarker.current = new lib.Marker({ element }).setLngLat([bus.lng, bus.lat]).addTo(map);
    } else {
      busMarker.current.setLngLat([bus.lng, bus.lat]);
    }
  }, [map, lib, bus, t]);

  // Frame the bus and the next stop when the next stop changes (or the first GPS fix arrives).
  useEffect(() => {
    if (!map || !lib) return;
    const key = `${nextId}:${bus ? 'bus' : 'nobus'}`;
    if (framedFor.current === key) return;
    framedFor.current = key;
    const next = stops.find((s) => s.id === nextId);
    const points = [bus, next].filter((p): p is LatLng => Boolean(p));
    if (points.length === 1 && points[0]) {
      map.easeTo({ center: [points[0].lng, points[0].lat], zoom: 15, duration: 500 });
    } else if (points.length === 2) {
      const bounds = new lib.LngLatBounds();
      for (const p of points) bounds.extend([p.lng, p.lat]);
      map.fitBounds(bounds, { padding: { top: 60, bottom: 100, left: 50, right: 50 }, maxZoom: 16, duration: 500 });
    }
  }, [map, lib, bus, stops, nextId]);

  useEffect(
    () => () => {
      for (const marker of stopMarkers.current) marker.remove();
      busMarker.current?.remove();
    },
    [],
  );

  return <MapFrame containerRef={containerRef} ready={Boolean(map)} failed={failed} label={t('driverMapLabel')} hero />;
}
