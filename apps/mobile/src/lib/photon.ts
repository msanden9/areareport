// Photon (komoot) geocoding: autocomplete in the search field + the extractor's geocoder.
// Keyless; we debounce input in the UI, cache answers here and send at most ~1 request/second.
import type { GeocodeHit } from './extract';

const BASE = 'https://photon.komoot.io/api/';
// Bias results toward Greater Boston (full coverage); other US addresses still resolve.
const BIAS = { lat: 42.36, lon: -71.06 };

interface PhotonFeature {
  geometry: { coordinates: [number, number] };
  properties: {
    name?: string;
    housenumber?: string;
    street?: string;
    city?: string;
    district?: string;
    locality?: string;
    state?: string;
    postcode?: string;
    countrycode?: string;
    osm_value?: string;
  };
}

const STATE_ABBR: Record<string, string> = {
  Massachusetts: 'MA', 'New York': 'NY', California: 'CA', 'Rhode Island': 'RI', 'New Hampshire': 'NH',
  Connecticut: 'CT', Vermont: 'VT', Maine: 'ME', 'New Jersey': 'NJ', Pennsylvania: 'PA', Illinois: 'IL',
  Texas: 'TX', Washington: 'WA', Florida: 'FL', 'District of Columbia': 'DC',
};

export function photonLabel(p: PhotonFeature['properties']): string {
  const street = [p.housenumber, p.street].filter(Boolean).join(' ');
  const first = street || p.name || '';
  const city = p.city || p.locality || p.district;
  const state = p.state ? (STATE_ABBR[p.state] ?? p.state) : undefined;
  const tail = [state, p.postcode].filter(Boolean).join(' ');
  const parts = [first, city, tail].filter(Boolean);
  if (p.name && street && p.name !== street) parts.unshift(p.name);
  return parts.join(', ');
}

const cache = new Map<string, GeocodeHit[]>();
let last = 0;
async function politeFetch(url: string, signal?: AbortSignal) {
  const wait = Math.max(0, last + 1000 - Date.now());
  last = Date.now() + wait;
  if (wait) await new Promise((r) => setTimeout(r, wait));
  if (signal?.aborted) throw new Error('aborted');
  return fetch(url, { signal, headers: { Accept: 'application/json' } });
}

export async function photonSearch(q: string, opts: { limit?: number; signal?: AbortSignal } = {}): Promise<GeocodeHit[]> {
  const query = q.trim();
  if (query.length < 3) return [];
  const key = `${opts.limit ?? 5}|${query.toLowerCase()}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const url = `${BASE}?q=${encodeURIComponent(query)}&lat=${BIAS.lat}&lon=${BIAS.lon}&limit=${opts.limit ?? 5}&lang=en`;
  const res = await politeFetch(url, opts.signal);
  if (!res.ok) throw new Error(`Photon HTTP ${res.status}`);
  const json = (await res.json()) as { features?: PhotonFeature[] };
  const out = (json.features ?? [])
    .filter((f) => !f.properties.countrycode || f.properties.countrycode === 'US')
    .map((f) => ({ label: photonLabel(f.properties), lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));
  cache.set(key, out);
  return out;
}

export const photonGeocode = async (q: string, signal?: AbortSignal) => (await photonSearch(q, { limit: 1, signal }))[0];
