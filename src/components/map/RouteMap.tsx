'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import type { Feature, LineString } from 'geojson';
import type { GeoJSONSource, Marker } from 'maplibre-gl';
import { Route, X } from 'lucide-react';
import { AnimateIcon, Expand } from '@/components/icons/animated';
import { routeRoadLine } from '@/lib/actions/routes';
import type { LatLng } from '@/lib/map/cities';
import { MapControls } from './MapControls';
import { MapFrame } from './MapFrame';
import { useFullScreen } from './useFullScreen';
import { useMap } from './useMap';
import { useMyLocation } from './useMyLocation';
import { useSchoolMarker } from './useSchoolMarker';

export interface MapStop extends LatLng {
  /** The student id (the road line is asked for by student ids only). */
  id: string;
  order: number;
  name: string;
}

const LINE = 'rega-route-line';
const ROAD = 'rega-route-road';

const EMPTY = { type: 'FeatureCollection' as const, features: [] };

/**
 * The route's stops as numbered pins (a tap shows the name), joined in order. First a dashed straight
 * line; once the server has the road route it shows the real roads in blue with the total minutes and km.
 * Map buttons like a phone map app (compass, zoom, satellite, my location) and a Full screen button.
 */
export function RouteMap({
  stops,
  fallbackCenter,
  className = '',
  school,
}: {
  stops: MapStop[];
  fallbackCenter: LatLng;
  className?: string;
  school?: LatLng | null;
}) {
  const t = useTranslations('map');
  const td = useTranslations('driver');
  const tc = useTranslations('common');
  const containerRef = useRef<HTMLDivElement>(null);
  const [full, setFull] = useFullScreen(containerRef);
  const first = stops[0];
  const { map, lib, failed, look, setLook, styleKey } = useMap(containerRef, {
    center: first ? { lat: first.lat, lng: first.lng } : fallbackCenter,
    zoom: 13,
  });
  useSchoolMarker(map, lib, school);
  const me = useMyLocation(map, lib, styleKey);
  const markersRef = useRef<Marker[]>([]);
  const [road, setRoad] = useState<{ key: string; line: [number, number][]; distance: number; duration: number } | null>(null);
  const stopsKey = stops.map((s) => `${s.id}:${s.lat}:${s.lng}`).join('|');

  // Line layers (again after a change of look): road under, dashed straight line as the fallback.
  useEffect(() => {
    if (!map || map.getSource(LINE)) return;
    map.addSource(ROAD, { type: 'geojson', data: EMPTY });
    map.addLayer({
      id: ROAD,
      type: 'line',
      source: ROAD,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#0250b0', 'line-width': 5, 'line-opacity': 0.85 },
    });
    map.addSource(LINE, { type: 'geojson', data: EMPTY });
    map.addLayer({
      id: LINE,
      type: 'line',
      source: LINE,
      layout: { 'line-cap': 'round', 'line-join': 'round' },
      paint: { 'line-color': '#0250b0', 'line-width': 4, 'line-opacity': 0.75, 'line-dasharray': [2, 1.5] },
    });
  }, [map, styleKey]);

  // The road route through the stops, in order (asked again only when the stops or their order change).
  useEffect(() => {
    if (stops.length < 2) return;
    let cancelled = false;
    const key = stopsKey;
    const timer = window.setTimeout(() => {
      routeRoadLine(stops.map((s) => s.id))
        .then((result) => {
          if (cancelled) return;
          setRoad(result.ok && result.data ? { key, ...result.data } : null);
        })
        .catch(() => {
          if (!cancelled) setRoad(null);
        });
    }, 600); // wait for the admin to stop dragging stops around
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
    // stopsKey covers the stops' ids, order and pins.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stopsKey]);

  const roadNow = road && road.key === stopsKey && road.line.length > 1 ? road : null;

  useEffect(() => {
    if (!map) return;
    const straight: Feature<LineString> = {
      type: 'Feature',
      properties: {},
      geometry: { type: 'LineString', coordinates: stops.map((s) => [s.lng, s.lat]) },
    };
    map.getSource<GeoJSONSource>(LINE)?.setData(roadNow || stops.length < 2 ? EMPTY : straight);
    map
      .getSource<GeoJSONSource>(ROAD)
      ?.setData(roadNow ? { type: 'Feature', properties: {}, geometry: { type: 'LineString', coordinates: roadNow.line } } : EMPTY);
  }, [map, stops, roadNow, styleKey]);

  // Numbered pins with a name card on tap, and a view of all of them.
  useEffect(() => {
    if (!map || !lib) return;
    for (const marker of markersRef.current) marker.remove();
    markersRef.current = stops.map((stop) => {
      const element = document.createElement('div');
      element.className = 'map-stop';
      element.textContent = String(stop.order);
      element.setAttribute('aria-label', `${stop.order}. ${stop.name}`);
      const popup = new lib.Popup({ offset: 22, closeButton: false }).setText(`${stop.order}. ${stop.name}`);
      return new lib.Marker({ element }).setLngLat([stop.lng, stop.lat]).setPopup(popup).addTo(map);
    });

    if (stops.length === 1 && first) {
      map.easeTo({ center: [first.lng, first.lat], zoom: 15, duration: 400 });
    } else if (stops.length > 1) {
      const bounds = new lib.LngLatBounds();
      for (const stop of stops) bounds.extend([stop.lng, stop.lat]);
      map.fitBounds(bounds, { padding: { top: 70, bottom: 56, left: 56, right: 76 }, maxZoom: 16, duration: 400 });
    }
  }, [map, lib, stops, first]);

  useEffect(
    () => () => {
      for (const marker of markersRef.current) marker.remove();
    },
    [],
  );

  const distanceLabel = (m: number) =>
    m < 1000
      ? td('nav.metres', { m: Math.max(10, Math.round(m / 10) * 10) })
      : td('nav.km', { km: m < 10_000 ? (m / 1000).toFixed(1) : String(Math.round(m / 1000)) });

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
      {map ? (
        <MapControls map={map} look={look} setLook={setLook} locate={{ state: me.state, onPress: me.locate, label: t('myLocation') }} />
      ) : null}
      {roadNow ? (
        <p className="map-chip pointer-events-none absolute start-3 top-[calc(env(safe-area-inset-top,0px)+0.75rem)] z-[2]">
          <Route aria-hidden className="size-5 text-brand" />
          <span className="num">
            {t('byRoad', { min: Math.max(1, Math.round(roadNow.duration / 60)), distance: distanceLabel(roadNow.distance) })}
          </span>
        </p>
      ) : null}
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
