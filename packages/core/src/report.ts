import type { Layer, LayerId, LayerResult, LatLng, Report, ReportContext } from './types';
import { commuteLayer } from './layers/commute';
import { foodLayer, dailyLayer, parkingLayer } from './layers/places';
import { crimeLayer } from './layers/crime';
import { noiseLayer } from './layers/noise';
import { failed } from './layers/common';
import { overallScore } from './score';

/** Chip order (PLAN.md): Commute · Food · Daily needs · Crime · Noise · Parking. */
export const LAYERS: Layer[] = [commuteLayer, foodLayer, dailyLayer, crimeLayer, noiseLayer, parkingLayer];
export const LAYER_IDS: LayerId[] = LAYERS.map(l => l.id);
export const LAYER_LABEL: Record<LayerId, string> = Object.fromEntries(LAYERS.map(l => [l.id, l.label])) as Record<LayerId, string>;
export const RADIUS_LAYERS: LayerId[] = ['food', 'daily', 'parking'];

export async function runLayer(id: LayerId, at: LatLng, ctx: ReportContext): Promise<LayerResult> {
  const layer = LAYERS.find(l => l.id === id)!;
  try { return await layer.fetch(at, ctx); } catch (e) { return failed(id, e); }
}

/** Runs every layer in parallel; `onLayer` fires as each finishes. Never rejects. */
export async function buildReport(at: LatLng, address: string, ctx: ReportContext, onLayer?: (r: LayerResult) => void): Promise<Report> {
  const layers: Partial<Record<LayerId, LayerResult>> = {};
  await Promise.all(LAYER_IDS.map(async id => {
    const r = await runLayer(id, at, ctx);
    layers[id] = r;
    onLayer?.(r);
  }));
  return { at, address, layers, overall: overallScore(layers, LAYER_IDS).overall };
}
