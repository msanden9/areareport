// Photon (komoot) autocomplete. Debounce in the UI; results are cached for a day.
import { fetchCached, limiters, DAY } from '../http';
import type { LatLng } from '../types';

export interface Suggestion extends LatLng { label: string; address: string; city?: string; state?: string; kind?: string }

export const PHOTON = 'https://photon.komoot.io';
const BOSTON = { lat: 42.355, lng: -71.07 };

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: Record<string, string | undefined>;
}

export function featureToSuggestion(f: PhotonFeature): Suggestion {
  const p = f.properties;
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const head = p.name && p.name !== p.street ? p.name : street || p.name || '';
  const city = p.city ?? p.town ?? p.village ?? (p.osm_value === 'city' || p.osm_value === 'town' ? p.name : undefined) ?? p.locality ?? p.district;
  const parts = [head, head === street ? '' : street, city, [p.state, p.postcode].filter(Boolean).join(' ')].filter(Boolean);
  const address = [...new Set(parts)].join(', ');
  return { label: head || address, address, lat: f.geometry.coordinates[1], lng: f.geometry.coordinates[0], city, state: p.state, kind: p.osm_value };
}

export async function autocomplete(q: string, bias: LatLng = BOSTON, signal?: AbortSignal): Promise<Suggestion[]> {
  const query = q.trim();
  if (query.length < 3) return [];
  const url = `${PHOTON}/api/?q=${encodeURIComponent(query)}&lat=${bias.lat}&lon=${bias.lng}&limit=8&lang=en`;
  const json = await fetchCached<{ features: PhotonFeature[] }>(url, { limiter: limiters.photon, ttlMs: DAY, signal, timeoutMs: 8000 });
  return (json.features ?? [])
    .filter(f => !f.properties.countrycode || f.properties.countrycode.toUpperCase() === 'US')
    .map(featureToSuggestion)
    .slice(0, 6);
}

/** City/town for a point (crime coverage). */
export async function reverseCity(at: LatLng): Promise<string | undefined> {
  const url = `${PHOTON}/reverse?lat=${at.lat.toFixed(5)}&lon=${at.lng.toFixed(5)}&limit=1`;
  const json = await fetchCached<{ features: PhotonFeature[] }>(url, { limiter: limiters.photon, ttlMs: 30 * DAY, timeoutMs: 8000 });
  const f = json.features?.[0];
  return f ? featureToSuggestion(f).city : undefined;
}
