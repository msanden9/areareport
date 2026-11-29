#!/usr/bin/env node
// Pre-builds Boston-area data into apps/web/public/data (run nightly by .github/workflows/data.yml):
//   pois.json             food / daily needs / parking POIs from Overpass (bbox in scripts/lib/osm.mjs)
//   noise-grid.json       BTS 2020 noise dB on a regular lat/lng grid, decoded from LERC tiles
//   somerville-crime.json Somerville incidents (census block only) joined to block centroids
//   boston-crime.json     Boston incidents, 12 months (fallback when the live CKAN SQL query is refused)
//   status.json           what built, when, and what failed
// Each dataset is independent: a failure keeps the previous file and is recorded in status.json.
// `--only=pois,noise,somerville,probe` limits the run. `probe` logs live-service shapes for debugging.
import { writeFile, readFile, mkdir } from 'node:fs/promises';
import { overpass, BBOX, USER_AGENT, sleep } from './lib/osm.mjs';

const OUT = new URL('../apps/web/public/data/', import.meta.url);
const only = ((process.argv.find(a => a.startsWith('--only=')) ?? '').slice(7) || process.env.BUILD_ONLY || '').split(',').map(s => s.trim()).filter(Boolean);
const want = k => !only.length || only.includes(k);
const r5 = n => Math.round(n * 1e5) / 1e5;
const log = (...a) => console.log('[build-data]', ...a);

async function getJson(url, init = {}, tries = 3) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { ...init, headers: { 'User-Agent': USER_AGENT, ...(init.headers ?? {}) }, signal: AbortSignal.timeout(120000) });
      if (!res.ok) throw new Error(`HTTP ${res.status} ${url.slice(0, 120)}`);
      return await res.json();
    } catch (e) { last = e; await sleep(3000 * (i + 1)); }
  }
  throw last;
}

// ---------- POIs ----------
// Keep in sync with classify() in packages/core/src/pois.ts.
const CATS = ['restaurant', 'fast_food', 'cafe', 'grocery', 'convenience', 'pharmacy', 'park', 'transit', 'parking'];
function classify(t) {
  const a = t.amenity, s = t.shop;
  if (a === 'restaurant' || a === 'fast_food' || a === 'cafe') return { cat: a, sub: t.cuisine?.split(';')[0]?.trim().toLowerCase() };
  if (a === 'pharmacy' || s === 'chemist') return { cat: 'pharmacy' };
  if (s === 'supermarket' || s === 'grocery' || s === 'greengrocer') return { cat: 'grocery', sub: s };
  if (s === 'convenience') return { cat: 'convenience' };
  if (t.leisure === 'park') return { cat: 'park' };
  if (t.highway === 'bus_stop') return { cat: 'transit', sub: 'bus' };
  if (t.railway === 'station' || t.railway === 'halt' || t.railway === 'tram_stop') return { cat: 'transit', sub: t.station ?? 'rail' };
  if (a === 'parking') {
    if (t.access === 'private' || t.access === 'no') return null;
    const p = t.parking ?? 'surface';
    if (!['surface', 'multi-storey', 'underground', 'rooftop'].includes(p)) return null;
    return { cat: 'parking', sub: p === 'surface' ? 'lot' : 'garage' };
  }
  return null;
}

async function buildPois() {
  // 3×3 tiles keep each Overpass query small enough for the public servers.
  const N = 3, dLat = (BBOX.north - BBOX.south) / N, dLng = (BBOX.east - BBOX.west) / N;
  const elements = new Map();
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    const b = `${(BBOX.south + i * dLat).toFixed(4)},${(BBOX.west + j * dLng).toFixed(4)},${(BBOX.south + (i + 1) * dLat).toFixed(4)},${(BBOX.west + (j + 1) * dLng).toFixed(4)}`;
    const q = `[out:json][timeout:170];(` +
      `nwr(${b})[amenity~"^(restaurant|fast_food|cafe|pharmacy|parking)$"];` +
      `nwr(${b})[shop~"^(supermarket|grocery|greengrocer|convenience|chemist)$"];` +
      `nwr(${b})[leisure=park];node(${b})[highway=bus_stop];nwr(${b})[railway~"^(station|halt|tram_stop)$"];` +
      `);out center tags qt;`;
    const t0 = Date.now();
    const part = await overpass(q, { timeoutMs: 180000 });
    for (const e of part.elements) elements.set(`${e.type}${e.id}`, e);
    log('pois tile', i, j, part.elements.length, 'elements', `${((Date.now() - t0) / 1000).toFixed(0)}s`);
    await sleep(2000);
  }
  const json = { elements: [...elements.values()] };
  const rows = [];
  const counts = {};
  for (const e of json.elements) {
    const lat = e.lat ?? e.center?.lat, lng = e.lon ?? e.center?.lon;
    if (lat == null || !e.tags) continue;
    const c = classify(e.tags);
    if (!c) continue;
    const fb = c.cat === 'parking' ? (c.sub === 'garage' ? 'Parking garage' : 'Parking lot') : c.cat === 'park' ? 'Park' : c.cat === 'transit' ? 'Stop' : '';
    const name = e.tags.name ?? e.tags.brand ?? fb;
    if (!name) continue;
    const row = [r5(lat), r5(lng), CATS.indexOf(c.cat), name];
    if (c.sub) row.push(c.sub);
    rows.push(row);
    counts[c.cat] = (counts[c.cat] ?? 0) + 1;
  }
  if (rows.length < 1000) throw new Error(`only ${rows.length} POIs — refusing to overwrite`);
  log('pois', rows.length, JSON.stringify(counts));
  return { v: 1, built: new Date().toISOString(), cats: CATS, rows };
}

// ---------- Noise ----------
const NOISE = 'https://tiledimageservices.arcgis.com/P3ePLMYs2RVChkJx/arcgis/rest/services/USA_Transportation_Noise___Rail_Road_and_Aviation_2020/ImageServer';
const CELL_LAT = 0.0005, CELL_LNG = 0.00067;   // ≈ 55 m × 55 m

async function buildNoise() {
  const Lerc = await import('lerc');
  await Lerc.load();
  const info = await getJson(`${NOISE}?f=json`);
  const ti = info.tileInfo;
  log('noise service', JSON.stringify({ name: info.name, pixelType: info.pixelType, min: info.minValues, max: info.maxValues, rows: ti?.rows, cols: ti?.cols, origin: ti?.origin, wkid: ti?.spatialReference?.wkid ?? ti?.spatialReference?.latestWkid, levels: ti?.lods?.map(l => l.level).join(','), caps: info.capabilities }));
  const lod = ti.lods.find(l => l.level === 11) ?? ti.lods[ti.lods.length - 1];
  const span = ti.cols * lod.resolution;
  const mx = lng => lng * 20037508.34 / 180;
  const my = lat => Math.log(Math.tan((90 + lat) * Math.PI / 360)) * 6378137;
  const colOf = x => Math.floor((x - ti.origin.x) / span), rowOf = y => Math.floor((ti.origin.y - y) / span);
  const tiles = new Map();
  for (let r = rowOf(my(BBOX.north)); r <= rowOf(my(BBOX.south)); r++) for (let c = colOf(mx(BBOX.west)); c <= colOf(mx(BBOX.east)); c++) {
    const res = await fetch(`${NOISE}/tile/${lod.level}/${r}/${c}`, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(60000) });
    if (res.status === 404) { tiles.set(`${r}/${c}`, null); continue; }
    if (!res.ok) throw new Error(`noise tile HTTP ${res.status}`);
    const px = Lerc.decode(await res.arrayBuffer());
    log('noise tile', lod.level, r, c, px.width, 'x', px.height, 'stats', JSON.stringify(px.statistics?.[0] ?? {}));
    tiles.set(`${r}/${c}`, px);
    await sleep(300);
  }
  const rows = Math.ceil((BBOX.north - BBOX.south) / CELL_LAT), cols = Math.ceil((BBOX.east - BBOX.west) / CELL_LNG);
  const out = new Uint8Array(rows * cols);
  let nonzero = 0;
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    const lat = BBOX.north - (r + 0.5) * CELL_LAT, lng = BBOX.west + (c + 0.5) * CELL_LNG;
    const x = mx(lng), y = my(lat);
    const tr = rowOf(y), tc = colOf(x);
    const px = tiles.get(`${tr}/${tc}`);
    if (!px) continue;
    const pxX = Math.floor((x - (ti.origin.x + tc * span)) / lod.resolution);
    const pxY = Math.floor(((ti.origin.y - tr * span) - y) / lod.resolution);
    const i = pxY * px.width + pxX;
    const band = Array.isArray(px.pixels) ? px.pixels[0] : px.pixels;
    if (px.mask && !px.mask[i]) continue;
    const v = band[i];
    if (Number.isFinite(v) && v >= 45 && v < 200) { out[r * cols + c] = Math.round(v); nonzero++; }
  }
  if (nonzero < 100) throw new Error(`noise grid nearly empty (${nonzero} cells)`);
  log('noise grid', rows, 'x', cols, 'nonzero', nonzero);
  return { v: 1, built: new Date().toISOString(), south: BBOX.south, west: BBOX.west, north: BBOX.south + rows * CELL_LAT, east: BBOX.west + cols * CELL_LNG, rows, cols, data: Buffer.from(out).toString('base64') };
}

// ---------- Somerville crime ----------
const NOT_CRIME = /INVESTIGATE|SICK|MEDICAL|MISSING|LOST|TOWED|DEATH INVEST|SERVICE TO|ASSIST|FOUND|NOISE|LANDLORD|VERBAL|ACCIDENT|LEAVING SCENE|WARRANT|SUDDEN DEATH|LICENSE|PROTECTIVE CUSTODY|INJURY|SUICIDE|NOTIFICATION|ANIMAL|HAZARD|RECOVERED/i;

function pickDate(row) {
  for (const [k, v] of Object.entries(row)) {
    if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v) && /date|time|report|occur/i.test(k)) return v.slice(0, 10);
  }
  for (const v of Object.values(row)) if (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(v)) return v.slice(0, 10);
  const dm = /^(\d{1,2})\/(\d{1,2})$/.exec(String(row.day_and_month ?? '').trim());
  if (row.year && dm) return `${row.year}-${dm[1].padStart(2, '0')}-${dm[2].padStart(2, '0')}`;
  if (row.year) return `${row.year}-01-01`;
  return '';
}

async function blockCentroids(geoids) {
  const out = new Map();
  for (const svc of ['tigerWMS_Census2020', 'tigerWMS_Census2010']) {
    const base = `https://tigerweb.geo.census.gov/arcgis/rest/services/TIGERweb/${svc}/MapServer`;
    let layers;
    try { layers = (await getJson(`${base}?f=json`)).layers ?? []; } catch (e) { log('tigerweb', svc, e.message); continue; }
    const layer = layers.find(l => /census blocks/i.test(l.name) && !/group/i.test(l.name)) ?? layers.find(l => /block/i.test(l.name) && !/group/i.test(l.name));
    if (!layer) continue;
    const todo = geoids.filter(g => !out.has(g));
    for (let i = 0; i < todo.length; i += 80) {
      const ids = todo.slice(i, i + 80).map(g => `'${g}'`).join(',');
      const url = `${base}/${layer.id}/query?where=${encodeURIComponent(`GEOID IN (${ids})`)}&outFields=GEOID,INTPTLAT,INTPTLON,CENTLAT,CENTLON&returnGeometry=false&f=json`;
      try {
        const j = await getJson(url);
        for (const f of j.features ?? []) {
          const a = f.attributes;
          const lat = parseFloat(a.INTPTLAT ?? a.CENTLAT), lng = parseFloat(a.INTPTLON ?? a.CENTLON);
          if (Number.isFinite(lat)) out.set(String(a.GEOID), [r5(lat), r5(lng)]);
        }
      } catch (e) { log('tigerweb query', svc, e.message); }
    }
    log('tigerweb', svc, 'layer', layer.id, layer.name, 'matched', out.size, '/', geoids.length);
  }
  return out;
}

async function buildSomerville() {
  const base = 'https://data.somervillema.gov/resource/aghs-hqvg.json';
  const sample = await getJson(`${base}?$limit=3`);
  log('somerville sample', JSON.stringify(sample).slice(0, 1500));
  const keys = Object.keys(sample[0] ?? {});
  const blockKey = keys.find(k => sample.some(r => /^\d{15}$/.test(String(r[k] ?? '')))) ?? keys.find(k => /block/i.test(k));
  const offenseKey = keys.find(k => /^offense$/i.test(k)) ?? keys.find(k => /offense|crime|incident_type|category/i.test(k) && !/code|num/i.test(k));
  log('somerville keys', keys.join(','), '→ block', blockKey, 'offense', offenseKey);
  if (!blockKey) throw new Error('no census block column in Somerville data');
  const rows = [];
  for (let off = 0; off < 300000; off += 50000) {
    const page = await getJson(`${base}?$limit=50000&$offset=${off}&$order=:id`);
    rows.push(...page);
    if (page.length < 50000) break;
  }
  const since = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
  const recent = rows.map(r => ({ r, d: pickDate(r) })).filter(x => x.d >= since);
  log('somerville rows', rows.length, 'last 12 months', recent.length, 'since', since);
  const blocks = [...new Set(recent.map(x => String(x.r[blockKey]).padStart(15, '0')).filter(g => /^\d{15}$/.test(g)))];
  const cents = await blockCentroids(blocks);
  const offenses = [];
  const idx = new Map();
  const out = [];
  for (const { r, d } of recent) {
    const c = cents.get(String(r[blockKey]).padStart(15, '0'));
    const off = String(r[offenseKey] ?? '').trim();
    if (!c || !off || NOT_CRIME.test(off)) continue;
    if (!idx.has(off)) { idx.set(off, offenses.length); offenses.push(off); }
    out.push([c[0], c[1], idx.get(off), d]);
  }
  if (out.length < 100) throw new Error(`only ${out.length} located Somerville incidents`);
  log('somerville located', out.length, 'offense kinds', offenses.length);
  return { v: 1, built: new Date().toISOString(), since, offenses, rows: out };
}

// ---------- Boston crime (fallback for the live CKAN SQL query, which 403s from some networks) ----------
const NOT_CRIME_BOS = /INVESTIGATE|SICK|MEDICAL|MISSING|LOST|TOWED|DEATH INVEST|SERVICE TO|ASSIST|FOUND|NOISE|LANDLORD|VERBAL|ACCIDENT|LEAVING SCENE|WARRANT|FIRE REPORT|HARBOR|AIRCRAFT|SUDDEN DEATH|PROPERTY - (?:LOST|FOUND|MISSING)|EVADING FARE|LICENSE|PRISONER|PROTECTIVE CUSTODY|SEARCH WARRANT|INJURY|BIOLOGICAL|BOMB|SUICIDE|NOTIFICATION|ANIMAL|HAZARD|TRUANCY|RECOVERED|CONVERSION/i;
async function buildBostonCrime() {
  const since = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
  const base = 'https://data.boston.gov/api/3/action/datastore_search?resource_id=b973d8cb-eeb2-4e7e-99da-c92938efc9c0' +
    '&fields=OFFENSE_DESCRIPTION,OCCURRED_ON_DATE,Lat,Long&records_format=lists&sort=_id%20desc&limit=32000';
  const offenses = [], idx = new Map(), out = [];
  let total = 0, oldest = '9999';
  for (let offset = 0; offset < 400000; offset += 32000) {
    const j = await getJson(`${base}&offset=${offset}`);
    const recs = j.result?.records ?? [];
    total += recs.length;
    let recentInPage = 0;
    for (const [off, date, latS, lngS] of recs) {
      const d = String(date ?? '').slice(0, 10);
      if (d < oldest) oldest = d;
      if (d < since) continue;
      recentInPage++;
      const lat = parseFloat(latS), lng = parseFloat(lngS);
      if (!(lat > 40) || !Number.isFinite(lng) || lat < BBOX.south - 0.05 || lat > BBOX.north + 0.05) continue;
      const o = String(off ?? '').trim();
      if (!o || NOT_CRIME_BOS.test(o)) continue;
      if (!idx.has(o)) { idx.set(o, offenses.length); offenses.push(o); }
      out.push([r5(lat), r5(lng), idx.get(o), d]);
    }
    log('boston crime page', offset, recs.length, 'recent', recentInPage, 'oldest', oldest);
    if (recs.length < 32000 || recentInPage === 0) break;
    await sleep(1000);
  }
  if (out.length < 1000) throw new Error(`only ${out.length} Boston incidents`);
  log('boston crime', total, 'scanned', out.length, 'kept', offenses.length, 'offense kinds');
  return { v: 1, built: new Date().toISOString(), since, offenses, rows: out };
}

// ---------- Probes (logs only) ----------
async function probe() {
  const at = { lat: 42.34072, lng: -71.08876 };
  const tryLog = async (name, fn) => { try { log('probe', name, 'OK', (JSON.stringify(await fn()) ?? '').slice(0, 1200)); } catch (e) { log('probe', name, 'FAIL', e.message); } };
  await tryLog('photon', () => getJson(`https://photon.komoot.io/api/?q=360+Huntington+Ave+Boston&lat=42.35&lon=-71.07&limit=2`));
  await tryLog('photon-cambridge', () => getJson(`https://photon.komoot.io/api/?q=1+Brattle+Square+Cambridge&lat=42.35&lon=-71.07&limit=1`));
  await tryLog('photon-reverse', () => getJson(`https://photon.komoot.io/reverse?lat=42.3318&lon=-71.1212&limit=1`));
  await tryLog('cambridge-crime', async () => {
    const rows = await getJson(`https://data.cambridgema.gov/resource/xuad-73uj.json?$limit=2&$order=date_of_report DESC`);
    return rows;
  });
  await tryLog('boston-crime', async () => {
    const sql = `SELECT "OFFENSE_DESCRIPTION","OCCURRED_ON_DATE","Lat","Long" FROM "b973d8cb-eeb2-4e7e-99da-c92938efc9c0" WHERE "Lat" IS NOT NULL AND "Lat" <> '' AND "Lat" <> '0' AND CAST(NULLIF("Lat", '') AS float) BETWEEN 42.337 AND 42.344 AND CAST(NULLIF("Long", '') AS float) BETWEEN -71.094 AND -71.084 AND "OCCURRED_ON_DATE" >= '2025-11-01' LIMIT 3`;
    const j = await getJson(`https://data.boston.gov/api/3/action/datastore_search_sql?sql=${encodeURIComponent(sql)}`);
    return { success: j.success, n: j.result?.records?.length, rec: j.result?.records, fields: j.result?.fields };
  });
  await tryLog('boston-crime-browserlike', async () => {
    const res = await fetch(`https://data.boston.gov/api/3/action/datastore_search?resource_id=b973d8cb-eeb2-4e7e-99da-c92938efc9c0&limit=1`, {
      headers: { Origin: 'https://msanden9.github.io', 'User-Agent': 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15', Accept: 'application/json' },
    });
    return { status: res.status, acao: res.headers.get('access-control-allow-origin'), server: res.headers.get('server'), body: (await res.text()).slice(0, 300) };
  });
  await tryLog('valhalla-matrix-60', async () => {
    const targets = Array.from({ length: 50 }, (_, i) => ({ lat: at.lat + Math.sin(i) * 0.01, lon: at.lng + Math.cos(i) * 0.01 }));
    const j = await getJson(`https://valhalla1.openstreetmap.de/sources_to_targets?json=${encodeURIComponent(JSON.stringify({ sources: [{ lat: at.lat, lon: at.lng }], targets, costing: 'pedestrian' }))}`);
    return { keys: Object.keys(j), first: Array.isArray(j.sources_to_targets) ? j.sources_to_targets[0]?.slice(0, 2) : j.sources_to_targets };
  });
  await sleep(1100);
  await tryLog('valhalla-iso', async () => {
    const j = await getJson(`https://valhalla1.openstreetmap.de/isochrone?json=${encodeURIComponent(JSON.stringify({ locations: [{ lat: at.lat, lon: at.lng }], costing: 'pedestrian', contours: [{ time: 5 }, { time: 10 }, { time: 15 }, { time: 20 }], polygons: true }))}`);
    return j.features?.map(f => ({ t: f.geometry.type, p: f.properties }));
  });
  await tryLog('mbta', () => getJson(`https://api-v3.mbta.com/stops?filter%5Blatitude%5D=42.34072&filter%5Blongitude%5D=-71.08876&filter%5Bradius%5D=0.009&sort=distance&page%5Blimit%5D=3&fields%5Bstop%5D=name,latitude,longitude,vehicle_type,location_type`));
  await tryLog('noise-getSamples', async () => {
    const geometry = JSON.stringify({ points: [[at.lng, at.lat], [-71.06, 42.36]], spatialReference: { wkid: 4326 } });
    return getJson(`${NOISE}/getSamples`, { method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, body: `geometry=${encodeURIComponent(geometry)}&geometryType=esriGeometryMultipoint&returnFirstValueOnly=true&f=json` });
  });
  await tryLog('live-site', async () => {
    const out = {};
    for (const path of ['', 'data/status.json', 'data/pois.json']) {
      const res = await fetch(`https://msanden9.github.io/areareport/${path}`, { headers: { 'User-Agent': USER_AGENT } });
      out[path || '/'] = `${res.status} ${(await res.arrayBuffer()).byteLength} bytes`;
    }
    return out;
  });
  await tryLog('openfreemap', async () => { const j = await getJson('https://tiles.openfreemap.org/styles/positron'); return { name: j.name, layers: j.layers?.length }; });
}

// ---------- main ----------
await mkdir(OUT, { recursive: true });
let status = {};
try { status = JSON.parse(await readFile(new URL('status.json', OUT), 'utf8')); } catch { /* first run */ }
const jobs = [['noise', buildNoise, 'noise-grid'], ['somerville', buildSomerville, 'somerville-crime'], ['boston', buildBostonCrime, 'boston-crime'], ['pois', buildPois]];
if (want('probe')) await probe().catch(e => log('probe failed', e.message));
for (const [key, fn, file = key] of jobs) {
  if (!want(key)) continue;
  try {
    const data = await fn();
    const text = JSON.stringify(data);
    await writeFile(new URL(`${file}.json`, OUT), text);
    status[file] = { ok: true, built: data.built, bytes: text.length };
    log(`wrote ${file}.json (${(text.length / 1e6).toFixed(2)} MB)`);
  } catch (e) {
    console.error(`[build-data] ${key} FAILED:`, e.stack ?? e.message);
    status[file] = { ...(status[file] ?? {}), ok: false, failedAt: new Date().toISOString(), error: String(e.message).slice(0, 300) };
  }
}
await writeFile(new URL('status.json', OUT), JSON.stringify(status, null, 2) + '\n');
log('done', JSON.stringify(status));
