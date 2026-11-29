import type { LatLng, GeoJSON } from './types';

const R = 6371000;
const toRad = (d: number) => d * Math.PI / 180;

export function haversine(a: LatLng, b: LatLng): number {
  const dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(Math.min(1, h)));
}

/** Pre-built data box (PLAN.md). */
export const BOSTON_BBOX = { south: 42.28, west: -71.2, north: 42.42, east: -70.99 };

export function inBbox(p: LatLng, b = BOSTON_BBOX): boolean {
  return p.lat >= b.south && p.lat <= b.north && p.lng >= b.west && p.lng <= b.east;
}

/** Degrees of latitude / longitude spanning `meters` at `lat`. */
export function degSpan(meters: number, lat: number): { dLat: number; dLng: number } {
  const dLat = meters / 111_320;
  return { dLat, dLng: meters / (111_320 * Math.cos(toRad(lat))) };
}

export const WALK_M_PER_MIN = 80;        // 4.8 km/h
export const DETOUR = 1.25;              // street network vs straight line

/** Walk minutes estimated from a straight line (used when routing is unavailable). */
export function estWalkMin(meters: number): number {
  return Math.max(1, Math.round(meters * DETOUR / WALK_M_PER_MIN));
}

export function circlePolygon(c: LatLng, meters: number, steps = 64): GeoJSON.Feature {
  const { dLat, dLng } = degSpan(meters, c.lat);
  const ring: number[][] = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    ring.push([c.lng + dLng * Math.cos(a), c.lat + dLat * Math.sin(a)]);
  }
  return { type: 'Feature', geometry: { type: 'Polygon', coordinates: [ring] }, properties: {} };
}

/** Ray-casting point in ring ([lng, lat] pairs). */
export function pointInRing(pt: number[], ring: number[][]): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > pt[1]) !== (yj > pt[1]) && pt[0] < ((xj - xi) * (pt[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function point(p: LatLng, properties: Record<string, unknown>): GeoJSON.Feature {
  return { type: 'Feature', geometry: { type: 'Point', coordinates: [p.lng, p.lat] }, properties };
}

export const fc = (features: GeoJSON.Feature[]): GeoJSON.FeatureCollection => ({ type: 'FeatureCollection', features });

export const roundKey = (p: LatLng, d = 5) => `${p.lat.toFixed(d)},${p.lng.toFixed(d)}`;
