import type { LatLng } from './cities';

const EARTH_M = 6_371_000;

/**
 * A circle of `radiusM` metres round `center`, as a closed GeoJSON ring of [lng, lat] points.
 * Used for the light-blue "how sure is the GPS" circle round the my-location dot.
 */
export function circleRing(center: LatLng, radiusM: number, steps = 48): [number, number][] {
  const lat = (center.lat * Math.PI) / 180;
  const lng = (center.lng * Math.PI) / 180;
  const d = Math.max(0, radiusM) / EARTH_M;
  const ring: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const bearing = (2 * Math.PI * (i % steps)) / steps;
    const pLat = Math.asin(Math.sin(lat) * Math.cos(d) + Math.cos(lat) * Math.sin(d) * Math.cos(bearing));
    const pLng = lng + Math.atan2(Math.sin(bearing) * Math.sin(d) * Math.cos(lat), Math.cos(d) - Math.sin(lat) * Math.sin(pLat));
    ring.push([(pLng * 180) / Math.PI, (pLat * 180) / Math.PI]);
  }
  return ring;
}
