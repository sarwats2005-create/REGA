'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { GeoJSONSource, Map as MapLibreMap, Marker } from 'maplibre-gl';
import { circleRing } from '@/lib/map/geometry';

type MapLib = typeof import('maplibre-gl');

/** off = not asked yet · busy = finding the phone · follow = map keeps the dot in the middle · shown = dot only. */
export type MyLocationState = 'off' | 'busy' | 'follow' | 'shown' | 'denied' | 'failed';

const ACC = 'rega-me-accuracy';

/**
 * "My location" like phone map apps: the first tap finds the phone and centres the map on a blue dot
 * (with a light circle for how sure the GPS is) and keeps following it; dragging the map stops following,
 * the next tap centres again. The position stays on this phone: it is never sent anywhere.
 */
export function useMyLocation(map: MapLibreMap | null, lib: MapLib | null, styleKey: number) {
  const [state, setState] = useState<MyLocationState>('off');
  const [here, setHere] = useState<{ lat: number; lng: number; accuracy: number; heading: number | null } | null>(null);
  const watch = useRef<number | null>(null);
  const dot = useRef<Marker | null>(null);
  const followRef = useRef(false);
  const firstFix = useRef(true);

  // The light accuracy circle (a map layer, so it scales with the zoom). Added again after a change of look.
  useEffect(() => {
    if (!map || map.getSource(ACC)) return;
    map.addSource(ACC, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: ACC, type: 'fill', source: ACC, paint: { 'fill-color': '#1a73e8', 'fill-opacity': 0.14 } });
    map.addLayer({ id: `${ACC}-edge`, type: 'line', source: ACC, paint: { 'line-color': '#1a73e8', 'line-opacity': 0.35, 'line-width': 1 } });
  }, [map, styleKey]);

  // Dot + circle follow the position; the map follows while in "follow".
  useEffect(() => {
    if (!map || !lib || !here) return;
    if (!dot.current) {
      const element = document.createElement('div');
      element.className = 'map-me';
      element.innerHTML = '<span class="map-me-cone"></span><span class="map-me-dot"></span>';
      element.setAttribute('aria-hidden', 'true');
      dot.current = new lib.Marker({ element, rotationAlignment: 'map' }).setLngLat([here.lng, here.lat]).addTo(map);
    }
    dot.current.setLngLat([here.lng, here.lat]);
    dot.current.getElement().classList.toggle('map-me-heading', here.heading !== null);
    if (here.heading !== null) dot.current.setRotation(here.heading);
    (map.getSource(ACC) as GeoJSONSource | undefined)?.setData({
      type: 'Feature',
      properties: {},
      geometry: { type: 'Polygon', coordinates: [circleRing(here, Math.min(here.accuracy, 2000))] },
    });
    if (followRef.current) {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (firstFix.current) {
        firstFix.current = false;
        map.flyTo({ center: [here.lng, here.lat], zoom: Math.max(map.getZoom(), 16), duration: reduce ? 0 : 900 });
      } else {
        map.easeTo({ center: [here.lng, here.lat], duration: reduce ? 0 : 500 });
      }
    }
  }, [map, lib, here, styleKey]);

  // A drag stops following (the dot stays).
  useEffect(() => {
    if (!map) return;
    const dragged = (e: { originalEvent?: unknown }) => {
      if (e.originalEvent && followRef.current) {
        followRef.current = false;
        setState('shown');
      }
    };
    map.on('dragstart', dragged);
    return () => {
      map.off('dragstart', dragged);
    };
  }, [map]);

  useEffect(
    () => () => {
      if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
      dot.current?.remove();
    },
    [],
  );

  const locate = useCallback(() => {
    if (!('geolocation' in navigator)) {
      setState('failed');
      return;
    }
    followRef.current = true;
    if (watch.current !== null && here) {
      // Already watching: centre again.
      setState('follow');
      map?.easeTo({ center: [here.lng, here.lat], zoom: Math.max(map.getZoom(), 16), duration: 600 });
      return;
    }
    if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
    firstFix.current = true;
    setState('busy');
    watch.current = navigator.geolocation.watchPosition(
      (position) => {
        const c = position.coords;
        setHere({
          lat: c.latitude,
          lng: c.longitude,
          accuracy: Number.isFinite(c.accuracy) ? c.accuracy : 50,
          heading: c.heading !== null && Number.isFinite(c.heading) && (c.speed ?? 0) > 0.5 ? c.heading : null,
        });
        setState((s) => (s === 'busy' || s === 'failed' ? (followRef.current ? 'follow' : 'shown') : s));
      },
      (error) => {
        if (error.code === error.PERMISSION_DENIED) {
          if (watch.current !== null) navigator.geolocation.clearWatch(watch.current);
          watch.current = null;
          followRef.current = false;
          setState('denied');
        } else {
          setState((s) => (s === 'busy' ? 'failed' : s));
        }
      },
      { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
    );
  }, [map, here]);

  return { state, locate, here };
}
