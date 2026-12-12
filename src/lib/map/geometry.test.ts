import { test } from 'node:test';
import assert from 'node:assert/strict';
import type { StyleSpecification } from 'maplibre-gl';
import { distanceKm } from '../driver/geo';
import { circleRing } from './geometry';
import { carryOwnLayers } from './style';

const ERBIL = { lat: 36.19, lng: 44.01 };

test('accuracy circle: closed ring, every point at the radius', () => {
  const ring = circleRing(ERBIL, 40);
  assert.equal(ring.length, 49);
  assert.deepEqual(ring[0], ring[48]);
  for (const [lng, lat] of ring) {
    assert.ok(Math.abs(distanceKm(ERBIL, { lat, lng }) * 1000 - 40) < 0.5);
  }
});

test('accuracy circle: a negative radius is a point', () => {
  for (const [lng, lat] of circleRing(ERBIL, -5, 8)) {
    assert.ok(Math.abs(lat - ERBIL.lat) < 1e-9 && Math.abs(lng - ERBIL.lng) < 1e-9);
  }
});

const style = (sources: StyleSpecification['sources'], layers: StyleSpecification['layers']): StyleSpecification => ({
  version: 8,
  sources,
  layers,
});

test('changing the map look keeps our own lines, drops layers whose source is gone', () => {
  const previous = style(
    {
      tiles: { type: 'vector', url: 'x' },
      'rega-route-line': { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    },
    [
      { id: 'roads', type: 'line', source: 'tiles', 'source-layer': 'road' },
      { id: 'rega-route-line', type: 'line', source: 'rega-route-line' },
      { id: 'rega-buildings-3d', type: 'fill-extrusion', source: 'tiles', 'source-layer': 'building' },
    ],
  );
  const satellite = style({ photo: { type: 'raster', url: 'y' } }, [{ id: 'photo', type: 'raster', source: 'photo' }]);
  const out = carryOwnLayers(previous, satellite);
  assert.deepEqual(
    out.layers.map((l) => l.id),
    ['photo', 'rega-route-line'],
  );
  assert.ok('rega-route-line' in out.sources);
  assert.ok(!('tiles' in out.sources));
  assert.equal(carryOwnLayers(undefined, satellite), satellite);
});
