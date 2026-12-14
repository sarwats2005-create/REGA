'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import type { GeoJSONSource, Marker } from 'maplibre-gl';
import { angleBetween, between } from '@/lib/driver/gps';
import { followCamera, type CameraMode } from '@/lib/driver/view';
import type { LatLng } from '@/lib/map/cities';
import { MapControls } from './MapControls';
import { useMap } from './useMap';
import { useSchoolMarker } from './useSchoolMarker';

const NAV_ARROW =
  '<svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l7 18-7-4-7 4z"/></svg>';

export interface NavMapFix extends LatLng {
  heading: number | null;
  speed: number | null;
}

/** A colour from the design tokens (MapLibre needs a real colour, not var(--x)). */
const token = (name: string, fallback: string) =>
  (typeof window !== 'undefined' && getComputedStyle(document.documentElement).getPropertyValue(name).trim()) || fallback;

/** The bus marker glides to each new GPS point over this long (display only; never sent anywhere). */
const GLIDE_MS = 900;

/**
 * The navigation map. Two ways to follow the bus (master prompt §5): heading-up (tilted, the road ahead
 * points up) or north-up (flat, north at the top); the compass button turns it north-up. All the usual
 * map buttons (zoom, compass, street / satellite, "find the bus") and gestures. Dragging the map stops
 * following until "find the bus". `overview` shows the whole route. `dark` = night colours.
 * The bus marker glides between GPS points; that smoothing is only drawn, the real points are untouched.
 */
export function NavMap({
  bus,
  line,
  stop,
  follow,
  overview,
  mode,
  dark,
  blocked,
  onUserMove,
  onFollow,
  onModeChange,
  school,
}: {
  bus: NavMapFix | null;
  line: [number, number][] | null;
  stop: (LatLng & { order: number }) | null;
  follow: boolean;
  overview: boolean;
  mode: CameraMode;
  dark: boolean;
  /** Blocked roads reported on this route (shown as small no-entry signs). */
  blocked: LatLng[];
  onUserMove: () => void;
  /** "Find the bus": follow it again. */
  onFollow: () => void;
  onModeChange: (mode: CameraMode) => void;
  school?: LatLng | null;
}) {
  const t = useTranslations('map');
  const containerRef = useRef<HTMLDivElement>(null);
  const { map, lib, failed, styleKey, look, setLook } = useMap(
    containerRef,
    { center: bus ?? stop ?? { lat: 36.19, lng: 44.01 }, zoom: 16 },
    { dark },
  );
  useSchoolMarker(map, lib, school);
  const busMarker = useRef<Marker | null>(null);
  const stopMarker = useRef<Marker | null>(null);
  const blockedMarkers = useRef<Marker[]>([]);
  /** Where the marker is drawn now (it glides from here to the newest point). */
  const drawn = useRef<{ at: LatLng; heading: number } | null>(null);
  const glide = useRef<number | null>(null);
  /** The zoom the driver chose with two fingers; following keeps it (null = by speed). */
  const chosenZoom = useRef<number | null>(null);
  /** A finger is on the map: do not move the camera under it. */
  const touching = useRef(false);
  const cb = useRef({ onUserMove, onModeChange, mode });
  useEffect(() => {
    cb.current = { onUserMove, onModeChange, mode };
  }, [onUserMove, onModeChange, mode]);

  // Route line layers (again after a change of look).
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
      if (e.originalEvent) cb.current.onUserMove();
    };
    const userZoomed = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) chosenZoom.current = map.getZoom();
    };
    // The compass button turns the map north and flat: from then on follow north-up.
    const turned = () => {
      if (cb.current.mode === 'heading' && Math.abs(map.getBearing()) < 0.5 && map.getPitch() < 1) cb.current.onModeChange('north');
    };
    const box = map.getCanvasContainer();
    const fingers = (e: TouchEvent) => {
      touching.current = e.touches.length > 0;
    };
    map.on('dragstart', userMoved);
    map.on('rotatestart', userMoved);
    map.on('zoom', userZoomed);
    map.on('rotateend', turned);
    box.addEventListener('touchstart', fingers, { passive: true });
    box.addEventListener('touchend', fingers, { passive: true });
    box.addEventListener('touchcancel', fingers, { passive: true });
    return () => {
      map.off('dragstart', userMoved);
      map.off('rotatestart', userMoved);
      map.off('zoom', userZoomed);
      map.off('rotateend', turned);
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

  // The bus: an arrow that points the way the bus drives, gliding to each new GPS point.
  const busLat = bus?.lat;
  const busLng = bus?.lng;
  const busHeading = bus?.heading ?? null;
  useEffect(() => {
    if (!map || !lib || busLat === undefined || busLng === undefined) return;
    const target = { lat: busLat, lng: busLng };
    if (!busMarker.current) {
      const element = document.createElement('div');
      element.className = 'map-bus';
      element.innerHTML = NAV_ARROW;
      element.setAttribute('aria-label', t('busHere'));
      busMarker.current = new lib.Marker({ element, pitchAlignment: 'map', rotationAlignment: 'map' }).setLngLat([busLng, busLat]).addTo(map);
    }
    const marker = busMarker.current;
    const from = drawn.current ?? { at: target, heading: busHeading ?? 0 };
    const toHeading = busHeading ?? from.heading;
    if (glide.current !== null) cancelAnimationFrame(glide.current);
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    const start = performance.now();
    const step = (now: number) => {
      const k = reduce ? 1 : Math.min(1, (now - start) / GLIDE_MS);
      const at = between(from.at, target, k);
      const heading = angleBetween(from.heading, toHeading, k);
      drawn.current = { at, heading };
      marker.setLngLat([at.lng, at.lat]).setRotation(heading);
      glide.current = k < 1 ? requestAnimationFrame(step) : null;
    };
    glide.current = requestAnimationFrame(step);
  }, [map, lib, busLat, busLng, busHeading, t]);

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

  // Blocked roads reported on this route (redrawn only when the list of places changes).
  const blockedKey = blocked.map((b) => `${b.lat.toFixed(5)},${b.lng.toFixed(5)}`).join('|');
  useEffect(() => {
    if (!map || !lib) return;
    for (const m of blockedMarkers.current) m.remove();
    blockedMarkers.current = blockedKey
      ? blockedKey.split('|').map((key) => {
          const [lat, lng] = key.split(',').map(Number);
          const element = document.createElement('div');
          element.className = 'map-blocked';
          element.setAttribute('role', 'img');
          element.setAttribute('aria-label', t('blockedRoad'));
          return new lib.Marker({ element }).setLngLat([lng ?? 0, lat ?? 0]).addTo(map);
        })
      : [];
  }, [map, lib, blockedKey, t]);

  // Camera: follow (heading-up or north-up) or overview (whole route, flat). Runs on each new GPS point.
  const speed = bus?.speed ?? null;
  useEffect(() => {
    if (!map || !lib) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (overview && line && line.length > 1) {
      const bounds = new lib.LngLatBounds();
      for (const c of line) bounds.extend(c);
      map.fitBounds(bounds, { padding: { top: 190, bottom: 300, left: 60, right: 60 }, pitch: 0, bearing: 0, duration: reduce ? 0 : 800 });
      return;
    }
    if (follow && busLat !== undefined && busLng !== undefined && !touching.current) {
      const camera = followCamera(mode, busHeading, speed);
      map.easeTo({
        center: [busLng, busLat],
        bearing: camera.bearing,
        pitch: camera.pitch,
        zoom: chosenZoom.current ?? camera.zoom,
        padding: { top: mode === 'heading' ? 160 : 120, bottom: 300, left: 0, right: 0 },
        duration: reduce ? 0 : GLIDE_MS,
      });
    }
  }, [map, lib, busLat, busLng, busHeading, speed, follow, overview, line, mode]);

  useEffect(
    () => () => {
      if (glide.current !== null) cancelAnimationFrame(glide.current);
      busMarker.current?.remove();
      stopMarker.current?.remove();
      for (const m of blockedMarkers.current) m.remove();
    },
    [],
  );

  return (
    <div className="nav-map absolute inset-0 bg-[var(--map-bg)]" role="region" aria-label={t('driverMapLabel')}>
      <div ref={containerRef} className="h-full w-full" />
      {!map && !failed ? <div aria-hidden className="skeleton absolute inset-0 rounded-none" /> : null}
      <MapControls
        map={map}
        look={look}
        setLook={setLook}
        locate={{
          state: follow && !overview ? 'follow' : bus ? 'shown' : 'off',
          onPress: () => {
            chosenZoom.current = null;
            onFollow();
          },
          label: t('findBus'),
        }}
      />
    </div>
  );
}
