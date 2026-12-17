'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { AnimateIcon, Expand } from '@/components/icons/animated';
import { useTranslations } from 'next-intl';
import type { Marker } from 'maplibre-gl';
import type { LatLng } from '@/lib/map/cities';
import { BUS_SVG } from './icons';
import { MapControls } from './MapControls';
import { MapFrame } from './MapFrame';
import { useMap } from './useMap';
import { useMyLocation } from './useMyLocation';
import { useSchoolMarker } from './useSchoolMarker';

export interface AdminBus extends LatLng {
  /** Route id. */
  id: string;
  label: string;
  stale: boolean;
  heading?: number;
}

/**
 * The school admin's map: every bus of the school that is on the road now, with its route name.
 * The page reloads every 15 s; markers move in place. The view re-frames only when buses join or leave.
 */
export function AdminLiveMap({
  buses,
  fallbackCenter,
  status,
  school,
}: {
  buses: AdminBus[];
  fallbackCenter: LatLng;
  /** Short line in the pill over the map ("Live map" / "No bus on the road"). */
  status: string;
  school?: LatLng | null;
}) {
  const t = useTranslations('map');
  const tc = useTranslations('common');
  const [full, setFull] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);
  const { map, lib, failed, look, setLook, styleKey } = useMap(containerRef, { center: buses[0] ?? fallbackCenter, zoom: buses.length ? 13 : 12 });
  useSchoolMarker(map, lib, school);
  const me = useMyLocation(map, lib, styleKey);
  const markers = useRef(new Map<string, Marker>());
  const framedFor = useRef<string | null>(null);

  useEffect(() => {
    if (!map || !lib) return;
    const seen = new Set<string>();
    for (const bus of buses) {
      seen.add(bus.id);
      let marker = markers.current.get(bus.id);
      if (!marker) {
        // The bus icon is the marker; the route name hangs under it (CSS .map-tag).
        const element = document.createElement('div');
        element.className = 'map-bus';
        element.innerHTML = '<span class="map-bus-arrow" hidden></span>' + BUS_SVG;
        const tag = document.createElement('span');
        tag.className = 'map-tag';
        element.append(tag);
        element.setAttribute('role', 'img');
        marker = new lib.Marker({ element }).setLngLat([bus.lng, bus.lat]).addTo(map);
        markers.current.set(bus.id, marker);
      } else {
        marker.setLngLat([bus.lng, bus.lat]);
      }
      const element = marker.getElement();
      const arrow = element.querySelector<HTMLElement>('.map-bus-arrow');
      if (arrow) {
        arrow.hidden = bus.heading == null;
        arrow.style.setProperty('--heading', ((bus.heading ?? 0) - map.getBearing()) + 'deg');
      }
      const tag = element.querySelector('.map-tag');
      if (tag) tag.textContent = bus.label;
      element.classList.toggle('map-bus-stale', bus.stale);
      element.setAttribute('aria-label', `${bus.label}: ${bus.stale ? t('busStale') : t('bus')}`);
    }
    for (const [id, marker] of markers.current) {
      if (!seen.has(id)) {
        marker.remove();
        markers.current.delete(id);
      }
    }

    const key = buses
      .map((b) => b.id)
      .sort()
      .join(',');
    if (framedFor.current === key) return;
    framedFor.current = key;
    if (buses.length === 1 && buses[0]) {
      map.easeTo({ center: [buses[0].lng, buses[0].lat], zoom: 14, duration: 500 });
    } else if (buses.length > 1) {
      const bounds = new lib.LngLatBounds();
      for (const b of buses) bounds.extend([b.lng, b.lat]);
      map.fitBounds(bounds, { padding: 70, maxZoom: 15, duration: 500 });
    }
  }, [map, lib, buses, t]);

  // Full screen: Escape closes it, and Tab stays inside the map (the page behind it is covered).
  // The map redraws for its new size by itself (useMap watches the box).
  useEffect(() => {
    if (!full) return;
    const box = containerRef.current?.parentElement;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setFull(false);
        return;
      }
      if (event.key !== 'Tab' || !box) return;
      const items = [...box.querySelectorAll<HTMLElement>('button, a[href], [tabindex]:not([tabindex="-1"])')].filter(
        (el) => !el.hasAttribute('disabled') && el.offsetParent !== null,
      );
      const first = items[0];
      const last = items[items.length - 1];
      if (!first || !last) return;
      const inside = box.contains(document.activeElement);
      if (event.shiftKey && (document.activeElement === first || !inside)) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !inside)) {
        event.preventDefault();
        first.focus();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [full]);

  useEffect(() => {
    const all = markers.current;
    return () => {
      for (const marker of all.values()) marker.remove();
      all.clear();
    };
  }, []);

  return (
    <MapFrame
      containerRef={containerRef}
      ready={Boolean(map)}
      failed={failed}
      label={t('adminMapLabel')}
      full={full}
      className="map-tools min-w-0 h-full min-h-[20rem] lg:min-h-[27rem]"
    >
      {map ? (
        <MapControls map={map} look={look} setLook={setLook} locate={{ state: me.state, onPress: me.locate, label: t('myLocation') }} />
      ) : null}
      {buses.length > 0 ? (
        <span className="pill pointer-events-none absolute start-3 top-[calc(env(safe-area-inset-top,0px)+0.75rem)] z-[2] mt-2.5" data-tone="lime">
          <span aria-hidden className="size-2 rounded-full bg-current" />
          {status}
        </span>
      ) : (
        // No bus: a calm grey note at the bottom, clear of the Full screen button.
        <span className="pill pointer-events-none absolute inset-x-0 bottom-3 z-[2] mx-auto w-fit max-w-[calc(100%-5rem)]">{status}</span>
      )}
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
