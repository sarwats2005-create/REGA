'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef } from 'react';
import { useTranslations } from 'next-intl';
import type { GeoJSONSource, Map as MapLibreMap, Marker } from 'maplibre-gl';
import { distanceKm } from '@/lib/driver/geo';
import type { LatLng } from '@/lib/map/cities';
import { BUS_SVG, HOME_SVG } from './icons';
import { MapControls } from './MapControls';
import { MapFrame } from './MapFrame';
import { useMap } from './useMap';
import { useMyLocation } from './useMyLocation';
import { useSchoolMarker } from './useSchoolMarker';

const ROAD = 'rega-parent-road';

/** How long the bus takes to glide to a new position. Positions arrive about every 5 s. */
const GLIDE_MS = 2500;
/** A jump longer than this (GPS glitch, phone was offline) is drawn at once, not glided. */
const GLIDE_MAX_KM = 2;

/** The 3D look (same as the driver's navigation map): tilted, with raised buildings. */
const TILT = 50;

type LngLatBoundsClass = typeof import('maplibre-gl')['LngLatBounds'];

const moveMs = (ms: number) => (window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : ms);

function frame(map: MapLibreMap, Bounds: LngLatBoundsClass, points: LatLng[]): void {
  if (points.length === 1 && points[0]) {
    map.easeTo({ center: [points[0].lng, points[0].lat], zoom: 16, pitch: TILT, duration: moveMs(500) });
  } else if (points.length > 1) {
    const bounds = new Bounds();
    for (const p of points) bounds.extend([p.lng, p.lat]);
    map.fitBounds(bounds, { padding: { top: 90, bottom: 120, left: 60, right: 60 }, maxZoom: 16.5, pitch: TILT, duration: moveMs(500) });
  }
}

/** Raised 3D buildings, if the map style has building shapes but no 3D layer of its own. */
function addBuildings3d(map: MapLibreMap): void {
  const layers = map.getStyle().layers;
  if (map.getLayer('rega-buildings-3d') || layers.some((layer) => layer.type === 'fill-extrusion')) return;
  const flat = layers.find((layer) => 'source-layer' in layer && layer['source-layer'] === 'building');
  if (!flat || !('source' in flat) || typeof flat.source !== 'string') return;
  const silver = getComputedStyle(document.documentElement).getPropertyValue('--silver').trim() || '#c6d0dd';
  map.addLayer({
    id: 'rega-buildings-3d',
    type: 'fill-extrusion',
    source: flat.source,
    'source-layer': 'building',
    minzoom: 14,
    paint: {
      'fill-extrusion-color': silver,
      'fill-extrusion-height': ['coalesce', ['get', 'render_height'], 6],
      'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], 0],
      'fill-extrusion-opacity': 0.75,
    },
  });
}

/**
 * The parent's map (tilted 3D): their own home and the bus, nothing else. The bus glides between
 * positions and turns grey when it has not moved on the map for a while (`stale`).
 */
export function ParentMap({
  home,
  bus,
  stale,
  fallbackCenter,
  radar = false,
  hero = false,
  full = false,
  follow = false,
  road = null,
  onUserMove,
  onFollowBus,
  school,
}: {
  home: LatLng | null;
  bus: LatLng | null;
  stale: boolean;
  fallbackCenter: LatLng;
  /** Pulse rings round the home while the bus is coming to it. */
  radar?: boolean;
  /** Tall map-first layout. */
  hero?: boolean;
  /** Full screen (Uber style). */
  full?: boolean;
  /** Keep the bus in the middle as it moves. */
  follow?: boolean;
  /** Road line from the bus to the home ([lng, lat] points), from /api/parent/route. */
  road?: [number, number][] | null;
  /** The parent dragged the map (stop following). */
  onUserMove?: () => void;
  /** The "show the bus" map button was pressed (start following). */
  onFollowBus?: () => void;
  school?: LatLng | null;
}) {
  const t = useTranslations('map');
  const containerRef = useRef<HTMLDivElement>(null);
  const { map, lib, failed, look, setLook, styleKey } = useMap(containerRef, { center: bus ?? home ?? fallbackCenter, zoom: bus || home ? 15 : 12 });
  useSchoolMarker(map, lib, school);
  const homeMarker = useRef<Marker | null>(null);
  const busMarker = useRef<Marker | null>(null);
  /** Where the bus is drawn right now (part-way through a glide). */
  const drawn = useRef<LatLng | null>(null);
  const glide = useRef(0);
  const framedFor = useRef<string | null>(null);
  // The parent's own phone (blue dot), shown only on this phone: never sent anywhere.
  const me = useMyLocation(map, lib, styleKey);

  // 3D buildings (again after a change of look; satellite has no building shapes).
  useEffect(() => {
    if (map) addBuildings3d(map);
  }, [map, styleKey]);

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

  // Road line from the bus to the home (layers again after a change of look).
  useEffect(() => {
    if (!map || map.getSource(ROAD)) return;
    const blue = getComputedStyle(document.documentElement).getPropertyValue('--blue').trim() || '#0250b0';
    map.addSource(ROAD, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: `${ROAD}-casing`, type: 'line', source: ROAD, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': blue, 'line-width': 14, 'line-opacity': 0.22 } });
    map.addLayer({ id: `${ROAD}-line`, type: 'line', source: ROAD, layout: { 'line-cap': 'round', 'line-join': 'round' }, paint: { 'line-color': blue, 'line-width': 5 } });
  }, [map, styleKey]);

  useEffect(() => {
    (map?.getSource(ROAD) as GeoJSONSource | undefined)?.setData(
      road && road.length > 1
        ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: road } }
        : { type: 'FeatureCollection', features: [] },
    );
  }, [map, road, styleKey]);

  // Going full screen (or back): the map must measure its new size.
  useEffect(() => {
    if (!map) return;
    const id = requestAnimationFrame(() => map.resize());
    return () => cancelAnimationFrame(id);
  }, [map, full]);

  // A drag by the parent stops "follow the bus".
  const moveCb = useRef(onUserMove);
  useEffect(() => {
    moveCb.current = onUserMove;
  }, [onUserMove]);
  useEffect(() => {
    if (!map) return;
    const moved = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent) moveCb.current?.();
    };
    map.on('dragstart', moved);
    return () => {
      map.off('dragstart', moved);
    };
  }, [map]);

  // Follow the bus.
  useEffect(() => {
    if (!map || !follow || !bus) return;
    map.easeTo({ center: [bus.lng, bus.lat], zoom: Math.max(map.getZoom(), 16), pitch: TILT, duration: moveMs(800) });
  }, [map, follow, bus]);

  // Radar rings round the home while the bus is on its way to it.
  useEffect(() => {
    homeMarker.current?.getElement().classList.toggle('map-home-radar', radar);
  }, [map, home, radar]);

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

  function showBus() {
    if (!map || !bus) return;
    onFollowBus?.();
    map.easeTo({ center: [bus.lng, bus.lat], zoom: Math.max(map.getZoom(), 16), pitch: TILT, duration: moveMs(700) });
  }

  return (
    <MapFrame containerRef={containerRef} ready={Boolean(map)} failed={failed} label={t('parentMapLabel')} tall hero={hero} full={full}>
      {map ? (
        <MapControls
          map={map}
          look={look}
          setLook={setLook}
          bus={bus ? { onPress: showBus, label: t('bus'), following: follow } : null}
          locate={{ state: me.state, onPress: me.locate, label: t('myLocation') }}
        />
      ) : null}
    </MapFrame>
  );
}
