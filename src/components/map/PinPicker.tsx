'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Crosshair, Square, Trash2 } from 'lucide-react';
import type { GeoJSONSource, MapMouseEvent, Marker } from 'maplibre-gl';
import { Button } from '@/components/ui/Button';
import { Pill } from '@/components/ui/Pill';
import type { LatLng } from '@/lib/map/cities';
import { circleRing } from '@/lib/map/geometry';
import { MapControls } from './MapControls';
import { MapFrame } from './MapFrame';
import { useMap } from './useMap';

const ACC = 'rega-pin-accuracy';
const AREA = 'rega-pin-area';

/** The area a school's buses serve (migration 0022): a circle. */
export interface ServiceArea {
  lat: number;
  lng: number;
  radiusM: number;
}
/** Listen this long for the best GPS reading; stop early once it is this good. */
const LISTEN_MS = 30_000;
const GOOD_M = 20;
const WEAK_M = 50;

/** green ≤ 20 m · orange 21–50 m · red > 50 m */
export function accuracyTone(meters: number): 'green' | 'orange' | 'red' {
  return meters <= GOOD_M ? 'green' : meters <= WEAK_M ? 'orange' : 'red';
}

/**
 * Home pin on a map: tap the map to drop it, drag it to fix it, or use the phone's GPS.
 * "Use my location" (plan 2026-12-09, Phase C) listens up to 30 s and keeps the best reading, stopping early
 * within 20 m, with a live accuracy meter and a circle on the map. Moving the pin by hand clears the meter.
 * Used only by parents (owner rule 2026-12-13): on the join link and in Change home location. `area` draws the
 * school's service circle (dashed), so the parent sees where a home may be.
 */
export function PinPicker({
  value,
  onChange,
  fallbackCenter,
  allowRemove = true,
  onAccuracy,
  area = null,
}: {
  value: LatLng | null;
  onChange: (next: LatLng | null) => void;
  fallbackCenter: LatLng;
  allowRemove?: boolean;
  onAccuracy?: (meters: number | null) => void;
  area?: ServiceArea | null;
}) {
  const t = useTranslations('map');
  const containerRef = useRef<HTMLDivElement>(null);
  const { map, lib, failed, look, setLook, styleKey } = useMap(containerRef, { center: value ?? fallbackCenter, zoom: value ? 16 : 13 });
  const markerRef = useRef<Marker | null>(null);
  const onChangeRef = useRef(onChange);
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState<'locationDenied' | 'locationFailed' | null>(null);
  const [accuracy, setAccuracy] = useState<{ meters: number; at: LatLng } | null>(null);
  const watchRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const bestRef = useRef<number>(Infinity);

  function handMoved() {
    setAccuracy(null);
    onAccuracy?.(null);
  }

  function stopListening() {
    if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    watchRef.current = null;
    timerRef.current = null;
    setLocating(false);
  }

  // Stop the GPS when the page closes.
  useEffect(
    () => () => {
      if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    },
    [],
  );

  // The light accuracy circle round the pin (a map layer, added again after a change of look).
  useEffect(() => {
    if (!map || map.getSource(ACC)) return;
    map.addSource(ACC, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: ACC, type: 'fill', source: ACC, paint: { 'fill-color': '#1a73e8', 'fill-opacity': 0.14 } });
    map.addLayer({ id: `${ACC}-edge`, type: 'line', source: ACC, paint: { 'line-color': '#1a73e8', 'line-opacity': 0.4, 'line-width': 1 } });
  }, [map, styleKey]);

  useEffect(() => {
    const source = map?.getSource(ACC) as GeoJSONSource | undefined;
    source?.setData(
      accuracy
        ? { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [circleRing(accuracy.at, Math.min(accuracy.meters, 2000))] } }
        : { type: 'FeatureCollection', features: [] },
    );
  }, [map, accuracy, styleKey]);

  // The school's service circle: a dashed outline (a map layer, added again after a change of look).
  useEffect(() => {
    if (!map || !area || map.getSource(AREA)) return;
    map.addSource(AREA, {
      type: 'geojson',
      data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [circleRing(area, area.radiusM, 96)] } },
    });
    map.addLayer({ id: AREA, type: 'fill', source: AREA, paint: { 'fill-color': '#0250b0', 'fill-opacity': 0.04 } });
    map.addLayer({
      id: `${AREA}-edge`,
      type: 'line',
      source: AREA,
      paint: { 'line-color': '#0250b0', 'line-opacity': 0.7, 'line-width': 2, 'line-dasharray': [2, 2] },
    });
  }, [map, area, styleKey]);

  useEffect(() => {
    onChangeRef.current = onChange;
  });

  // Tap the map → pin there.
  useEffect(() => {
    if (!map) return;
    const handler = (event: MapMouseEvent) => {
      setAccuracy(null);
      onAccuracy?.(null);
      onChangeRef.current({ lat: event.lngLat.lat, lng: event.lngLat.lng });
    };
    map.on('click', handler);
    return () => {
      map.off('click', handler);
    };
  }, [map, onAccuracy]);

  // Keep the pin where the value says.
  useEffect(() => {
    if (!map || !lib) return;
    if (!value) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    if (markerRef.current) {
      markerRef.current.setLngLat([value.lng, value.lat]);
      return;
    }
    const marker = new lib.Marker({ draggable: true, color: '#0250b0', scale: 1.2 })
      .setLngLat([value.lng, value.lat])
      .addTo(map);
    marker.on('dragend', () => {
      const point = marker.getLngLat();
      setAccuracy(null);
      onAccuracy?.(null);
      onChangeRef.current({ lat: point.lat, lng: point.lng });
    });
    markerRef.current = marker;
  }, [map, lib, value, onAccuracy]);

  useEffect(
    () => () => {
      markerRef.current?.remove();
    },
    [],
  );

  function locate() {
    setGpsError(null);
    if (!('geolocation' in navigator)) {
      setGpsError('locationFailed');
      return;
    }
    stopListening();
    bestRef.current = Infinity;
    setLocating(true);
    let first = true;
    watchRef.current = navigator.geolocation.watchPosition(
      (position) => {
        const meters = Math.max(1, Math.round(position.coords.accuracy));
        // Keep only a better reading than the best so far.
        if (meters >= bestRef.current) return;
        bestRef.current = meters;
        const point = { lat: position.coords.latitude, lng: position.coords.longitude };
        setAccuracy({ meters, at: point });
        onAccuracy?.(meters);
        onChangeRef.current(point);
        const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (first) map?.flyTo({ center: [point.lng, point.lat], zoom: 18, duration: reduce ? 0 : 800 });
        else map?.easeTo({ center: [point.lng, point.lat], duration: reduce ? 0 : 400 });
        first = false;
        if (meters <= GOOD_M) stopListening();
      },
      (error) => {
        stopListening();
        // A reading already found is kept; only say "failed" when there is none.
        if (bestRef.current === Infinity || error.code === error.PERMISSION_DENIED) {
          setGpsError(error.code === error.PERMISSION_DENIED ? 'locationDenied' : 'locationFailed');
        }
      },
      { enableHighAccuracy: true, timeout: LISTEN_MS, maximumAge: 0 },
    );
    timerRef.current = window.setTimeout(() => {
      stopListening();
      if (bestRef.current === Infinity) setGpsError('locationFailed');
    }, LISTEN_MS);
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Map buttons (zoom, compass, satellite); the pin is a separate element, so it stays on a change of look. */}
      <MapFrame containerRef={containerRef} ready={Boolean(map)} failed={failed} label={t('pinMapLabel')} tall>
        {map ? <MapControls map={map} look={look} setLook={setLook} /> : null}
      </MapFrame>
      <p className="text-sm text-muted">{value ? t('pinSet') : t('tapToPin')}</p>
      {accuracy ? (
        <p className="flex flex-wrap items-center gap-2 text-sm" aria-live="polite">
          <Pill tone={accuracyTone(accuracy.meters)}>
            <bdi className="num">{t('accuracy', { meters: accuracy.meters })}</bdi>
          </Pill>
          {accuracy.meters > WEAK_M ? <span className="text-muted">{t('accuracyWeak')}</span> : null}
        </p>
      ) : null}
      {locating ? <p className="text-sm text-muted">{t('gpsTip')}</p> : null}
      {gpsError ? (
        <p role="alert" className="text-sm font-semibold text-bad">
          {t(gpsError)}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        {locating ? (
          <Button variant="secondary" onClick={stopListening} icon={<Square aria-hidden className="size-5" />} className="flex-1">
            {t('stopLocating')}
          </Button>
        ) : (
          <Button variant="secondary" onClick={locate} icon={<Crosshair aria-hidden className="size-5" />} className="flex-1">
            {t('useMyLocation')}
          </Button>
        )}
        {allowRemove && value ? (
          <Button
            variant="ghost"
            onClick={() => {
              handMoved();
              onChange(null);
            }} icon={<Trash2 aria-hidden className="size-5" />}>
            {t('removePin')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
