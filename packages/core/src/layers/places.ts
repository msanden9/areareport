// Food, Daily needs and Parking: one POI fetch, three scores.
import type { Layer, LatLng, LayerItem, LayerResult, ReportContext, GeoJSON } from '../types';
import { getPois, walkOutline, FOOD_CATS, type Poi, type PoiCat } from '../pois';
import { foodScore, dailyScore, parkingScore, linear } from '../score';
import { point, fc } from '../geo';
import { empty, failed, OSM_SOURCE, FOSSGIS_SOURCE, plural } from './common';

const CAT_LABEL: Record<PoiCat, string> = {
  restaurant: 'Restaurant', fast_food: 'Quick bite', cafe: 'Café', grocery: 'Grocery', convenience: 'Convenience store',
  pharmacy: 'Pharmacy', park: 'Park', transit: 'Transit stop', parking: 'Parking',
};

/** Score-scale value for a walk time inside the radius (0 min → 100, radius → 0). */
const nearValue = (min: number, radius: number) => linear(min, { best: 1, worst: Math.max(radius, 5) });

function toItem(p: Poi): LayerItem {
  const kind = p.sub ? `${p.cat}:${p.sub}` : p.cat;
  const detail = p.cat === 'parking' ? (p.sub === 'garage' ? 'Garage' : 'Surface lot')
    : p.sub && FOOD_CATS.includes(p.cat) ? `${CAT_LABEL[p.cat]} · ${p.sub.replace(/_/g, ' ')}` : CAT_LABEL[p.cat];
  return { id: p.id, name: p.name, kind, lat: p.lat, lng: p.lng, minutes: p.minutes, detail, estimated: p.estimated };
}

function features(ps: Poi[], radius: number, extra: GeoJSON.Feature[] = []): GeoJSON.FeatureCollection {
  return fc([
    ...extra,
    ...ps.map(p => point(p, { name: p.name, cat: p.cat, minutes: p.minutes, weight: 1, value: nearValue(p.minutes, radius) })),
  ]);
}

const sources = (routed: boolean) => routed ? [OSM_SOURCE, FOSSGIS_SOURCE] : [OSM_SOURCE];
const estNote = (routed: boolean) => routed ? undefined : 'Walk routing was unavailable, so times are estimated from distance.';

export async function foodResult(at: LatLng, ctx: ReportContext): Promise<LayerResult> {
  try {
    const [{ pois, routed }, outline] = await Promise.all([getPois(at, ctx.signal), walkOutline(at, ctx.radiusMin, ctx.signal)]);
    const food = pois.filter(p => FOOD_CATS.includes(p.cat));
    const near = food.filter(p => p.minutes <= ctx.radiusMin);
    const sit = near.filter(p => p.cat === 'restaurant');
    const cuisines = new Set(near.map(p => p.sub).filter(Boolean));
    const score = foodScore(sit.length, cuisines.size);
    const nearest = food[0];
    const verdict = near.length
      ? `${plural(sit.length, 'restaurant')} within ${ctx.radiusMin} min · ${plural(cuisines.size, 'cuisine')} · nearest ${nearest.minutes} min`
      : `Nothing to eat within ${ctx.radiusMin} min${nearest ? ` · nearest ${nearest.minutes} min` : ''}`;
    return empty('food', {
      subScore: score, verdict, render: 'heat', polarity: 'more-better',
      geojson: features(near, ctx.radiusMin, [outline]), items: near.map(toItem),
      sources: sources(routed), note: estNote(routed),
      extra: { cafes: near.filter(p => p.cat === 'cafe').length, quick: near.filter(p => p.cat === 'fast_food').length },
    });
  } catch (e) { return failed('food', e); }
}

const DAILY: { cat: PoiCat; label: string }[] = [
  { cat: 'grocery', label: 'Grocery' }, { cat: 'pharmacy', label: 'pharmacy' }, { cat: 'transit', label: 'transit' }, { cat: 'park', label: 'park' },
];

export async function dailyResult(at: LatLng, ctx: ReportContext): Promise<LayerResult> {
  try {
    const [{ pois, routed }, outline] = await Promise.all([getPois(at, ctx.signal), walkOutline(at, ctx.radiusMin, ctx.signal)]);
    const nearestOf = DAILY.map(d => ({ ...d, poi: pois.find(p => p.cat === d.cat) }));
    const parts = nearestOf.map(d => d.poi ? dailyScore(d.poi.minutes) : 0);
    const score = Math.round(parts.reduce((a, b) => a + b, 0) / parts.length);
    const verdict = nearestOf.map(d => `${d.label} ${d.poi ? `${d.poi.minutes} min` : '30+ min'}`).join(' · ');
    const dailyCats: PoiCat[] = ['grocery', 'convenience', 'pharmacy', 'park', 'transit'];
    const near = pois.filter(p => dailyCats.includes(p.cat) && p.minutes <= ctx.radiusMin);
    const pinned = nearestOf.map(d => d.poi).filter((p): p is Poi => !!p);
    const items = [...pinned.map(p => ({ ...toItem(p), detail: `Nearest ${CAT_LABEL[p.cat].toLowerCase()}` })),
      ...near.filter(p => !pinned.includes(p)).map(toItem)];
    return empty('daily', {
      subScore: score, verdict, render: 'heat', polarity: 'more-better',
      geojson: features([...new Set([...pinned, ...near])], ctx.radiusMin, [outline]), items,
      sources: sources(routed), note: estNote(routed),
      extra: { nearest: Object.fromEntries(nearestOf.map(d => [d.cat, d.poi ? d.poi.minutes : null])) },
    });
  } catch (e) { return failed('daily', e); }
}

export async function parkingResult(at: LatLng, ctx: ReportContext): Promise<LayerResult> {
  try {
    const [{ pois, routed }, outline] = await Promise.all([getPois(at, ctx.signal), walkOutline(at, ctx.radiusMin, ctx.signal)]);
    const lots = pois.filter(p => p.cat === 'parking');
    const near = lots.filter(p => p.minutes <= ctx.radiusMin);
    const nearest = lots[0];
    const score = nearest ? parkingScore(nearest.minutes) : 0;
    const garages = near.filter(p => p.sub === 'garage').length;
    const verdict = nearest
      ? `Nearest ${nearest.sub === 'garage' ? 'garage' : 'lot'} ${nearest.minutes} min · ${plural(near.length, 'garage or lot', 'garages and lots')} within ${ctx.radiusMin} min`
      : 'No public garages or lots within a 30-min walk';
    return empty('parking', {
      subScore: score, verdict, render: 'points', polarity: 'more-better',
      geojson: features(near.length ? near : lots.slice(0, 5), ctx.radiusMin, [outline]), items: near.map(toItem),
      sources: sources(routed), note: 'Garages and lots from OpenStreetMap only — no meters, street sweeping or permits yet.',
      extra: { garages, lots: near.length - garages },
    });
  } catch (e) { return failed('parking', e); }
}

export const foodLayer: Layer = { id: 'food', label: 'Food', fetch: foodResult };
export const dailyLayer: Layer = { id: 'daily', label: 'Daily needs', fetch: dailyResult };
export const parkingLayer: Layer = { id: 'parking', label: 'Parking', fetch: parkingResult };
