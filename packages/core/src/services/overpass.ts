// Overpass with mirrors (overpass-api.de was flaky on 2026-11-28). Used outside the pre-built box.
import { fetchCached, limiters, DAY } from '../http';

export const OVERPASS_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
];

export interface OsmElement {
  type: 'node' | 'way' | 'relation'; id: number;
  lat?: number; lon?: number; center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

export async function overpass(query: string, signal?: AbortSignal): Promise<OsmElement[]> {
  let lastErr: unknown;
  for (const url of OVERPASS_MIRRORS) {
    try {
      const json = await fetchCached<{ elements: OsmElement[] }>(url, {
        limiter: limiters.overpass, ttlMs: 7 * DAY, signal, timeoutMs: 45000,
        init: { method: 'POST', body: 'data=' + encodeURIComponent(query), headers: { 'Content-Type': 'application/x-www-form-urlencoded' } },
      });
      return json.elements ?? [];
    } catch (e) {
      if (signal?.aborted) throw e;
      lastErr = e;
    }
  }
  throw lastErr ?? new Error('Overpass failed');
}
