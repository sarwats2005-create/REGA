import type { ExpressionSpecification, StyleSpecification } from 'maplibre-gl';
import type { Locale } from '@/i18n/routing';
import { cleanEnv } from '@/lib/env';

// Map look (owner 2026-12-09). With a MapTiler key (NEXT_PUBLIC_MAPTILER_KEY): Streets Light, or
// Streets Dark when the phone is in dark mode; "satellite" = photo with street names (home pin).
// Without a key: OpenFreeMap (free, no key), so the maps still work. Never Google Maps.

export type MapLook = 'streets' | 'satellite';

function phoneIsDark(): boolean {
  return typeof window !== 'undefined' && Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
}

export function mapStyleUrl(look: MapLook = 'streets', dark: boolean = phoneIsDark()): string {
  const key = cleanEnv(process.env.NEXT_PUBLIC_MAPTILER_KEY);
  if (!key) return 'https://tiles.openfreemap.org/styles/liberty';
  const name = look === 'satellite' ? 'hybrid' : dark ? 'streets-v2-dark' : 'streets-v2-light';
  return `https://api.maptiler.com/maps/${name}/style.json?key=${encodeURIComponent(key)}`;
}

/** True when a satellite view can be shown (needs the MapTiler key). */
export function hasSatellite(): boolean {
  return Boolean(cleanEnv(process.env.NEXT_PUBLIC_MAPTILER_KEY));
}

/** Our own sources and layers (route lines, road lines, "my location") all start with this. */
export const OWN_PREFIX = 'rega-';

/**
 * When the map changes look (street ↔ satellite, light ↔ dark), MapLibre loads a new style and would drop
 * our own lines. Copy our sources and layers (ids starting with `rega-`) from the old style into the new one.
 * A layer whose source is missing in the new style (e.g. 3D buildings on satellite) is left out.
 */
export function carryOwnLayers(previous: StyleSpecification | undefined, next: StyleSpecification): StyleSpecification {
  if (!previous) return next;
  const sources = { ...next.sources };
  for (const [id, source] of Object.entries(previous.sources)) {
    if (id.startsWith(OWN_PREFIX) && !(id in sources)) sources[id] = source;
  }
  const have = new Set(next.layers.map((layer) => layer.id));
  const carried = previous.layers.filter(
    (layer) =>
      layer.id.startsWith(OWN_PREFIX) &&
      !have.has(layer.id) &&
      (!('source' in layer) || (typeof layer.source === 'string' && layer.source in sources)),
  );
  return { ...next, sources, layers: [...next.layers, ...carried] };
}

const get = (field: string): ExpressionSpecification => ['get', field];

// Place names in the app's language when the map has them, else the local name.
const LABELS: Record<Locale, ExpressionSpecification> = {
  ckb: ['coalesce', get('name:ckb'), get('name:ar'), get('name:nonlatin'), get('name')],
  ar: ['coalesce', get('name:ar'), get('name:nonlatin'), get('name')],
  en: ['coalesce', get('name:en'), get('name_en'), get('name:latin'), get('name')],
  tr: ['coalesce', get('name:tr'), get('name:en'), get('name:latin'), get('name')],
};

export function localizeStyle(style: StyleSpecification, locale: Locale): StyleSpecification {
  return {
    ...style,
    layers: style.layers.map((layer) => {
      if (layer.type !== 'symbol') return layer;
      const field = layer.layout?.['text-field'];
      if (field === undefined || !JSON.stringify(field).includes('name')) return layer;
      return { ...layer, layout: { ...layer.layout, 'text-field': LABELS[locale] } };
    }),
  };
}
