// MBTA V3, keyless (~20 req/min): nearest stops and the lines that serve them.
import { fetchCached, limiters, HOUR, DAY } from '../http';
import type { LatLng } from '../types';

const MBTA = 'https://api-v3.mbta.com';

export interface MbtaStop extends LatLng { id: string; name: string; vehicle: number | null }
export interface MbtaRoute { id: string; name: string; type: number; color?: string }

interface JsonApi<T> { data: Array<{ id: string; attributes: T; relationships?: Record<string, { data?: { id: string } | null }> }> }

export async function stopsNear(at: LatLng, radiusDeg = 0.009, signal?: AbortSignal): Promise<MbtaStop[]> {
  const url = `${MBTA}/stops?filter%5Blatitude%5D=${at.lat.toFixed(5)}&filter%5Blongitude%5D=${at.lng.toFixed(5)}` +
    `&filter%5Bradius%5D=${radiusDeg}&sort=distance&page%5Blimit%5D=12&fields%5Bstop%5D=name,latitude,longitude,vehicle_type,location_type`;
  const json = await fetchCached<JsonApi<{ name: string; latitude: number; longitude: number; vehicle_type: number | null; location_type: number }>>(url, {
    limiter: limiters.mbta, ttlMs: DAY, signal, timeoutMs: 12000,
  });
  const seen = new Set<string>();
  const out: MbtaStop[] = [];
  for (const d of json.data ?? []) {
    const a = d.attributes;
    if (a.location_type !== undefined && a.location_type > 1) continue; // entrances, generic nodes
    const key = a.name;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ id: d.id, name: a.name, lat: a.latitude, lng: a.longitude, vehicle: a.vehicle_type ?? null });
  }
  return out.slice(0, 6);
}

export async function routesForStops(stopIds: string[], signal?: AbortSignal): Promise<MbtaRoute[]> {
  if (!stopIds.length) return [];
  const url = `${MBTA}/routes?filter%5Bstop%5D=${stopIds.map(encodeURIComponent).join(',')}&fields%5Broute%5D=short_name,long_name,type,color`;
  const json = await fetchCached<JsonApi<{ short_name: string; long_name: string; type: number; color: string }>>(url, {
    limiter: limiters.mbta, ttlMs: 6 * HOUR, signal, timeoutMs: 12000,
  });
  return (json.data ?? []).map(d => ({
    id: d.id, name: d.attributes.short_name || d.attributes.long_name || d.id, type: d.attributes.type, color: d.attributes.color,
  }));
}

export const ROUTE_TYPE: Record<number, string> = { 0: 'Light rail', 1: 'Subway', 2: 'Commuter rail', 3: 'Bus', 4: 'Ferry' };
