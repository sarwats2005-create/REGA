'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import { useLocale, useTranslations } from 'next-intl';
import { Crosshair, Map as MapIcon, Satellite, Trash2 } from 'lucide-react';
import type { MapMouseEvent, Marker } from 'maplibre-gl';
import { Button } from '@/components/ui/Button';
import type { Locale } from '@/i18n/routing';
import type { LatLng } from '@/lib/map/cities';
import { hasSatellite, localizeStyle, mapStyleUrl, type MapLook } from '@/lib/map/style';
import { MapFrame } from './MapFrame';
import { useMap } from './useMap';

/**
 * Home pin on a map: tap the map to drop it, drag it to fix it, or use the phone's GPS.
 * Used by the school admin (student form) and by parents (one-time location link).
 */
export function PinPicker({
  value,
  onChange,
  fallbackCenter,
  allowRemove = true,
  onAccuracy,
}: {
  value: LatLng | null;
  onChange: (next: LatLng | null) => void;
  fallbackCenter: LatLng;
  allowRemove?: boolean;
  onAccuracy?: (meters: number | null) => void;
}) {
  const t = useTranslations('map');
  const containerRef = useRef<HTMLDivElement>(null);
  const { map, lib, failed } = useMap(containerRef, { center: value ?? fallbackCenter, zoom: value ? 16 : 13 });
  const markerRef = useRef<Marker | null>(null);
  const onChangeRef = useRef(onChange);
  const [locating, setLocating] = useState(false);
  const [gpsError, setGpsError] = useState<'locationDenied' | 'locationFailed' | null>(null);
  const locale = useLocale() as Locale;
  const [look, setLook] = useState<MapLook>('streets');

  useEffect(() => {
    onChangeRef.current = onChange;
  });

  // Satellite ↔ street map. The pin is a separate element, so it stays where it is.
  function toggleLook() {
    if (!map) return;
    const next: MapLook = look === 'streets' ? 'satellite' : 'streets';
    map.setStyle(mapStyleUrl(next), { transformStyle: (_previous, style) => localizeStyle(style, locale) });
    setLook(next);
  }

  // Tap the map → pin there.
  useEffect(() => {
    if (!map) return;
    const handler = (event: MapMouseEvent) => {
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
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setLocating(false);
        const point = { lat: position.coords.latitude, lng: position.coords.longitude };
        onAccuracy?.(Math.round(position.coords.accuracy));
        onChangeRef.current(point);
        map?.flyTo({ center: [point.lng, point.lat], zoom: 17, duration: 800 });
      },
      (error) => {
        setLocating(false);
        setGpsError(error.code === error.PERMISSION_DENIED ? 'locationDenied' : 'locationFailed');
      },
      { enableHighAccuracy: true, timeout: 20_000, maximumAge: 0 },
    );
  }

  return (
    <div className="flex flex-col gap-3">
      <MapFrame containerRef={containerRef} ready={Boolean(map)} failed={failed} label={t('pinMapLabel')} />
      <p className="text-sm text-muted">{value ? t('pinSet') : t('tapToPin')}</p>
      {gpsError ? (
        <p role="alert" className="text-sm font-semibold text-bad">
          {t(gpsError)}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button
          variant="secondary"
          loading={locating}
          onClick={locate}
          icon={<Crosshair aria-hidden className="size-5" />}
          className="flex-1"
        >
          {locating ? t('locating') : t('useMyLocation')}
        </Button>
        {hasSatellite() ? (
          <Button
            variant="ghost"
            onClick={toggleLook}
            disabled={!map}
            aria-pressed={look === 'satellite'}
            icon={look === 'streets' ? <Satellite aria-hidden className="size-5" /> : <MapIcon aria-hidden className="size-5" />}
          >
            {look === 'streets' ? t('satellite') : t('streetMap')}
          </Button>
        ) : null}
        {allowRemove && value ? (
          <Button variant="ghost" onClick={() => onChange(null)} icon={<Trash2 aria-hidden className="size-5" />}>
            {t('removePin')}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
