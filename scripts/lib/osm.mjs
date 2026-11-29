// Helpers carried over from the user's apartment-hunt project (scripts/build.mjs, scripts/basemap.mjs),
// where they were proven against these services. For Node scripts (the nightly data build).
export const USER_AGENT = 'areareport/0.1 (personal, non-commercial; github.com/msanden9/areareport)';
export const sleep = ms => new Promise(r => setTimeout(r, ms));

// Boston-area pre-build box (PLAN.md).
export const BBOX = { south: 42.28, west: -71.2, north: 42.42, east: -70.99 };

export const OVERPASS_MIRRORS = [
  'https://overpass-api.de/api/interpreter',
  'https://overpass.kumi.systems/api/interpreter',
  'https://overpass.private.coffee/api/interpreter',
];

/** POST an Overpass QL query, trying every mirror up to 3 rounds (overpass-api.de was flaky on 2026-11-28). */
export async function overpass(query, { timeoutMs = 240000 } = {}) {
  for (let attempt = 0; attempt < 3; attempt++) {
    for (const url of OVERPASS_MIRRORS) {
      try {
        console.log(`Overpass: ${url} (attempt ${attempt + 1})`);
        const res = await fetch(url, {
          method: 'POST',
          headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/x-www-form-urlencoded' },
          body: 'data=' + encodeURIComponent(query),
          signal: AbortSignal.timeout(timeoutMs),
        });
        if (!res.ok) { console.log(`  HTTP ${res.status}`); continue; }
        const json = await res.json();
        if (!json.elements?.length) { console.log('  empty'); continue; }
        return json;
      } catch (e) { console.log(`  failed: ${e.message}`); }
    }
    await sleep(15000);
  }
  throw new Error('All Overpass mirrors failed');
}

/** Nominatim single lookup. Policy: max 1 req/s, identify yourself, cache results, never autocomplete. */
export async function geocode(address) {
  const url = 'https://nominatim.openstreetmap.org/search?format=json&limit=1&countrycodes=us&q=' + encodeURIComponent(address);
  await sleep(1100);
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`geocode HTTP ${res.status}`);
  const [hit] = await res.json();
  return hit ? { lat: +hit.lat, lng: +hit.lon, display: hit.display_name } : null;
}

/** Walk route via FOSSGIS OSRM (max 1 req/s, attribution required). Returns meters + minutes at 5 km/h. */
export async function walkRoute(from, to, walkKmh = 5) {
  const url = `https://routing.openstreetmap.de/routed-foot/route/v1/foot/${from.lng},${from.lat};${to.lng},${to.lat}?overview=false`;
  await sleep(1000);
  const res = await fetch(url, { headers: { 'User-Agent': USER_AGENT } });
  if (!res.ok) throw new Error(`route HTTP ${res.status}`);
  const r = (await res.json()).routes?.[0];
  if (!r) return null;
  const meters = Math.round(r.distance);
  return { meters, min: Math.round(meters / (walkKmh * 1000 / 60)) };
}

const R = 6371000, toRad = d => d * Math.PI / 180;
export function haversine(a, b) {
  const dLat = toRad(b.lat - a.lat), dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
