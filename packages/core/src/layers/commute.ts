// Commute: travel-time bands from the primary place, times to every saved place, nearby MBTA stops and lines.
import type { Layer, LatLng, LayerItem, LayerResult, ReportContext, GeoJSON, Place, TravelMode } from '../types';
import { isochrone, matrix } from '../services/valhalla';
import { stopsNear, routesForStops, ROUTE_TYPE, type MbtaRoute } from '../services/mbta';
import { commuteScore } from '../score';
import { haversine, estWalkMin, pointInRing, point, fc } from '../geo';
import { empty, failed, unavailable, FOSSGIS_SOURCE, OSM_SOURCE } from './common';

export const COMMUTE_BANDS = [5, 10, 15, 20, 30, 45];
const MODE_WORD: Record<TravelMode, string> = { walk: 'walk', bike: 'bike', drive: 'drive' };
const MBTA_SOURCE = 'Transit: MBTA V3 API';

type Poly = number[][][];
const polysOf = (g: GeoJSON.Geometry): Poly[] => g.type === 'Polygon' ? [g.coordinates as Poly] : g.type === 'MultiPolygon' ? (g.coordinates as Poly[]) : [];

/** Turn nested contours into rings: each band gets the next-smaller band's outlines as holes. */
export function bandsToRings(features: GeoJSON.Feature[]): GeoJSON.Feature[] {
  const asc = [...features].sort((a, b) => Number(a.properties!.minutes) - Number(b.properties!.minutes));
  return asc.map((f, i) => {
    const polys = polysOf(f.geometry).map(p => p.map(r => r.slice()));
    if (i > 0) {
      for (const inner of polysOf(asc[i - 1].geometry)) {
        const ext = inner[0];
        if (!ext?.length) continue;
        const host = polys.find(p => pointInRing(ext[0], p[0]));
        if (host) host.push(ext);
      }
    }
    const minutes = Number(f.properties!.minutes);
    return {
      type: 'Feature', geometry: { type: 'MultiPolygon', coordinates: polys },
      properties: { minutes, value: commuteScore(minutes), band: `${i ? asc[i - 1].properties!.minutes : 0}–${minutes} min` },
    } as GeoJSON.Feature;
  }).reverse();
}

export function googleTransitUrl(from: LatLng, to: LatLng): string {
  return `https://www.google.com/maps/dir/?api=1&origin=${from.lat.toFixed(6)},${from.lng.toFixed(6)}&destination=${to.lat.toFixed(6)},${to.lng.toFixed(6)}&travelmode=transit`;
}

async function transit(at: LatLng, signal?: AbortSignal): Promise<{ items: LayerItem[]; lines: MbtaRoute[] } | null> {
  try {
    const stops = await stopsNear(at, 0.009, signal);
    const lines = await routesForStops(stops.map(s => s.id), signal).catch(() => [] as MbtaRoute[]);
    lines.sort((a, b) => a.type - b.type || a.name.localeCompare(b.name, undefined, { numeric: true }));
    const items: LayerItem[] = stops.map(s => ({
      id: `mbta:${s.id}`, name: s.name, kind: 'transit:stop', lat: s.lat, lng: s.lng,
      minutes: estWalkMin(haversine(at, s)), estimated: true, detail: s.vehicle != null ? ROUTE_TYPE[s.vehicle] ?? 'Stop' : 'Station',
    }));
    return { items, lines };
  } catch (e) {
    if (signal?.aborted) throw e;
    return null;
  }
}

export async function commuteResult(at: LatLng, ctx: ReportContext): Promise<LayerResult> {
  const places = ctx.places;
  const primary: Place | undefined = places.find(p => p.primary) ?? places[0];
  const transitP = transit(at, ctx.signal);
  if (!primary) {
    const t = await transitP;
    return unavailable('commute', 'Add your work or school to score the commute', {
      items: t?.items ?? [], extra: { needsPlace: true, lines: t?.lines ?? [] }, sources: t ? [MBTA_SOURCE] : [],
      geojson: fc((t?.items ?? []).map(s => point(s, { name: s.name, role: 'stop' }))),
    });
  }
  try {
    const [mins, bands, t] = await Promise.all([
      matrix(at, places, ctx.mode, ctx.signal),
      isochrone(primary, ctx.mode, COMMUTE_BANDS, ctx.signal),
      transitP,
    ]);
    const times = places.map((p, i) => ({ id: p.id, label: p.label, minutes: mins[i], primary: p.id === primary.id }));
    const pm = times.find(t => t.primary)!.minutes;
    if (pm == null) throw new Error(`No ${MODE_WORD[ctx.mode]} route to ${primary.label}`);
    const others = times.filter(x => !x.primary && x.minutes != null);
    const verdict = `${pm} min ${MODE_WORD[ctx.mode]} to ${primary.label}` + (others.length ? ` · ${others.map(o => `${o.label} ${o.minutes}`).join(', ')}` : '');
    const placeItems: LayerItem[] = places.map((p, i) => ({
      id: `place:${p.id}`, name: p.label, kind: p.id === primary.id ? 'place:primary' : 'place', lat: p.lat, lng: p.lng,
      minutes: mins[i] ?? undefined, detail: p.address,
    }));
    const geo = [
      ...bandsToRings(bands),
      ...places.map(p => point(p, { name: p.label, role: p.id === primary.id ? 'primary' : 'place' })),
      ...(t?.items ?? []).map(s => point(s, { name: s.name, role: 'stop' })),
    ];
    return empty('commute', {
      subScore: commuteScore(pm), verdict, render: 'fill',
      geojson: fc(geo), items: [...placeItems, ...(t?.items ?? [])],
      links: [{ label: `Open transit to ${primary.label} in Google Maps`, url: googleTransitUrl(at, primary) }],
      sources: [FOSSGIS_SOURCE, OSM_SOURCE, ...(t ? [MBTA_SOURCE] : [])],
      note: t ? undefined : 'MBTA stops couldn’t load right now.',
      extra: { times, lines: t?.lines ?? [], primaryId: primary.id, mode: ctx.mode },
    });
  } catch (e) { return failed('commute', e); }
}

export const commuteLayer: Layer = { id: 'commute', label: 'Commute', fetch: commuteResult };
