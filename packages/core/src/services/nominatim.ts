// Nominatim geocode fallback. Policy: ≤1 req/s, cache, never for autocomplete.
import { fetchCached, limiters, DAY } from '../http';
import type { Suggestion } from './photon';

export async function geocode(address: string, signal?: AbortSignal): Promise<Suggestion | null> {
  const url = 'https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&addressdetails=1&countrycodes=us&q=' + encodeURIComponent(address);
  const hits = await fetchCached<Array<{ lat: string; lon: string; display_name: string; address?: Record<string, string> }>>(url, {
    limiter: limiters.nominatim, ttlMs: 30 * DAY, signal,
  });
  const h = hits[0];
  if (!h) return null;
  const a = h.address ?? {};
  return { label: h.display_name.split(',')[0], address: h.display_name, lat: +h.lat, lng: +h.lon, city: a.city ?? a.town ?? a.village, state: a.state };
}
