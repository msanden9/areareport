// BTS 2020 transportation noise (road + rail + aviation), Esri-hosted ImageServer. Values are dB (LAeq 24 h);
// pixels below 45 dB are no-data (quiet). Pre-built grid inside the Boston box; live outside.
import { config } from '../config';
import { fetchCached, limiters, DAY } from '../http';
import { degSpan } from '../geo';
import type { LatLng } from '../types';

export const NOISE_SERVICE = 'https://tiledimageservices.arcgis.com/P3ePLMYs2RVChkJx/arcgis/rest/services/USA_Transportation_Noise___Rail_Road_and_Aviation_2020/ImageServer';
export const QUIET_DB = 45;

/** A regular lat/lng grid of dB values (0 = no data / below 45 dB). Row 0 is the north edge. */
export interface NoiseGrid {
  south: number; west: number; north: number; east: number; rows: number; cols: number;
  /** base64 of a Uint8Array rows*cols, row-major from north-west */
  data?: string;
  values?: ArrayLike<number>;
}

export function decodeGridValues(g: NoiseGrid): Uint8Array {
  if (g.values) return Uint8Array.from(g.values as ArrayLike<number>);
  const s = g.data ?? '';
  const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  const out = new Uint8Array(Math.floor(s.replace(/=+$/, '').length * 3 / 4));
  let buf = 0, bits = 0, k = 0;
  for (const ch of s) {
    if (ch === '=') break;
    buf = (buf << 6) | A.indexOf(ch); bits += 6;
    if (bits >= 8) { bits -= 8; out[k++] = (buf >> bits) & 255; }
  }
  return out;
}

export function gridValueAt(g: NoiseGrid, vals: Uint8Array, p: LatLng): number | null {
  if (p.lat < g.south || p.lat > g.north || p.lng < g.west || p.lng > g.east) return null;
  const r = Math.min(g.rows - 1, Math.floor((g.north - p.lat) / (g.north - g.south) * g.rows));
  const c = Math.min(g.cols - 1, Math.floor((p.lng - g.west) / (g.east - g.west) * g.cols));
  return vals[r * g.cols + c];
}

/** Live grid around a point via ImageServer getSamples (one call, n×n points). */
export async function sampleGrid(at: LatLng, halfMeters: number, n: number, signal?: AbortSignal): Promise<NoiseGrid> {
  const { dLat, dLng } = degSpan(halfMeters, at.lat);
  const south = at.lat - dLat, north = at.lat + dLat, west = at.lng - dLng, east = at.lng + dLng;
  const points: number[][] = [];
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
    points.push([west + (c + 0.5) * (east - west) / n, north - (r + 0.5) * (north - south) / n]);
  }
  const geometry = JSON.stringify({ points, spatialReference: { wkid: 4326 } });
  const body = `geometry=${encodeURIComponent(geometry)}&geometryType=esriGeometryMultipoint&returnFirstValueOnly=true&outFields=&f=json`;
  const json = await fetchCached<{ samples?: Array<{ locationId: number; value: string }>; error?: { message: string } }>(
    `${NOISE_SERVICE}/getSamples`, {
      limiter: limiters.open, ttlMs: 30 * DAY, signal, timeoutMs: 30000,
      init: { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' } },
    });
  if (!json.samples) throw new Error(json.error?.message ?? 'noise getSamples failed');
  const values = new Uint8Array(n * n);
  for (const s of json.samples) {
    const v = parseFloat(s.value);
    values[s.locationId] = Number.isFinite(v) && v >= QUIET_DB ? Math.min(255, Math.round(v)) : 0;
  }
  return { south, west, north, east, rows: n, cols: n, values };
}

interface TileInfo { rows: number; cols: number; origin: { x: number; y: number }; lods: { level: number; resolution: number }[] }

/** Fallback: decode the one LERC tile at z11 under the point (needs config.decodeLerc). */
export async function tileGrid(at: LatLng, signal?: AbortSignal): Promise<NoiseGrid> {
  if (!config.decodeLerc) throw new Error('no LERC decoder');
  const info = await fetchCached<{ tileInfo: TileInfo }>(`${NOISE_SERVICE}?f=json`, { ttlMs: 30 * DAY, signal });
  const ti = info.tileInfo;
  const lod = ti.lods.find(l => l.level === 11) ?? ti.lods[Math.min(11, ti.lods.length - 1)];
  const x = at.lng * 20037508.34 / 180;
  const y = Math.log(Math.tan((90 + at.lat) * Math.PI / 360)) * 6378137;
  const span = ti.cols * lod.resolution;
  const col = Math.floor((x - ti.origin.x) / span), row = Math.floor((ti.origin.y - y) / span);
  const buf = await fetchCached<ArrayBuffer>(`${NOISE_SERVICE}/tile/${lod.level}/${row}/${col}`, { as: 'arrayBuffer', signal, timeoutMs: 30000 });
  const px = await config.decodeLerc(buf);
  const x0 = ti.origin.x + col * span, y0 = ti.origin.y - row * span;
  const toLng = (mx: number) => mx * 180 / 20037508.34;
  const toLat = (my: number) => (2 * Math.atan(Math.exp(my / 6378137)) - Math.PI / 2) * 180 / Math.PI;
  const values = new Uint8Array(px.width * px.height);
  for (let i = 0; i < values.length; i++) {
    const v = px.pixels[i];
    values[i] = (!px.mask || px.mask[i]) && v >= QUIET_DB ? Math.min(255, Math.round(v)) : 0;
  }
  // Mercator rows are not linear in latitude, but over one z11 tile (~13 km) the error is < 1 pixel.
  return { north: toLat(y0), south: toLat(y0 - span), west: toLng(x0), east: toLng(x0 + span), rows: px.height, cols: px.width, values };
}
