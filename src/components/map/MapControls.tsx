'use client';

import { useEffect, useState, type ReactNode } from 'react';
import { useTranslations } from 'next-intl';
import { BusFront, Layers, LoaderCircle, Locate, LocateFixed, LocateOff, Minus, Plus } from 'lucide-react';
import type { Map as MapLibreMap } from 'maplibre-gl';
import { hasSatellite, type MapLook } from '@/lib/map/style';
import type { MyLocationState } from './useMyLocation';

export interface LocateButton {
  state: MyLocationState;
  onPress: () => void;
  /** e.g. "My location" or "Find the bus". */
  label: string;
}

/**
 * The map buttons, like phone map apps, in one column at the map's end side:
 * compass (only when the map is turned or tilted; a tap turns it to north and flat), zoom in / out,
 * street map ↔ satellite, and "my location" / "find the bus". Round 48 px buttons with spoken names
 * (map buttons are icons only, like every map app; their names are read out and shown on long press).
 */
export function MapControls({
  map,
  look,
  setLook,
  locate,
  bus,
  className = '',
}: {
  map: MapLibreMap | null;
  look: MapLook;
  setLook: (look: MapLook) => void;
  locate?: LocateButton | null;
  /** "Show the bus" (parent and admin maps): centres on the bus; pressed while the map follows it. */
  bus?: { onPress: () => void; label: string; following: boolean } | null;
  className?: string;
}) {
  const t = useTranslations('map');
  const [view, setView] = useState({ bearing: 0, pitch: 0 });

  useEffect(() => {
    if (!map) return;
    const update = () => setView({ bearing: map.getBearing(), pitch: map.getPitch() });
    update();
    map.on('rotate', update);
    map.on('pitch', update);
    return () => {
      map.off('rotate', update);
      map.off('pitch', update);
    };
  }, [map]);

  if (!map) return null;
  const turned = Math.abs(view.bearing) > 0.5 || view.pitch > 1;
  const reduce = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  return (
    <div className={`map-ctrls ${className}`}>
      {turned ? (
        <Ctrl label={t('compass')} onPress={() => map.easeTo({ bearing: 0, pitch: 0, duration: reduce() ? 0 : 500 })}>
          <svg viewBox="0 0 24 24" className="size-6" aria-hidden style={{ transform: `rotate(${-view.bearing}deg)` }}>
            <path d="M12 2.5 15.5 12h-7z" fill="var(--danger)" />
            <path d="M12 21.5 8.5 12h7z" fill="currentColor" opacity="0.45" />
          </svg>
        </Ctrl>
      ) : null}
      <div className="map-ctrl-pair">
        <Ctrl label={t('zoomIn')} onPress={() => map.zoomIn({ duration: reduce() ? 0 : 250 })}>
          <Plus aria-hidden className="size-5" />
        </Ctrl>
        <Ctrl label={t('zoomOut')} onPress={() => map.zoomOut({ duration: reduce() ? 0 : 250 })}>
          <Minus aria-hidden className="size-5" />
        </Ctrl>
      </div>
      {hasSatellite() ? (
        <Ctrl
          label={look === 'streets' ? t('satellite') : t('streetMap')}
          pressed={look === 'satellite'}
          className="map-ctrl-extra"
          onPress={() => setLook(look === 'streets' ? 'satellite' : 'streets')}
        >
          <Layers aria-hidden className="size-5" />
        </Ctrl>
      ) : null}
      {bus ? (
        <Ctrl label={bus.label} pressed={bus.following} onPress={bus.onPress}>
          <BusFront aria-hidden className={`size-5 ${bus.following ? 'text-[#1a73e8]' : ''}`} />
        </Ctrl>
      ) : null}
      {locate ? (
        <Ctrl
          label={locate.label}
          pressed={locate.state === 'follow'}
          onPress={locate.onPress}
          className={bus ? 'map-ctrl-extra' : ''}
        >
          {locate.state === 'busy' ? (
            <LoaderCircle aria-hidden className="size-5 animate-spin" />
          ) : locate.state === 'denied' || locate.state === 'failed' ? (
            <LocateOff aria-hidden className="size-5 text-[var(--danger)]" />
          ) : locate.state === 'follow' ? (
            <LocateFixed aria-hidden className="size-5 text-[#1a73e8]" />
          ) : (
            <Locate aria-hidden className="size-5" />
          )}
        </Ctrl>
      ) : null}
      {locate && (locate.state === 'denied' || locate.state === 'failed') ? (
        <p role="alert" className="map-ctrl-note">
          {t(locate.state === 'denied' ? 'locationDenied' : 'locationFailed')}
        </p>
      ) : null}
    </div>
  );
}

function Ctrl({
  label,
  pressed,
  onPress,
  className = '',
  children,
}: {
  label: string;
  pressed?: boolean;
  onPress: () => void;
  className?: string;
  children: ReactNode;
}) {
  return (
    <button type="button" className={`map-ctrl ${className}`} aria-label={label} title={label} aria-pressed={pressed} onClick={onPress}>
      {children}
    </button>
  );
}
