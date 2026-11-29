// Points of interest for Food, Daily needs and Parking, with walk times from the address.
import { loadPrebuilt, type PrebuiltPois } from './data';
import { overpass, type OsmElement } from './services/overpass';
import { matrix, isochrone } from './services/valhalla';
import { haversine, inBbox, estWalkMin, roundKey, circlePolygon, WALK_M_PER_MIN, DETOUR } from './geo';
import type { GeoJSON, LatLng } from './types';

export type PoiCat = 'restaurant' | 'fast_food' | 'cafe' | 'grocery' | 'convenience' | 'pharmacy' | 'park' | 'transit' | 'parking';
export interface Poi extends LatLng { id: string; cat: PoiCat; name: string; sub?: string; meters: number; minutes: number; estimated: boolean }

export const POI_RADIUS_M = 2600;   // covers a 30-minute walk
export const FOOD_CATS: PoiCat[] = ['restaurant', 'fast_food', 'cafe'];

export function classify(tags: Record<string, string>): { cat: PoiCat; sub?: string } | null {
  const a = tags.amenity, s = tags.shop;
  if (a === 'restaurant' || a === 'fast_food' || a === 'cafe') return { cat: a, sub: tags.cuisine?.split(';')[0]?.trim().toLowerCase() };
  if (a === 'pharmacy' || s === 'chemist') return { cat: 'pharmacy' };
  if (s === 'supermarket' || s === 'grocery' || s === 'greengrocer') return { cat: 'grocery', sub: s };
  if (s === 'convenience') return { cat: 'convenience' };
  if (tags.leisure === 'park') return { cat: 'park' };
  if (tags.highway === 'bus_stop') return { cat: 'transit', sub: 'bus' };
  if (tags.railway === 'station' || tags.railway === 'halt' || tags.railway === 'tram_stop') return { cat: 'transit', sub: tags.station ?? 'rail' };
  if (a === 'parking') {
    if (tags.access === 'private' || tags.access === 'no') return null;
    const p = tags.parking ?? 'surface';
    if (!['surface', 'multi-storey', 'underground', 'rooftop'].includes(p)) return null;
    return { cat: 'parking', sub: p === 'surface' ? 'lot' : 'garage' };
  }
  return null;
}

export function overpassQuery(at: LatLng, r = POI_RADIUS_M): string {
  const a = `around:${r},${at.lat.toFixed(5)},${at.lng.toFixed(5)}`;
  return `[out:json][timeout:40];(` +
    `nwr(${a})[amenity~"^(restaurant|fast_food|cafe|pharmacy|parking)$"];` +
    `nwr(${a})[shop~"^(supermarket|grocery|greengrocer|convenience|chemist)$"];` +
    `nwr(${a})[leisure=park];node(${a})[highway=bus_stop];nwr(${a})[railway~"^(station|halt|tram_stop)$"];` +
    `);out center tags qt;`;
}

function fromOsm(els: OsmElement[]): Omit<Poi, 'meters' | 'minutes' | 'estimated'>[] {
  const out: Omit<Poi, 'meters' | 'minutes' | 'estimated'>[] = [];
  for (const e of els) {
    const lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon;
    if (lat == null || lng == null || !e.tags) continue;
    const c = classify(e.tags);
    if (!c) continue;
    const fallbackName = c.cat === 'parking' ? (c.sub === 'garage' ? 'Parking garage' : 'Parking lot') : c.cat === 'park' ? 'Park' : c.cat === 'transit' ? 'Stop' : '';
    const name = e.tags.name ?? e.tags.brand ?? fallbackName;
    if (!name) continue;
    out.push({ id: `${e.type[0]}${e.id}`, lat, lng, cat: c.cat, sub: c.sub, name });
  }
  return out;
}

async function rawPois(at: LatLng, signal?: AbortSignal): Promise<Omit<Poi, 'meters' | 'minutes' | 'estimated'>[]> {
  if (inBbox(at)) {
    const pre = await loadPrebuilt<PrebuiltPois>('pois');
    if (pre?.rows?.length) {
      return pre.rows.map((r, i) => ({ id: `b${i}`, lat: r[0], lng: r[1], cat: pre.cats[r[2]] as PoiCat, name: r[3], sub: r[4] || undefined }));
    }
  }
  return fromOsm(await overpass(overpassQuery(at), signal));
}

/** How many of each category get routed walk times (the rest are estimated from distance). */
const ROUTED: Partial<Record<PoiCat, number>> = { restaurant: 30, fast_food: 8, cafe: 8, grocery: 5, convenience: 2, pharmacy: 4, park: 5, transit: 5, parking: 8 };

const memo = new Map<string, Promise<{ pois: Poi[]; routed: boolean }>>();

/** Every POI within POI_RADIUS_M, nearest first, with walk minutes (routed for the nearest few per category). */
export function getPois(at: LatLng, signal?: AbortSignal): Promise<{ pois: Poi[]; routed: boolean }> {
  const key = roundKey(at, 5);
  let p = memo.get(key);
  if (!p) {
    p = (async () => {
      const raw = await rawPois(at, signal);
      const pois: Poi[] = [];
      for (const r of raw) {
        const meters = haversine(at, r);
        if (meters > POI_RADIUS_M) continue;
        pois.push({ ...r, meters, minutes: estWalkMin(meters), estimated: true });
      }
      pois.sort((a, b) => a.meters - b.meters);
      const counts: Partial<Record<PoiCat, number>> = {};
      const targets = pois.filter(q => {
        const n = (counts[q.cat] ?? 0);
        if (n >= (ROUTED[q.cat] ?? 0)) return false;
        counts[q.cat] = n + 1; return true;
      });
      let routed = false;
      if (targets.length) {
        try {
          const mins = await matrix(at, targets, 'walk', signal);
          targets.forEach((t, i) => { const m = mins[i]; if (m != null) { t.minutes = m; t.estimated = false; } });
          routed = true;
        } catch (e) {
          if (signal?.aborted) throw e;
        }
      }
      pois.sort((a, b) => a.minutes - b.minutes || a.meters - b.meters);
      return { pois, routed };
    })();
    p.catch(() => memo.delete(key));
    memo.set(key, p);
  }
  return p;
}

const outlineMemo = new Map<string, Promise<GeoJSON.Feature>>();

/** The walk-time outline for the radius slider: a Valhalla walk isochrone, or a circle if routing fails. */
export function walkOutline(at: LatLng, minutes: number, signal?: AbortSignal): Promise<GeoJSON.Feature> {
  const key = `${roundKey(at, 5)}:${minutes}`;
  let p = outlineMemo.get(key);
  if (!p) {
    p = isochrone(at, 'walk', [minutes], signal)
      .then(fs => {
        const f = fs[0];
        if (!f) throw new Error('no isochrone');
        return { ...f, properties: { role: 'radius', minutes, routed: true } };
      })
      .catch(() => {
        outlineMemo.delete(key);
        const f = circlePolygon(at, (minutes * WALK_M_PER_MIN) / DETOUR);
        return { ...f, properties: { role: 'radius', minutes, routed: false } };
      });
    outlineMemo.set(key, p);
  }
  return p;
}

export function resetPoiMemo(): void { memo.clear(); outlineMemo.clear(); }
