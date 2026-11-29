// Crime: Boston (live CKAN), Cambridge (live Socrata, area centroids), Somerville (pre-built), Brookline n/a.
import type { Layer, LatLng, LayerItem, LayerResult, ReportContext } from '../types';
import { bostonIncidents, cambridgeIncidents, isCrime, isViolent, type Incident } from '../services/crime';
import { reverseCity } from '../services/photon';
import { loadPrebuilt, type PrebuiltCrime } from '../data';
import { crimeScore, THRESHOLDS } from '../score';
import { haversine, inBbox, point, fc, degSpan } from '../geo';
import { empty, failed, unavailable, plural } from './common';

export type CrimeArea = 'boston' | 'cambridge' | 'somerville' | 'brookline' | 'none';

const BOSTON_HOODS = /^(boston|allston|brighton|back bay|beacon hill|charlestown|chinatown|dorchester|downtown|east boston|fenway|hyde park|jamaica plain|mattapan|mission hill|north end|roslindale|roxbury|south boston|south end|west end|west roxbury|longwood|seaport|bay village|leather district|kenmore)/i;

export function crimeArea(city: string | undefined): CrimeArea {
  const c = (city ?? '').trim().toLowerCase();
  if (!c) return 'none';
  if (c.startsWith('cambridge')) return 'cambridge';
  if (c.startsWith('somerville')) return 'somerville';
  if (c.startsWith('brookline')) return 'brookline';
  if (BOSTON_HOODS.test(c)) return 'boston';
  return 'none';
}

const HEAT_M = 1000;
const SOURCE: Record<string, string> = {
  boston: 'Crime: City of Boston, Analyze Boston (CKAN)',
  cambridge: 'Crime: City of Cambridge Open Data (Socrata)',
  somerville: 'Crime: City of Somerville Open Data (Socrata), census-block centroids',
};
const NOTE: Record<string, string> = {
  boston: 'About 11% of Boston reports have no location and are left out. Non-crime calls (medical, lost property, towing) are excluded.',
  cambridge: 'Cambridge places each report at its reporting-area centroid and publishes about a month late.',
  somerville: 'Somerville publishes census blocks only, so each report sits at its block’s centre. Refreshed nightly.',
};

async function prebuiltIncidents(name: 'somerville-crime' | 'boston-crime', at: LatLng): Promise<Incident[]> {
  const pre = await loadPrebuilt<PrebuiltCrime>(name);
  if (!pre?.rows) throw new Error(`${name} data missing`);
  const { dLat, dLng } = degSpan(HEAT_M, at.lat);
  return pre.rows
    .filter(r => Math.abs(r[0] - at.lat) <= dLat && Math.abs(r[1] - at.lng) <= dLng)
    .map(r => ({ lat: r[0], lng: r[1], offense: pre.offenses[r[2]] ?? '', date: r[3] }));
}

/** Boston: live CKAN SQL first; if it's refused (it 403s from some networks), the nightly pre-built file. */
async function incidents(area: CrimeArea, at: LatLng, signal?: AbortSignal): Promise<{ list: Incident[]; prebuilt: boolean }> {
  if (area === 'boston') {
    try { return { list: await bostonIncidents(at, HEAT_M, signal), prebuilt: false }; }
    catch (e) {
      if (signal?.aborted) throw e;
      return { list: await prebuiltIncidents('boston-crime', at), prebuilt: true };
    }
  }
  if (area === 'cambridge') return { list: await cambridgeIncidents(signal), prebuilt: false };
  return { list: await prebuiltIncidents('somerville-crime', at), prebuilt: true };
}

const titleCase = (s: string) => s.toLowerCase().replace(/\b[a-z]/g, c => c.toUpperCase()).replace(/\bM\/v\b/g, 'M/V');

export async function crimeResult(at: LatLng, ctx: ReportContext): Promise<LayerResult> {
  let city = ctx.city;
  let area = crimeArea(city);
  if (area === 'none' && inBbox(at)) {
    city = await reverseCity(at).catch(() => undefined);
    area = crimeArea(city);
  }
  if (area === 'brookline') return unavailable('crime', 'Not available — Brookline doesn’t publish incident locations', { note: 'Brookline publishes no mappable incident data we could find.' });
  if (area === 'none') return unavailable('crime', 'Not available here yet — Boston, Cambridge and Somerville only');
  try {
    const got = await incidents(area, at, ctx.signal);
    const all = got.list.filter(i => isCrime(i.offense));
    const withD = all.map(i => ({ ...i, d: haversine(at, i) })).filter(i => i.d <= HEAT_M);
    const inner = withD.filter(i => i.d <= THRESHOLDS.crimeRadiusM);
    const violent = inner.filter(i => isViolent(i.offense));
    const weighted = inner.length + violent.length * (THRESHOLDS.crimeViolentWeight - 1);
    const byOffense = new Map<string, number>();
    for (const i of inner) byOffense.set(titleCase(i.offense), (byOffense.get(titleCase(i.offense)) ?? 0) + 1);
    const top = [...byOffense.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    const recent = [...inner].sort((a, b) => b.date.localeCompare(a.date)).slice(0, 40);
    const items: LayerItem[] = recent.map((i, k) => ({
      id: `c${k}`, name: titleCase(i.offense), kind: isViolent(i.offense) ? 'crime:violent' : 'crime', lat: i.lat, lng: i.lng,
      detail: `${i.date.slice(0, 10)} · ${Math.round(i.d)} m away`,
    }));
    return empty('crime', {
      subScore: crimeScore(weighted),
      verdict: `${plural(inner.length, 'incident')} within 400 m in 12 months · ${violent.length} violent`,
      render: 'heat', polarity: 'more-worse',
      geojson: fc(withD.map(i => point(i, { weight: isViolent(i.offense) ? 1 : 0.35, violent: isViolent(i.offense) }))),
      items, sources: [SOURCE[area]],
      note: area === 'boston' && got.prebuilt ? `${NOTE.boston} Live query unavailable — showing the nightly copy.` : NOTE[area],
      extra: { area, weighted, total: inner.length, violent: violent.length, top },
    });
  } catch (e) { return failed('crime', e); }
}

export const crimeLayer: Layer = { id: 'crime', label: 'Crime', fetch: crimeResult };
