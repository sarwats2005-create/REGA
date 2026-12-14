'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Crosshair, X } from 'lucide-react';
import type { GeoJSONSource, MapMouseEvent, Marker } from 'maplibre-gl';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { Pill } from '@/components/ui/Pill';
import { distanceKm } from '@/lib/driver/geo';
import type { LatLng } from '@/lib/map/cities';
import { fuse, keepReadings, type Reading } from '@/lib/map/fuse';
import { circleRing } from '@/lib/map/geometry';
import { MapControls } from './MapControls';
import { MapFrame } from './MapFrame';
import { useMap } from './useMap';

const ACC = 'rega-pin-accuracy';
const ME = 'rega-pin-me';
const AREA = 'rega-pin-area';

/** The area a school's buses serve (migration 0022): a circle. */
export interface ServiceArea {
  lat: number;
  lng: number;
  radiusM: number;
}

/** What the parent confirmed on the full map. `accuracy` = the GPS error then, null when placed by hand. */
export interface PinChoice {
  point: LatLng;
  accuracy: number | null;
}

/** The phone's location while the full map is open (fused, see src/lib/map/fuse.ts). */
interface Live {
  at: LatLng;
  meters: number;
}

/** Keep listening this long; "Use my location" starts it again. */
const LISTEN_MS = 300_000;
/**
 * Meter limits. Phones indoors usually report 20–65 m (65 m = Wi-Fi help) even when the place is right, like
 * other map apps; the old 20 / 50 m limits showed "weak" almost always. Above 500 m the phone gives only a
 * rough place (Precise Location off).
 */
export const GOOD_M = 25;
export const WEAK_M = 65;
const ROUGH_M = 500;

/** green ≤ 25 m · orange 26–65 m · red > 65 m */
export function accuracyTone(meters: number): 'green' | 'orange' | 'red' {
  return meters <= GOOD_M ? 'green' : meters <= WEAK_M ? 'orange' : 'red';
}

/** House level at ≤ 30 m, street at ≤ 100 m, area at ≤ 500 m. */
function zoomFor(meters: number): number {
  return meters <= 30 ? 18 : meters <= 100 ? 17 : meters <= 500 ? 15 : 13;
}

/**
 * The ONLY place a parent sets or moves the home pin (owner 2026-12-14): a full-screen map. The phone's location
 * runs the WHOLE time the map is open (blue dot + accuracy circle + meter), like other map apps. The pin follows
 * it live until the parent drags the pin or taps the map (that only stops the FOLLOWING, never the location);
 * "Use my location" puts the pin back on the phone at once. "Confirm this place" is the first of two confirmations;
 * the second is the last step of the form (HomePinForm). A weak reading (> 65 m) that was not moved by hand asks
 * "Move the pin onto your house first". The position never leaves the phone until saved.
 */
export function PinPicker({
  start,
  fallbackCenter,
  area = null,
  onConfirm,
  onClose,
}: {
  start: LatLng | null;
  fallbackCenter: LatLng;
  area?: ServiceArea | null;
  onConfirm: (choice: PinChoice) => void;
  onClose: () => void;
}) {
  const t = useTranslations('map');
  const th = useTranslations('myHome');
  const tc = useTranslations('common');
  const containerRef = useRef<HTMLDivElement>(null);
  const { map, lib, failed, look, setLook, styleKey } = useMap(containerRef, {
    center: start ?? fallbackCenter,
    zoom: start ? 17 : 13,
  });
  const hasGps = typeof navigator !== 'undefined' && 'geolocation' in navigator;
  const [point, setPoint] = useState<LatLng | null>(start);
  const [listening, setListening] = useState(hasGps);
  const [follow, setFollow] = useState(hasGps);
  const [live, setLive] = useState<Live | null>(null);
  const [gpsError, setGpsError] = useState<'locationDenied' | 'locationFailed' | null>(hasGps ? null : 'locationFailed');
  const [askWeak, setAskWeak] = useState(false);
  const markerRef = useRef<Marker | null>(null);
  const watchRef = useRef<number | null>(null);
  const timerRef = useRef<number | null>(null);
  const listeningRef = useRef(false);
  const followRef = useRef(hasGps);
  const zoomedRef = useRef(false);
  const heardRef = useRef(false);
  const readingsRef = useRef<Reading[]>([]);
  const mapRef = useRef(map);

  useEffect(() => {
    mapRef.current = map;
  });

  const outside = Boolean(area && point && distanceKm(point, area) * 1000 > area.radiusM);

  function moveView(at: LatLng, meters: number, slow: boolean) {
    const view = mapRef.current;
    if (!view) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    // Every move carries the zoom (a new move cancels the last animation); never zoom back out.
    view.easeTo({
      center: [at.lng, at.lat],
      zoom: Math.max(view.getZoom(), zoomFor(meters)),
      duration: reduce ? 0 : slow ? 800 : 400,
    });
  }

  function stopWatch() {
    if (watchRef.current !== null) navigator.geolocation.clearWatch(watchRef.current);
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    watchRef.current = null;
    timerRef.current = null;
    listeningRef.current = false;
  }

  /** One reading from the phone (watch or quick first ask). Only refs + state setters, safe from any callback. */
  function take(position: GeolocationPosition) {
    if (!listeningRef.current) return;
    heardRef.current = true;
    // Recent readings are combined (weak guesses ignored, sharp ones count most), so one bad indoor reading
    // does not throw the pin off the house, and a real move is followed at once.
    readingsRef.current = keepReadings(readingsRef.current, {
      lat: position.coords.latitude,
      lng: position.coords.longitude,
      accuracy: Number.isFinite(position.coords.accuracy) ? position.coords.accuracy : 100,
      at: Date.now(),
    });
    const best = fuse(readingsRef.current);
    if (!best) return;
    const next: Live = { at: { lat: best.lat, lng: best.lng }, meters: best.accuracy };
    setGpsError(null);
    setLive(next);
    if (followRef.current) {
      setAskWeak(false);
      setPoint(next.at);
      moveView(next.at, next.meters, !zoomedRef.current);
      zoomedRef.current = true;
    }
  }

  function fail(error: GeolocationPositionError) {
    if (error.code === error.PERMISSION_DENIED) {
      stopWatch();
      setListening(false);
      setGpsError('locationDenied');
      return;
    }
    // Indoors the phone may miss a reading now and then: keep listening, and only say so when none came yet.
    if (!heardRef.current) setGpsError('locationFailed');
  }

  /** Start (or restart) listening. Only refs and browser calls here; state changes happen in the callbacks. */
  function startWatch() {
    stopWatch();
    listeningRef.current = true;
    heardRef.current = false;
    readingsRef.current = [];
    // A quick first answer (a recent or network fix) so the map jumps to the phone at once; the sharp GPS
    // readings from the watch replace it (fuse ignores a guess more than 2x worse than the best).
    navigator.geolocation.getCurrentPosition(take, () => undefined, {
      enableHighAccuracy: false,
      maximumAge: 60_000,
      timeout: 10_000,
    });
    watchRef.current = navigator.geolocation.watchPosition(take, fail, {
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: 20_000,
    });
    timerRef.current = window.setTimeout(() => {
      stopWatch();
      setListening(false);
      if (!heardRef.current) setGpsError('locationFailed');
    }, LISTEN_MS);
  }

  /** "Use my location": the pin goes back onto the phone and follows it again. */
  function backToMine() {
    if (!hasGps) return;
    followRef.current = true;
    setFollow(true);
    setAskWeak(false);
    if (live) {
      setPoint(live.at);
      moveView(live.at, live.meters, false);
    }
    if (!listeningRef.current || gpsError) {
      setGpsError(null);
      setListening(true);
      zoomedRef.current = Boolean(live);
      startWatch();
    }
  }

  // Opening the full map starts the location at once; closing it stops the GPS.
  useEffect(() => {
    if (hasGps) startWatch();
    return () => stopWatch();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once, when the full map opens
  }, []);

  // Phones pause the location when the screen goes off or the app goes to the back: start it again on return.
  useEffect(() => {
    const onShow = () => {
      if (document.visibilityState === 'visible' && listeningRef.current) startWatch();
    };
    document.addEventListener('visibilitychange', onShow);
    return () => document.removeEventListener('visibilitychange', onShow);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- startWatch only touches refs and the browser
  }, []);

  // Escape closes, like other full-screen maps.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  /** The parent placed the pin by hand: the pin stops following, the location keeps running (blue dot). */
  function placeByHand(next: LatLng) {
    followRef.current = false;
    setFollow(false);
    setAskWeak(false);
    setPoint(next);
  }
  const placeRef = useRef(placeByHand);
  useEffect(() => {
    placeRef.current = placeByHand;
  });

  // The phone: a light accuracy circle + a blue dot (map layers, added again after a change of look).
  useEffect(() => {
    if (!map || map.getSource(ACC)) return;
    map.addSource(ACC, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
    map.addLayer({
      id: ACC,
      type: 'fill',
      source: ACC,
      paint: { 'fill-color': '#1a73e8', 'fill-opacity': 0.14 },
    });
    map.addLayer({
      id: `${ACC}-edge`,
      type: 'line',
      source: ACC,
      paint: { 'line-color': '#1a73e8', 'line-opacity': 0.4, 'line-width': 1 },
    });
    map.addSource(ME, {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
    map.addLayer({
      id: ME,
      type: 'circle',
      source: ME,
      paint: {
        'circle-radius': 8,
        'circle-color': '#1a73e8',
        'circle-stroke-color': '#ffffff',
        'circle-stroke-width': 3,
      },
    });
  }, [map, styleKey]);

  useEffect(() => {
    const ring = map?.getSource(ACC) as GeoJSONSource | undefined;
    ring?.setData(
      live
        ? {
            type: 'Feature',
            properties: {},
            geometry: {
              type: 'Polygon',
              coordinates: [circleRing(live.at, Math.min(live.meters, 2000))],
            },
          }
        : { type: 'FeatureCollection', features: [] },
    );
    const dot = map?.getSource(ME) as GeoJSONSource | undefined;
    dot?.setData(
      live
        ? {
            type: 'Feature',
            properties: {},
            geometry: { type: 'Point', coordinates: [live.at.lng, live.at.lat] },
          }
        : { type: 'FeatureCollection', features: [] },
    );
  }, [map, live, styleKey]);

  // The school's service circle: a dashed outline (a map layer, added again after a change of look).
  useEffect(() => {
    if (!map || !area || map.getSource(AREA)) return;
    map.addSource(AREA, {
      type: 'geojson',
      data: {
        type: 'Feature',
        properties: {},
        geometry: {
          type: 'Polygon',
          coordinates: [circleRing(area, area.radiusM, 96)],
        },
      },
    });
    map.addLayer({
      id: AREA,
      type: 'fill',
      source: AREA,
      paint: { 'fill-color': '#0250b0', 'fill-opacity': 0.04 },
    });
    map.addLayer({
      id: `${AREA}-edge`,
      type: 'line',
      source: AREA,
      paint: {
        'line-color': '#0250b0',
        'line-opacity': 0.7,
        'line-width': 2,
        'line-dasharray': [2, 2],
      },
    });
  }, [map, area, styleKey]);

  // Tap the map → pin there (by hand).
  useEffect(() => {
    if (!map) return;
    const handler = (event: MapMouseEvent) => placeRef.current({ lat: event.lngLat.lat, lng: event.lngLat.lng });
    map.on('click', handler);
    return () => {
      map.off('click', handler);
    };
  }, [map]);

  // Keep the pin where the point says; dragging it places it by hand.
  useEffect(() => {
    if (!map || !lib) return;
    if (!point) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    if (markerRef.current) {
      markerRef.current.setLngLat([point.lng, point.lat]);
      return;
    }
    const marker = new lib.Marker({
      draggable: true,
      color: '#0250b0',
      scale: 1.3,
    })
      .setLngLat([point.lng, point.lat])
      .addTo(map);
    marker.on('dragstart', () => {
      // Grabbing the pin stops the following at once, so it does not jump out of the finger.
      followRef.current = false;
    });
    marker.on('dragend', () => {
      const p = marker.getLngLat();
      placeRef.current({ lat: p.lat, lng: p.lng });
    });
    markerRef.current = marker;
  }, [map, lib, point]);

  useEffect(
    () => () => {
      markerRef.current?.remove();
    },
    [],
  );

  const following = follow ? live : null;

  function confirm(anyway = false) {
    if (!point || outside) return;
    if (!anyway && following && following.meters > WEAK_M) {
      setAskWeak(true);
      return;
    }
    stopWatch();
    onConfirm({ point, accuracy: following ? following.meters : null });
  }

  const status = following
    ? t('livePin')
    : follow && listening
      ? point
        ? t('locating')
        : t('gpsTip')
      : point
        ? t('pinSet')
        : t('tapToPin');

  return (
    <div role="dialog" aria-modal="true" aria-label={th('fullTitle')}>
      <MapFrame containerRef={containerRef} ready={Boolean(map)} failed={failed} label={t('pinMapLabel')} full>
        {map ? (
          <MapControls
            map={map}
            look={look}
            setLook={setLook}
            locate={
              hasGps
                ? {
                    state: gpsError
                      ? gpsError === 'locationDenied'
                        ? 'denied'
                        : 'failed'
                      : following
                        ? 'follow'
                        : follow && listening
                          ? 'busy'
                          : live
                            ? 'shown'
                            : 'off',
                    onPress: backToMine,
                    label: t('myLocation'),
                  }
                : null
            }
          />
        ) : null}
        <span
          className="pill pointer-events-none absolute start-3 top-[calc(env(safe-area-inset-top,0px)+0.75rem)] z-[2] mt-2.5"
          data-tone="lime"
        >
          {th('fullTitle')}
        </span>
        <button type="button" className="map-chip absolute end-3 top-[calc(env(safe-area-inset-top,0px)+0.75rem)] z-[2]" onClick={onClose}>
          <X aria-hidden className="size-5" />
          <span>{tc('close')}</span>
        </button>
        <div className="absolute inset-x-0 bottom-0 z-[3] flex max-h-[60dvh] flex-col gap-3 overflow-y-auto rounded-t-[1.75rem] border-t border-line bg-app px-4 pt-4 pb-[calc(env(safe-area-inset-bottom,0px)+1rem)]">
          <p className="text-sm" aria-live="polite">
            {status}
          </p>
          {live ? (
            <p className="flex flex-wrap items-center gap-2 text-sm">
              <Pill tone={accuracyTone(live.meters)}>
                <bdi className="num">{t('accuracy', { meters: live.meters })}</bdi>
              </Pill>
              <span className="text-muted">
                {live.meters > ROUGH_M ? t('precise') : live.meters > WEAK_M ? t('accuracyWeak') : t('accuracyOk')}
              </span>
            </p>
          ) : null}
          {gpsError ? (
            <p role="alert" className="text-sm font-semibold text-bad">
              {t(gpsError)}
            </p>
          ) : null}
          {outside ? <Notice tone="error">{th('outside')}</Notice> : null}
          {askWeak && live ? (
            <Notice tone="warn">
              <p className="font-semibold">{th('weakTitle')}</p>
              <p>{th('weakBody', { meters: live.meters })}</p>
              <Button variant="secondary" className="mt-2" onClick={() => confirm(true)}>
                {th('saveAnyway')}
              </Button>
            </Notice>
          ) : null}
          {hasGps && !(follow && listening) ? (
            <Button variant="secondary" block onClick={backToMine} icon={<Crosshair aria-hidden className="size-5" />}>
              {t('useMyLocation')}
            </Button>
          ) : null}
          <Button size="lg" block disabled={!point || outside} onClick={() => confirm()} icon={<Check aria-hidden className="size-5" />}>
            {th('confirmPlace')}
          </Button>
        </div>
      </MapFrame>
    </div>
  );
}
