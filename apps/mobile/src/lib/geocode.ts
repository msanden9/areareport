// Geocoding through core's Photon client (cached, rate-limited, Boston-biased).
import { autocomplete, type Suggestion } from '@areareport/core';

import type { GeocodeHit } from './extract';

export type Hit = GeocodeHit & { city?: string };

export const toHit = (s: Suggestion): Hit => ({ label: s.address || s.label, lat: s.lat, lng: s.lng, city: s.city });

export async function search(q: string, signal?: AbortSignal): Promise<Hit[]> {
  return (await autocomplete(q, undefined, signal)).map(toHit);
}

export async function geocode(q: string, signal?: AbortSignal): Promise<Hit | undefined> {
  return (await search(q, signal))[0];
}
