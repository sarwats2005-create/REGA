'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Save } from 'lucide-react';
import type { GeoJSONSource, MapMouseEvent, Marker } from 'maplibre-gl';
import { MapControls } from '@/components/map/MapControls';
import { MapFrame } from '@/components/map/MapFrame';
import type { ServiceArea } from '@/components/map/PinPicker';
import { useMap } from '@/components/map/useMap';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import { setServiceArea } from '@/lib/actions/home';
import type { ActionFail } from '@/lib/actions/result';
import { useErrorText } from '@/lib/actions/use-error-text';
import { distanceKm } from '@/lib/driver/geo';
import type { LatLng } from '@/lib/map/cities';
import { circleRing } from '@/lib/map/geometry';

const AREA = 'rega-area';
const HOMES = 'rega-area-homes';
const MIN_KM = 1;
const MAX_KM = 60;

/**
 * School admin: the area the school's buses serve, as a circle (owner 2026-12-13). Drag the pin or tap the map to
 * move the centre, slide to change the distance. Saved homes are dots: the ones outside the circle are counted
 * (they stay; only NEW homes outside are refused).
 */
export function ServiceAreaForm({ initial, homes }: { initial: ServiceArea; homes: LatLng[] }) {
  const t = useTranslations('area');
  const errorText = useErrorText();
  const containerRef = useRef<HTMLDivElement>(null);
  const zoom = initial.radiusM > 20_000 ? 9 : 10;
  const { map, lib, failed, look, setLook, styleKey } = useMap(containerRef, { center: initial, zoom });
  const [center, setCenter] = useState<LatLng>({ lat: initial.lat, lng: initial.lng });
  const [km, setKm] = useState(Math.round(initial.radiusM / 1000));
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<ActionFail | null>(null);
  const markerRef = useRef<Marker | null>(null);

  const outside = useMemo(() => homes.filter((h) => distanceKm(h, center) > km).length, [homes, center, km]);

  function move(next: LatLng) {
    setCenter(next);
    setSaved(false);
  }

  // Circle + home dots (map layers, added again after a change of look).
  useEffect(() => {
    if (!map || map.getSource(AREA)) return;
    map.addSource(AREA, { type: 'geojson', data: { type: 'FeatureCollection', features: [] } });
    map.addLayer({ id: AREA, type: 'fill', source: AREA, paint: { 'fill-color': '#0250b0', 'fill-opacity': 0.08 } });
    map.addLayer({
      id: `${AREA}-edge`,
      type: 'line',
      source: AREA,
      paint: { 'line-color': '#0250b0', 'line-opacity': 0.8, 'line-width': 2, 'line-dasharray': [2, 2] },
    });
    map.addSource(HOMES, {
      type: 'geojson',
      data: {
        type: 'FeatureCollection',
        features: homes.map((h) => ({ type: 'Feature', properties: {}, geometry: { type: 'Point', coordinates: [h.lng, h.lat] } })),
      },
    });
    map.addLayer({
      id: HOMES,
      type: 'circle',
      source: HOMES,
      paint: { 'circle-radius': 4, 'circle-color': '#0b1f3a', 'circle-stroke-color': '#ffffff', 'circle-stroke-width': 1 },
    });
  }, [map, homes, styleKey]);

  useEffect(() => {
    (map?.getSource(AREA) as GeoJSONSource | undefined)?.setData({
      type: 'Feature',
      properties: {},
      geometry: { type: 'Polygon', coordinates: [circleRing(center, km * 1000, 96)] },
    });
  }, [map, center, km, styleKey]);

  // The centre pin: drag it, or tap the map.
  useEffect(() => {
    if (!map || !lib || markerRef.current) return;
    const marker = new lib.Marker({ draggable: true, color: '#0250b0', scale: 1.2 }).setLngLat([center.lng, center.lat]).addTo(map);
    marker.on('dragend', () => {
      const p = marker.getLngLat();
      move({ lat: p.lat, lng: p.lng });
    });
    markerRef.current = marker;
  }, [map, lib, center]);

  useEffect(() => {
    markerRef.current?.setLngLat([center.lng, center.lat]);
  }, [center]);

  useEffect(() => {
    if (!map) return;
    const handler = (event: MapMouseEvent) => move({ lat: event.lngLat.lat, lng: event.lngLat.lng });
    map.on('click', handler);
    return () => {
      map.off('click', handler);
    };
  }, [map]);

  useEffect(
    () => () => {
      markerRef.current?.remove();
    },
    [],
  );

  async function save() {
    setBusy(true);
    setProblem(null);
    try {
      const result = await setServiceArea({ lat: center.lat, lng: center.lng, radiusKm: km });
      if (result.ok) setSaved(true);
      else setProblem(result);
    } catch {
      setProblem({ ok: false, error: 'generic' });
    }
    setBusy(false);
  }

  return (
    <div className="flex flex-col gap-4">
      <p className="text-muted">{t('hint')}</p>
      <MapFrame containerRef={containerRef} ready={Boolean(map)} failed={failed} label={t('mapLabel')} tall>
        {map ? <MapControls map={map} look={look} setLook={setLook} /> : null}
      </MapFrame>
      <p className="text-sm text-muted">{t('centre')}</p>
      <label className="flex flex-col gap-2">
        <span className="flex items-center justify-between gap-2 font-semibold">
          <span>{t('radius')}</span>
          <bdi className="num">{t('radiusValue', { km })}</bdi>
        </span>
        <input
          type="range"
          min={MIN_KM}
          max={MAX_KM}
          step={1}
          value={km}
          onChange={(event) => {
            setKm(Number(event.target.value));
            setSaved(false);
          }}
          className="h-12 w-full accent-[#0250b0]"
        />
      </label>
      {homes.length > 0 ? (
        <Notice tone={outside > 0 ? 'warn' : 'success'}>{outside > 0 ? t('outside', { count: outside }) : t('allInside')}</Notice>
      ) : null}
      {problem ? <Notice tone="error">{errorText(problem)}</Notice> : null}
      <Button
        size="lg"
        block
        loading={busy}
        onClick={() => void save()}
        icon={saved ? <Check aria-hidden className="size-5" /> : <Save aria-hidden className="size-5" />}
      >
        {busy ? t('saving') : saved ? t('saved') : t('save')}
      </Button>
    </div>
  );
}
