'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ListOrdered, Locate, X } from 'lucide-react';
import type { Marker } from 'maplibre-gl';
import { AnimateIcon, Expand } from '@/components/icons/animated';
import type { LatLng } from '@/lib/map/cities';
import { BUS_SVG } from './icons';
import { MapFrame } from './MapFrame';
import { useFullScreen } from './useFullScreen';
import { useMap } from './useMap';

export interface DriverMapStop extends LatLng {
  id: string;
  order: number;
  name: string;
  done: boolean;
}

/**
 * Driver's map: the bus (this phone) and the stops. Done stops are grey; the next one has a ring.
 * Two fingers zoom and turn the map all the way round (the compass turns it back to north).
 * "Find the bus" centres on the bus and follows it until the driver drags the map; "All stops" shows
 * the bus and every stop left; "Full screen" makes the map cover the phone.
 * Without those buttons the view moves only when the next stop changes, so the driver can look around.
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
  const tc = useTranslations('common');
  const containerRef = useRef<HTMLDivElement>(null);
  const first = stops.find((s) => !s.done) ?? stops[0];
  const { map, lib, failed } = useMap(containerRef, {
    center: bus ?? (first ? { lat: first.lat, lng: first.lng } : fallbackCenter),
    zoom: 14,
    rotate: true,
  });
  const [full, setFull] = useFullScreen(containerRef);
  const [follow, setFollow] = useState(false);
  const stopMarkers = useRef<Marker[]>([]);
  const busMarker = useRef<Marker | null>(null);
  const framedFor = useRef<string | null | undefined>(undefined);
  /** A finger is on the map: never move the camera under it. */
  const touching = useRef(false);
  const busLat = bus?.lat;
  const busLng = bus?.lng;
  const hasBus = busLat !== undefined;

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
    if (!map || !lib || busLat === undefined || busLng === undefined) return;
    if (!busMarker.current) {
      const element = document.createElement('div');
      element.className = 'map-bus';
      element.innerHTML = BUS_SVG;
      element.setAttribute('aria-label', t('busHere'));
      busMarker.current = new lib.Marker({ element }).setLngLat([busLng, busLat]).addTo(map);
    } else {
      busMarker.current.setLngLat([busLng, busLat]);
    }
  }, [map, lib, busLat, busLng, t]);

  // Dragging the map stops "follow"; pinch and turn keep it. Track fingers on the map.
  useEffect(() => {
    if (!map) return;
    const dragged = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) setFollow(false);
    };
    const box = map.getCanvasContainer();
    const fingers = (e: TouchEvent) => {
      touching.current = e.touches.length > 0;
    };
    map.on('dragstart', dragged);
    box.addEventListener('touchstart', fingers, { passive: true });
    box.addEventListener('touchend', fingers, { passive: true });
    box.addEventListener('touchcancel', fingers, { passive: true });
    return () => {
      map.off('dragstart', dragged);
      box.removeEventListener('touchstart', fingers);
      box.removeEventListener('touchend', fingers);
      box.removeEventListener('touchcancel', fingers);
    };
  }, [map]);

  // Follow: keep the bus in the middle on every new GPS point (the driver's zoom and turn are kept).
  useEffect(() => {
    if (!map || !follow || busLat === undefined || busLng === undefined || touching.current) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    map.easeTo({ center: [busLng, busLat], duration: reduce ? 0 : 500 });
  }, [map, follow, busLat, busLng]);

  // Frame the bus and the next stop when the next stop changes (or the first GPS fix arrives).
  useEffect(() => {
    if (!map || !lib || follow) return;
    const key = `${nextId}:${hasBus ? 'bus' : 'nobus'}`;
    if (framedFor.current === key) return;
    framedFor.current = key;
    const next = stops.find((s) => s.id === nextId);
    const here = busLat !== undefined && busLng !== undefined ? { lat: busLat, lng: busLng } : null;
    const points = [here, next].filter((p): p is LatLng => Boolean(p));
    if (points.length === 1 && points[0]) {
      map.easeTo({ center: [points[0].lng, points[0].lat], zoom: 15, duration: 500 });
    } else if (points.length === 2) {
      const bounds = new lib.LngLatBounds();
      for (const p of points) bounds.extend([p.lng, p.lat]);
      map.fitBounds(bounds, { padding: { top: 60, bottom: 100, left: 50, right: 50 }, maxZoom: 16, duration: 500 });
    }
    // Only when the next stop changes or GPS appears (not on every point).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, lib, stops, nextId, hasBus, follow]);

  function findBus() {
    if (!map || busLat === undefined || busLng === undefined) return;
    setFollow(true);
    map.easeTo({ center: [busLng, busLat], zoom: Math.max(map.getZoom(), 16), duration: 600 });
  }

  function showAll() {
    if (!map || !lib) return;
    setFollow(false);
    const bounds = new lib.LngLatBounds();
    for (const s of stops) if (!s.done) bounds.extend([s.lng, s.lat]);
    if (busLat !== undefined && busLng !== undefined) bounds.extend([busLng, busLat]);
    if (bounds.isEmpty()) return;
    map.fitBounds(bounds, { padding: { top: 70, bottom: 120, left: 50, right: 50 }, maxZoom: 16, bearing: 0, duration: 600 });
  }

  useEffect(
    () => () => {
      for (const marker of stopMarkers.current) marker.remove();
      busMarker.current?.remove();
    },
    [],
  );

  return (
    <MapFrame containerRef={containerRef} ready={Boolean(map)} failed={failed} label={t('driverMapLabel')} hero full={full}>
      {map ? (
        <div
          className={`absolute inset-x-3 z-[2] flex flex-wrap items-center gap-2 ${
            full ? 'bottom-[max(1rem,env(safe-area-inset-bottom))]' : 'bottom-12'
          }`}
        >
          <button type="button" className="map-chip" onClick={findBus} disabled={!hasBus} aria-pressed={follow}>
            <Locate aria-hidden className={`size-5 ${follow ? 'text-brand' : ''}`} />
            <span>{t('findBus')}</span>
          </button>
          <button type="button" className="map-chip" onClick={showAll}>
            <ListOrdered aria-hidden className="size-5" />
            <span>{t('allStops')}</span>
          </button>
          <AnimateIcon animateOnTap asChild>
            <button type="button" className="map-chip ms-auto" aria-pressed={full} onClick={() => setFull((open) => !open)}>
              {full ? <X aria-hidden className="size-5" /> : <Expand aria-hidden size={20} />}
              <span>{full ? tc('close') : t('fullScreen')}</span>
            </button>
          </AnimateIcon>
        </div>
      ) : null}
    </MapFrame>
  );
}
