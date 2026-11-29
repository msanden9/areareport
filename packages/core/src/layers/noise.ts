// Noise: modeled road + rail + aviation dB (BTS 2020). Pre-built grid in the Boston box, live elsewhere.
import type { Layer, LatLng, LayerResult, ReportContext, GeoJSON } from '../types';
import { decodeGridValues, gridValueAt, sampleGrid, tileGrid, QUIET_DB, type NoiseGrid } from '../services/noise';
import { loadPrebuilt } from '../data';
import { noiseScore } from '../score';
import { inBbox, degSpan, fc } from '../geo';
import { empty, failed } from './common';

const VIEW_M = 1200;
const MAX_CELLS_PER_SIDE = 48;

export function describeDb(db: number): string {
  if (db < 50) return 'quiet';
  if (db < 55) return 'light background noise';
  if (db < 60) return 'moderate traffic noise';
  if (db < 65) return 'busy-street level';
  if (db < 70) return 'loud';
  return 'very loud';
}

let prebuilt: Promise<{ g: NoiseGrid; v: Uint8Array } | null> | null = null;
function prebuiltGrid() {
  prebuilt ??= loadPrebuilt<NoiseGrid>('noise-grid').then(g => (g && g.rows ? { g, v: decodeGridValues(g) } : null));
  return prebuilt;
}

async function gridFor(at: LatLng, signal?: AbortSignal): Promise<{ g: NoiseGrid; v: Uint8Array }> {
  if (inBbox(at)) {
    const pre = await prebuiltGrid();
    if (pre) return pre;
  }
  // The hosted tiled service rejects getSamples ("Invalid URL", checked 2026-11-29), so decode the LERC tile;
  // getSamples stays as a fallback for runtimes without a LERC decoder in case Esri enables it.
  try {
    const g = await tileGrid(at, signal);
    return { g, v: decodeGridValues(g) };
  } catch (e) {
    if (signal?.aborted) throw e;
    const g = await sampleGrid(at, VIEW_M, 25, signal);
    return { g, v: decodeGridValues(g) };
  }
}

/** Squares (coarsened so the view stays ≤ 48×48 cells) around the point, each with `db` and `value`. */
export function gridCells(g: NoiseGrid, v: Uint8Array, at: LatLng, meters = VIEW_M): GeoJSON.Feature[] {
  const { dLat, dLng } = degSpan(meters, at.lat);
  const cellLat = (g.north - g.south) / g.rows, cellLng = (g.east - g.west) / g.cols;
  const r0 = Math.max(0, Math.floor((g.north - (at.lat + dLat)) / cellLat)), r1 = Math.min(g.rows - 1, Math.ceil((g.north - (at.lat - dLat)) / cellLat));
  const c0 = Math.max(0, Math.floor((at.lng - dLng - g.west) / cellLng)), c1 = Math.min(g.cols - 1, Math.ceil((at.lng + dLng - g.west) / cellLng));
  const step = Math.max(1, Math.ceil(Math.max(r1 - r0 + 1, c1 - c0 + 1) / MAX_CELLS_PER_SIDE));
  const out: GeoJSON.Feature[] = [];
  for (let r = r0; r <= r1; r += step) for (let c = c0; c <= c1; c += step) {
    let max = 0;
    for (let rr = r; rr < Math.min(r + step, g.rows); rr++) for (let cc = c; cc < Math.min(c + step, g.cols); cc++) max = Math.max(max, v[rr * g.cols + cc]);
    if (max <= QUIET_DB) continue;   // 45 dB is the model floor (background)
    const n = g.north - r * cellLat, s = g.north - Math.min(r + step, g.rows) * cellLat;
    const w = g.west + c * cellLng, e = g.west + Math.min(c + step, g.cols) * cellLng;
    out.push({ type: 'Feature', geometry: { type: 'Polygon', coordinates: [[[w, n], [e, n], [e, s], [w, s], [w, n]]] }, properties: { db: max, value: noiseScore(max) } });
  }
  return out;
}

export async function noiseResult(at: LatLng, ctx: ReportContext): Promise<LayerResult> {
  try {
    const { g, v } = await gridFor(at, ctx.signal);
    const raw = gridValueAt(g, v, at);
    if (raw == null) throw new Error('point outside noise grid');
    // Max of the 3×3 neighbourhood: the address sits on a street, and the model is 30 m.
    const { dLat, dLng } = degSpan(40, at.lat);
    let db = raw;
    for (const dy of [-dLat, 0, dLat]) for (const dx of [-dLng, 0, dLng]) db = Math.max(db, gridValueAt(g, v, { lat: at.lat + dy, lng: at.lng + dx }) ?? 0);
    const quiet = db <= QUIET_DB;
    const shown = quiet ? QUIET_DB : db;
    return empty('noise', {
      subScore: noiseScore(shown),
      verdict: quiet ? '45 dB or less — quiet for a city' : `About ${db} dB · ${describeDb(db)}`,
      render: 'fill', geojson: fc(gridCells(g, v, at)), items: [],
      sources: ['Noise: U.S. DOT BTS National Transportation Noise Map 2020 (road, rail, aviation), via Esri'],
      note: 'BTS models 24-hour average noise from roads, rail and aircraft for trends, not exact levels. Uncolored areas are below 45 dB.',
      extra: { db: quiet ? null : db },
    });
  } catch (e) { return failed('noise', e); }
}

export const noiseLayer: Layer = { id: 'noise', label: 'Noise', fetch: noiseResult };
