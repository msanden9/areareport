import type { LayerId, LayerResult } from '../types';
import { thresholdNotes } from '../score';
import { fc } from '../geo';

export const OSM_SOURCE = '© OpenStreetMap contributors (ODbL)';
export const FOSSGIS_SOURCE = 'Routing: Valhalla on FOSSGIS servers';

export function empty(id: LayerId, over: Partial<LayerResult> = {}): LayerResult {
  return { id, available: true, subScore: null, verdict: '', thresholdNote: thresholdNotes[id], geojson: fc([]), items: [], ...over };
}

export function unavailable(id: LayerId, verdict: string, over: Partial<LayerResult> = {}): LayerResult {
  return empty(id, { available: false, verdict, ...over });
}

export function failed(id: LayerId, e: unknown): LayerResult {
  const msg = e instanceof Error ? e.message : String(e);
  return empty(id, { error: msg || 'failed', verdict: 'Couldn’t load' });
}

export const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`;
