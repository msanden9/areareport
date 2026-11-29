// Valhalla on FOSSGIS (valhalla1.openstreetmap.de): isochrones and time matrices. ≤1 req/s, cached.
import { fetchCached, limiters, DAY } from '../http';
import type { GeoJSON, LatLng, TravelMode } from '../types';

export const VALHALLA = 'https://valhalla1.openstreetmap.de';
export const COSTING: Record<TravelMode, string> = { walk: 'pedestrian', bike: 'bicycle', drive: 'auto' };
const MAX_CONTOURS = 4;   // public server limit
const MATRIX_CHUNK = 50;

const r6 = (n: number) => Math.round(n * 1e6) / 1e6;

/** Isochrone polygons, one feature per minute value (largest first), property `minutes`. */
export async function isochrone(at: LatLng, mode: TravelMode, minutes: number[], signal?: AbortSignal): Promise<GeoJSON.Feature[]> {
  const sorted = [...minutes].sort((a, b) => a - b);
  const chunks: number[][] = [];
  for (let i = 0; i < sorted.length; i += MAX_CONTOURS) chunks.push(sorted.slice(i, i + MAX_CONTOURS));
  const out: GeoJSON.Feature[] = [];
  for (const chunk of chunks) {
    const body = {
      locations: [{ lat: r6(at.lat), lon: r6(at.lng) }], costing: COSTING[mode],
      contours: chunk.map(time => ({ time })), polygons: true, denoise: 0.3, generalize: 25,
    };
    const url = `${VALHALLA}/isochrone?json=${encodeURIComponent(JSON.stringify(body))}`;
    const json = await fetchCached<GeoJSON.FeatureCollection>(url, { limiter: limiters.fossgis, ttlMs: 7 * DAY, signal, timeoutMs: 30000 });
    for (const f of json.features ?? []) {
      if (!/Polygon/.test(f.geometry?.type ?? '')) continue;
      const m = Number(f.properties?.contour ?? f.properties?.time);
      out.push({ type: 'Feature', geometry: f.geometry, properties: { minutes: m } });
    }
  }
  return out.sort((a, b) => Number(b.properties!.minutes) - Number(a.properties!.minutes));
}

interface MatrixCell { time?: number | null; distance?: number | null }

/** Minutes from `from` to each target (null when unreachable). Chunked to stay inside public limits. */
export async function matrix(from: LatLng, targets: LatLng[], mode: TravelMode, signal?: AbortSignal): Promise<(number | null)[]> {
  const out: (number | null)[] = [];
  for (let i = 0; i < targets.length; i += MATRIX_CHUNK) {
    const chunk = targets.slice(i, i + MATRIX_CHUNK);
    const body = {
      sources: [{ lat: r6(from.lat), lon: r6(from.lng) }],
      targets: chunk.map(t => ({ lat: r6(t.lat), lon: r6(t.lng) })),
      costing: COSTING[mode],
    };
    const url = `${VALHALLA}/sources_to_targets?json=${encodeURIComponent(JSON.stringify(body))}`;
    const json = await fetchCached<{ sources_to_targets: MatrixCell[][] | { durations?: (number | null)[][] } }>(url, {
      limiter: limiters.fossgis, ttlMs: 7 * DAY, signal, timeoutMs: 30000,
    });
    const s2t = json.sources_to_targets as unknown;
    if (Array.isArray(s2t)) {
      const row = (s2t[0] ?? []) as MatrixCell[];
      for (let k = 0; k < chunk.length; k++) {
        const t = row[k]?.time;
        out.push(typeof t === 'number' ? Math.max(1, Math.round(t / 60)) : null);
      }
    } else {
      const row = (s2t as { durations?: (number | null)[][] })?.durations?.[0] ?? [];
      for (let k = 0; k < chunk.length; k++) {
        const t = row[k];
        out.push(typeof t === 'number' ? Math.max(1, Math.round(t / 60)) : null);
      }
    }
  }
  return out;
}
