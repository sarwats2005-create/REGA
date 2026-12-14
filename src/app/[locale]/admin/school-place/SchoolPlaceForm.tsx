'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Save } from 'lucide-react';
import type { MapMouseEvent, Marker } from 'maplibre-gl';
import { MapControls } from '@/components/map/MapControls';
import { MapFrame } from '@/components/map/MapFrame';
import type { ServiceArea } from '@/components/map/PinPicker';
import { useMap } from '@/components/map/useMap';
import { useMyLocation } from '@/components/map/useMyLocation';
import { Button } from '@/components/ui/Button';
import { Notice } from '@/components/ui/Notice';
import type { ActionFail } from '@/lib/actions/result';
import { setSchoolPlace } from '@/lib/actions/school';
import { useErrorText } from '@/lib/actions/use-error-text';
import { distanceKm } from '@/lib/driver/geo';
import type { LatLng } from '@/lib/map/cities';
import { circleRing } from '@/lib/map/geometry';

const AREA = 'rega-school-area';

/** School admin: put the pin on the school (drag it or tap the map). It must stay inside the service circle. */
export function SchoolPlaceForm({ area, initial }: { area: ServiceArea; initial: LatLng | null }) {
  const t = useTranslations('schoolPlace');
  const tm = useTranslations('map');
  const errorText = useErrorText();
  const containerRef = useRef<HTMLDivElement>(null);
  const { map, lib, failed, look, setLook, styleKey } = useMap(containerRef, { center: initial ?? area, zoom: initial ? 16 : 11 });
  const me = useMyLocation(map, lib, styleKey);
  const [point, setPoint] = useState<LatLng>(initial ?? { lat: area.lat, lng: area.lng });
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const [problem, setProblem] = useState<ActionFail | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const outside = distanceKm(point, area) * 1000 > area.radiusM;

  function move(next: LatLng) {
    setPoint(next);
    setSaved(false);
  }
  const moveRef = useRef(move);
  useEffect(() => {
    moveRef.current = move;
  });

  // The service circle (a map layer, added again after a change of look).
  useEffect(() => {
    if (!map || map.getSource(AREA)) return;
    map.addSource(AREA, {
      type: 'geojson',
      data: { type: 'Feature', properties: {}, geometry: { type: 'Polygon', coordinates: [circleRing(area, area.radiusM, 96)] } },
    });
    map.addLayer({ id: AREA, type: 'fill', source: AREA, paint: { 'fill-color': '#0250b0', 'fill-opacity': 0.05 } });
    map.addLayer({
      id: `${AREA}-edge`,
      type: 'line',
      source: AREA,
      paint: { 'line-color': '#0250b0', 'line-opacity': 0.7, 'line-width': 2, 'line-dasharray': [2, 2] },
    });
  }, [map, area, styleKey]);

  useEffect(() => {
    if (!map || !lib || markerRef.current) return;
    const marker = new lib.Marker({ draggable: true, color: '#0250b0', scale: 1.3 }).setLngLat([point.lng, point.lat]).addTo(map);
    marker.on('dragend', () => {
      const p = marker.getLngLat();
      moveRef.current({ lat: p.lat, lng: p.lng });
    });
    markerRef.current = marker;
  }, [map, lib, point]);

  useEffect(() => {
    markerRef.current?.setLngLat([point.lng, point.lat]);
  }, [point]);

  useEffect(() => {
    if (!map) return;
    const handler = (event: MapMouseEvent) => moveRef.current({ lat: event.lngLat.lat, lng: event.lngLat.lng });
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
    if (outside) return;
    setBusy(true);
    setProblem(null);
    try {
      const result = await setSchoolPlace(point);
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
        {map ? (
          <MapControls map={map} look={look} setLook={setLook} locate={{ state: me.state, onPress: me.locate, label: tm('myLocation') }} />
        ) : null}
      </MapFrame>
      <p className="text-sm text-muted">{t('tapHint')}</p>
      {outside ? <Notice tone="error">{t('outside')}</Notice> : null}
      {problem ? <Notice tone="error">{errorText(problem)}</Notice> : null}
      <Button
        size="lg"
        block
        loading={busy}
        disabled={outside}
        onClick={() => void save()}
        icon={saved ? <Check aria-hidden className="size-5" /> : <Save aria-hidden className="size-5" />}
      >
        {busy ? t('saving') : saved ? t('saved') : t('save')}
      </Button>
    </div>
  );
}
