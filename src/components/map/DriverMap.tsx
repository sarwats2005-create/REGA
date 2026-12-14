'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { ListOrdered, Route, X } from 'lucide-react';
import type { GeoJSONSource, Marker } from 'maplibre-gl';
import { AnimateIcon, Expand } from '@/components/icons/animated';
import { distanceKm } from '@/lib/driver/geo';
import type { LatLng } from '@/lib/map/cities';
import { BUS_SVG } from './icons';
import { MapControls } from './MapControls';
import { MapFrame } from './MapFrame';
import { useFullScreen } from './useFullScreen';
import { useMap } from './useMap';
import { useSchoolMarker } from './useSchoolMarker';

export interface DriverMapStop extends LatLng {
  id: string;
  order: number;
  name: string;
  done: boolean;
}

export interface DriverMapBus extends LatLng {
  /** Degrees from north, null while standing. */
  heading: number | null;
}

const ROAD = 'rega-driver-road';
/** Ask for a new road line at most once a minute, and only after the bus moved this far. */
const ROAD_GAP_MS = 60_000;
const ROAD_MOVE_KM = 0.3;

/** A colour from the design tokens (MapLibre needs a real colour, not var(--x)). */
const token = (name: string, fallback: string) =>
  (typeof window !== 'undefined' && getComputedStyle(document.documentElement).getPropertyValue(name).trim()) || fallback;

/**
 * Driver's map: the bus (this phone) and the stops. Done stops are grey; the next one has a ring.
 * Works like a phone map app: drag, pinch, two-finger turn and tilt, compass back to north, zoom buttons,
 * street map / satellite, and "Find the bus" (centres on the bus and follows it until the driver drags).
 * A small arrow on the bus shows where it drives. A blue road line leads to the next stop, with the
 * minutes and distance by road. A tap on a stop shows its number and name.
 */
export function DriverMap({
  tripId,
  bus,
  stops,
  nextId,
  fallbackCenter,
  school,
}: {
  tripId: string;
  bus: DriverMapBus | null;
  stops: DriverMapStop[];
  nextId: string | null;
  fallbackCenter: LatLng;
  /** The school's pin, or null while the admin has not set it. */
  school?: LatLng | null;
}) {
  const t = useTranslations('map');
  const td = useTranslations('driver');
  const tc = useTranslations('common');
  const containerRef = useRef<HTMLDivElement>(null);
  const first = stops.find((s) => !s.done) ?? stops[0];
  const { map, lib, failed, look, setLook, styleKey } = useMap(containerRef, {
    center: bus ?? (first ? { lat: first.lat, lng: first.lng } : fallbackCenter),
    zoom: 14,
  });
  useSchoolMarker(map, lib, school);
  const [full, setFull] = useFullScreen(containerRef);
  const [follow, setFollow] = useState(false);
  const [road, setRoad] = useState<{ stop: string; line: [number, number][]; distance: number; duration: number } | null>(null);
  const stopMarkers = useRef<Marker[]>([]);
  const busMarker = useRef<Marker | null>(null);
  const framedFor = useRef<string | null | undefined>(undefined);
  const roadAsked = useRef<{ stop: string; at: number; from: LatLng } | null>(null);
  /** A finger is on the map: never move the camera under it. */
  const touching = useRef(false);
  const busLat = bus?.lat;
  const busLng = bus?.lng;
  const heading = bus?.heading ?? null;
  const hasBus = busLat !== undefined;
  const next = stops.find((s) => s.id === nextId) ?? null;

  // Stops (a tap shows the number and name in a small card).
  useEffect(() => {
    if (!map || !lib) return;
    for (const marker of stopMarkers.current) marker.remove();
    stopMarkers.current = stops.map((stop) => {
      const element = document.createElement('div');
      element.className = `map-stop ${stop.done ? 'map-stop-done' : ''} ${stop.id === nextId ? 'map-stop-next' : ''}`;
      element.textContent = String(stop.order);
      element.setAttribute('aria-label', `${stop.order}. ${stop.name}`);
      const popup = new lib.Popup({ offset: 22, closeButton: false }).setText(`${stop.order}. ${stop.name}`);
      return new lib.Marker({ element }).setLngLat([stop.lng, stop.lat]).setPopup(popup).addTo(map);
    });
  }, [map, lib, stops, nextId]);

  // The bus, with a small arrow that points where it drives.
  useEffect(() => {
    if (!map || !lib || busLat === undefined || busLng === undefined) return;
    if (!busMarker.current) {
      const element = document.createElement('div');
      element.className = 'map-bus';
      element.innerHTML = `<span class="map-bus-arrow" hidden></span>${BUS_SVG}`;
      element.setAttribute('aria-label', t('busHere'));
      busMarker.current = new lib.Marker({ element }).setLngLat([busLng, busLat]).addTo(map);
    } else {
      busMarker.current.setLngLat([busLng, busLat]);
    }
  }, [map, lib, busLat, busLng, t]);

  // The arrow turns with the heading and with the map (so it points along the real road).
  useEffect(() => {
    if (!map) return;
    const turn = () => {
      const arrow = busMarker.current?.getElement().querySelector<HTMLElement>('.map-bus-arrow');
      if (!arrow) return;
      arrow.hidden = heading === null;
      if (heading !== null) arrow.style.setProperty('--heading', `${heading - map.getBearing()}deg`);
    };
    turn();
    map.on('rotate', turn);
    return () => {
      map.off('rotate', turn);
    };
  }, [map, heading, busLat]);

  // Road line layers (again after a change of look).
  useEffect(() => {
    if (!map || map.getSource(ROAD)) return;
    map.addSource(ROAD, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({
      id: `${ROAD}-casing`,
      type: 'line',
      source: ROAD,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': token('--blue', '#0250b0'), 'line-width': 11, 'line-opacity': 0.22 },
    });
    map.addLayer({
      id: `${ROAD}-line`,
      type: 'line',
      source: ROAD,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': token('--blue', '#0250b0'), 'line-width': 5 },
    });
  }, [map, styleKey]);

  // The line belongs to one stop: once the next stop changes, it is gone until the new one arrives.
  const nextKey = next ? `${next.id}:${next.lat}:${next.lng}` : null;
  const roadNow = road && road.stop === nextKey && road.line.length > 1 ? road : null;

  useEffect(() => {
    (map?.getSource(ROAD) as GeoJSONSource | undefined)?.setData(
      roadNow
        ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: roadNow.line } }
        : { type: 'FeatureCollection', features: [] },
    );
  }, [map, roadNow, styleKey]);

  // Ask the server for the road to the next stop: when the next stop changes, then at most once a
  // minute after the bus moved 300 m. The server checks this is the trip's own driver.
  useEffect(() => {
    if (!next || !nextKey || busLat === undefined || busLng === undefined) return;
    const from = { lat: busLat, lng: busLng };
    const last = roadAsked.current;
    const newStop = !last || last.stop !== nextKey;
    if (!newStop && (Date.now() - last.at < ROAD_GAP_MS || distanceKm(last.from, from) < ROAD_MOVE_KM)) return;
    roadAsked.current = { stop: nextKey, at: Date.now(), from };
    const controller = new AbortController();
    fetch(`/api/trips/${tripId}/directions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ from, stopId: next.id, to: { lat: next.lat, lng: next.lng }, steps: false }),
      signal: controller.signal,
    })
      .then((response) => (response.ok ? response.json() : null))
      .then((data: { line: [number, number][]; distance: number; duration: number } | null) => {
        if (data && Array.isArray(data.line)) setRoad({ stop: nextKey, line: data.line, distance: data.distance, duration: data.duration });
      })
      .catch(() => {
        // No road line this time (offline, no key): the stops stay; the next minute tries again.
      });
    return () => controller.abort();
    // Runs on each GPS point; the guards above keep it to one request a minute.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tripId, nextKey, busLat, busLng]);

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
    const here = busLat !== undefined && busLng !== undefined ? { lat: busLat, lng: busLng } : null;
    const points = [here, next].filter((p): p is LatLng => Boolean(p));
    if (points.length === 1 && points[0]) {
      map.easeTo({ center: [points[0].lng, points[0].lat], zoom: 15, duration: 500 });
    } else if (points.length === 2) {
      const bounds = new lib.LngLatBounds();
      for (const p of points) bounds.extend([p.lng, p.lat]);
      map.fitBounds(bounds, { padding: { top: 70, bottom: 110, left: 60, right: 70 }, maxZoom: 16, duration: 500 });
    }
    // Only when the next stop changes or GPS appears (not on every point).
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, lib, stops, nextId, hasBus, follow]);

  function findBus() {
    if (!map || busLat === undefined || busLng === undefined) return;
    setFollow(true);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    map.easeTo({ center: [busLng, busLat], zoom: Math.max(map.getZoom(), 16), duration: reduce ? 0 : 600 });
  }

  function showAll() {
    if (!map || !lib) return;
    setFollow(false);
    const bounds = new lib.LngLatBounds();
    for (const s of stops) if (!s.done) bounds.extend([s.lng, s.lat]);
    if (busLat !== undefined && busLng !== undefined) bounds.extend([busLng, busLat]);
    if (bounds.isEmpty()) return;
    map.fitBounds(bounds, { padding: { top: 70, bottom: 120, left: 60, right: 70 }, maxZoom: 16, bearing: 0, pitch: 0, duration: 600 });
  }

  useEffect(
    () => () => {
      for (const marker of stopMarkers.current) marker.remove();
      busMarker.current?.remove();
    },
    [],
  );

  /** "420 m" close by, "1.2 km" further away. */
  const distanceLabel = (m: number) =>
    m < 1000
      ? td('nav.metres', { m: Math.max(10, Math.round(m / 10) * 10) })
      : td('nav.km', { km: m < 10_000 ? (m / 1000).toFixed(1) : String(Math.round(m / 1000)) });

  return (
    <MapFrame containerRef={containerRef} ready={Boolean(map)} failed={failed} label={t('driverMapLabel')} hero full={full}>
      {map ? (
        <>
          <MapControls
            map={map}
            look={look}
            setLook={setLook}
            locate={{ state: follow ? 'follow' : hasBus ? 'shown' : 'off', onPress: findBus, label: t('findBus') }}
          />
          {roadNow ? (
            <p className={`map-chip absolute start-3 z-[2] ${full ? 'top-[calc(env(safe-area-inset-top,0px)+4.5rem)]' : 'top-3'}`}>
              <Route aria-hidden className="size-5 text-brand" />
              <span className="num">
                {t('byRoad', { min: Math.max(1, Math.round(roadNow.duration / 60)), distance: distanceLabel(roadNow.distance) })}
              </span>
            </p>
          ) : null}
          <div
            className={`absolute inset-x-3 z-[2] flex flex-wrap items-center gap-2 ${
              full ? 'bottom-[max(1rem,env(safe-area-inset-bottom))]' : 'bottom-12'
            }`}
          >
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
        </>
      ) : null}
    </MapFrame>
  );
}
