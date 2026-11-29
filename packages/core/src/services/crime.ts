// Crime sources: Boston (CKAN SQL), Cambridge (Socrata). Somerville is pre-built by the nightly Action.
import { fetchCached, limiters, HOUR } from '../http';
import { degSpan } from '../geo';
import type { LatLng } from '../types';

export interface Incident extends LatLng { offense: string; date: string }

export const BOSTON_CRIME_RESOURCE = 'b973d8cb-eeb2-4e7e-99da-c92938efc9c0';

export function isoDaysAgo(days: number, now = Date.now()): string {
  return new Date(now - days * 86400_000).toISOString().slice(0, 10);
}

export async function bostonIncidents(at: LatLng, meters: number, signal?: AbortSignal): Promise<Incident[]> {
  const { dLat, dLng } = degSpan(meters, at.lat);
  const lat = `CAST(NULLIF("Lat", '') AS float)`, lng = `CAST(NULLIF("Long", '') AS float)`;
  const since = isoDaysAgo(365);
  const sql = `SELECT "OFFENSE_DESCRIPTION", "OCCURRED_ON_DATE", "Lat", "Long" FROM "${BOSTON_CRIME_RESOURCE}" ` +
    `WHERE "Lat" IS NOT NULL AND "Lat" <> '' AND "Lat" <> '0' AND ` +
    `${lat} BETWEEN ${(at.lat - dLat).toFixed(5)} AND ${(at.lat + dLat).toFixed(5)} AND ` +
    `${lng} BETWEEN ${(at.lng - dLng).toFixed(5)} AND ${(at.lng + dLng).toFixed(5)} AND ` +
    `"OCCURRED_ON_DATE" >= '${since}' LIMIT 20000`;
  const url = `https://data.boston.gov/api/3/action/datastore_search_sql?sql=${encodeURIComponent(sql)}`;
  const json = await fetchCached<{ success: boolean; result?: { records: Record<string, string>[] } }>(url, {
    limiter: limiters.open, ttlMs: 12 * HOUR, signal, timeoutMs: 40000,
  });
  if (!json.success || !json.result) throw new Error('Boston crime query failed');
  return json.result.records
    .map(r => ({ lat: parseFloat(r.Lat), lng: parseFloat(r.Long), offense: r.OFFENSE_DESCRIPTION ?? '', date: r.OCCURRED_ON_DATE ?? '' }))
    .filter(i => Number.isFinite(i.lat) && Number.isFinite(i.lng) && i.lat > 40);
}

/** Pull a point out of a Socrata row whatever the column is called. */
export function socrataPoint(row: Record<string, unknown>): LatLng | null {
  for (const v of Object.values(row)) {
    if (v && typeof v === 'object') {
      const o = v as Record<string, unknown>;
      if (o.type === 'Point' && Array.isArray(o.coordinates)) {
        const [lng, lat] = o.coordinates as number[];
        if (Number.isFinite(+lat) && Number.isFinite(+lng) && +lat !== 0) return { lat: +lat, lng: +lng };
      }
      if ('latitude' in o && 'longitude' in o) {
        const lat = parseFloat(String(o.latitude)), lng = parseFloat(String(o.longitude));
        if (Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0) return { lat, lng };
      }
    }
  }
  const latK = Object.keys(row).find(k => /^(lat|latitude|y)$/i.test(k));
  const lngK = Object.keys(row).find(k => /^(lon|lng|long|longitude|x)$/i.test(k));
  if (latK && lngK) {
    const lat = parseFloat(String(row[latK])), lng = parseFloat(String(row[lngK]));
    if (Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && lat !== 0) return { lat, lng };
  }
  return null;
}

/** Cambridge crime reports (reporting-area centroids, ~1 month lag). The city is small, so 12 months is one call. */
export async function cambridgeIncidents(signal?: AbortSignal): Promise<Incident[]> {
  const since = isoDaysAgo(365) + 'T00:00:00';
  const url = `https://data.cambridgema.gov/resource/xuad-73uj.json?$where=${encodeURIComponent(`date_of_report >= '${since}'`)}&$limit=50000`;
  const rows = await fetchCached<Record<string, unknown>[]>(url, { limiter: limiters.open, ttlMs: 12 * HOUR, signal, timeoutMs: 40000 });
  const out: Incident[] = [];
  for (const r of rows) {
    const p = socrataPoint(r);
    if (!p) continue;
    out.push({ ...p, offense: String(r.crime ?? r.offense ?? ''), date: String(r.date_of_report ?? r.crime_date_time ?? '') });
  }
  return out;
}

const NOT_CRIME = /^VAL -|CITY ORDINANCE|NOISY PARTY|INVESTIGATE|SICK|MEDICAL|MISSING|LOST|TOWED|DEATH INVEST|SERVICE TO|ASSIST|FOUND|NOISE|LANDLORD|VERBAL|ACCIDENT|LEAVING SCENE|WARRANT|FIRE REPORT|HARBOR|AIRCRAFT|SUDDEN DEATH|PROPERTY - (?:LOST|FOUND|MISSING)|EVADING FARE|LICENSE|PRISONER|PROTECTIVE CUSTODY|SEARCH WARRANT|INJURY|BIOLOGICAL|BOMB|SUICIDE|NOTIFICATION|ANIMAL|HAZARD|TRUANCY|RECOVERED|CONVERSION/i;
const VIOLENT = /ASSAULT|ROBBERY|HOMICIDE|MURDER|MANSLAUGHTER|RAPE|SEXUAL|INDECENT|SHOOTING|SHOTS|KIDNAP|WEAPON|FIREARM|GUN|STABBING|CARJACK|THREAT|A&B|ABDW|AGGRAVATED/i;

export function isCrime(offense: string): boolean { return !!offense && !NOT_CRIME.test(offense); }
export function isViolent(offense: string): boolean { return VIOLENT.test(offense); }
