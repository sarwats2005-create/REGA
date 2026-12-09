import type { ExpressionSpecification, StyleSpecification } from 'maplibre-gl';
import type { Locale } from '@/i18n/routing';
import { cleanEnv } from '@/lib/env';

// Map look. With a MapTiler key (NEXT_PUBLIC_MAPTILER_KEY) we use MapTiler; without one we use
// OpenFreeMap (free, no key), so the maps work from day one. Never Google Maps.

export function mapStyleUrl(): string {
  const key = cleanEnv(process.env.NEXT_PUBLIC_MAPTILER_KEY);
  return key
    ? `https://api.maptiler.com/maps/streets-v2/style.json?key=${encodeURIComponent(key)}`
    : 'https://tiles.openfreemap.org/styles/liberty';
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
