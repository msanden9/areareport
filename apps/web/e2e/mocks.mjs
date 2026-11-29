// Deterministic fakes for every live service, so the UI can be exercised where the real services are unreachable.
// Shapes follow each API's documented response format.
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });

const PLACES = [
  { re: /huntington/i, name: '360 Huntington Avenue', housenumber: '360', street: 'Huntington Avenue', city: 'Boston', postcode: '02115', lat: 42.33963, lon: -71.08877 },
  { re: /brattle/i, name: '1 Brattle Square', housenumber: '1', street: 'Brattle Square', city: 'Cambridge', postcode: '02138', lat: 42.37352, lon: -71.12131 },
  { re: /harvard st/i, name: '9 Harvard Street', housenumber: '9', street: 'Harvard Street', city: 'Brookline', postcode: '02445', lat: 42.33183, lon: -71.12087 },
  { re: /kendall/i, name: 'Kendall Square', street: 'Main Street', city: 'Cambridge', postcode: '02142', lat: 42.36269, lon: -71.08643 },
  { re: /northeastern/i, name: 'Northeastern University', street: 'Huntington Avenue', city: 'Boston', postcode: '02115', lat: 42.33989, lon: -71.08918 },
];
const feature = p => ({ type: 'Feature', geometry: { type: 'Point', coordinates: [p.lon, p.lat] }, properties: { name: p.housenumber ? undefined : p.name, housenumber: p.housenumber, street: p.street, city: p.city, state: 'Massachusetts', postcode: p.postcode, countrycode: 'US', osm_value: p.housenumber ? 'house' : 'university' } });

const circle = (lat, lon, m, wobble = 0.12) => {
  const ring = [];
  for (let i = 0; i <= 48; i++) {
    const a = (i / 48) * 2 * Math.PI, r = m * (1 + wobble * Math.sin(a * 3 + lat * 100));
    ring.push([lon + (r / (111320 * Math.cos(lat * Math.PI / 180))) * Math.cos(a), lat + (r / 111320) * Math.sin(a)]);
  }
  ring[48] = ring[0];
  return ring;
};
const SPEED = { pedestrian: 80, bicycle: 230, auto: 420 };
const hav = (a, b) => { const R = 6371000, t = d => d * Math.PI / 180; const h = Math.sin(t(b.lat - a.lat) / 2) ** 2 + Math.cos(t(a.lat)) * Math.cos(t(b.lat)) * Math.sin(t(b.lon - a.lon) / 2) ** 2; return 2 * R * Math.asin(Math.sqrt(h)); };

function osmAround(lat, lon, r) {
  seed = Math.round(lat * 1000 + lon * 100) % 9973 + 11;
  const els = []; let id = 1;
  const add = (n, tags, spread = 1) => { for (let i = 0; i < n; i++) { const a = rnd() * 6.28, d = Math.sqrt(rnd()) * r * spread; els.push({ type: 'node', id: id++, lat: lat + d / 111320 * Math.sin(a), lon: lon + d / 82000 * Math.cos(a), tags: typeof tags === 'function' ? tags(i) : tags }); } };
  const cuisines = ['thai', 'pizza', 'chinese', 'italian', 'mexican', 'indian', 'japanese', 'burger', 'vietnamese', 'korean', 'american', 'greek'];
  add(140, i => ({ amenity: 'restaurant', name: `Restaurant ${i + 1}`, cuisine: cuisines[i % cuisines.length] }));
  add(40, i => ({ amenity: 'cafe', name: `Café ${i + 1}` }));
  add(30, i => ({ amenity: 'fast_food', name: `Quick ${i + 1}`, cuisine: 'sandwich' }));
  add(8, i => ({ shop: 'supermarket', name: ['Star Market', 'Trader Joe’s', 'Whole Foods', 'Stop & Shop'][i % 4] }));
  add(10, i => ({ amenity: 'pharmacy', name: i % 2 ? 'CVS Pharmacy' : 'Walgreens' }));
  add(12, i => ({ leisure: 'park', name: `Park ${i + 1}` }));
  add(40, () => ({ highway: 'bus_stop', name: 'Bus stop' }));
  add(18, i => ({ amenity: 'parking', parking: i % 3 ? 'surface' : 'multi-storey', name: i % 3 ? undefined : `Garage ${i + 1}` }));
  return els;
}

export async function installMocks(page, { fail = [] } = {}) {
  const failing = host => fail.some(f => host.includes(f));
  for (const f of fail.filter(f => f.endsWith('.json'))) {
    await page.route(`**/data/${f}`, route => route.fulfill({ status: 502, body: 'bad gateway' }));
  }
  await page.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, async route => {
    const url = new URL(route.request().url());
    const host = url.host;
    if (failing(host) || fail.some(f => url.pathname.includes(f))) return route.fulfill({ status: 502, body: 'bad gateway', headers: { 'access-control-allow-origin': '*' } });
    if (host === 'tiles.openfreemap.org') {
      return json(route, { version: 8, sources: {}, layers: [{ id: 'bg', type: 'background', paint: { 'background-color': '#ebe9e3' } }] });
    }
    if (host === 'photon.komoot.io') {
      if (url.pathname.startsWith('/reverse')) {
        const lat = +url.searchParams.get('lat');
        const p = PLACES.find(p => Math.abs(p.lat - lat) < 0.003) ?? PLACES[0];
        return json(route, { type: 'FeatureCollection', features: [feature(p)] });
      }
      const q = url.searchParams.get('q') ?? '';
      return json(route, { type: 'FeatureCollection', features: PLACES.filter(p => p.re.test(q)).map(feature) });
    }
    if (host === 'nominatim.openstreetmap.org') return json(route, []);
    if (host === 'valhalla1.openstreetmap.de') {
      const body = JSON.parse(url.searchParams.get('json'));
      const v = SPEED[body.costing] ?? 80;
      if (url.pathname === '/isochrone') {
        const { lat, lon } = body.locations[0];
        return json(route, { type: 'FeatureCollection', features: body.contours.map(c => ({ type: 'Feature', properties: { contour: c.time, metric: 'time' }, geometry: { type: 'Polygon', coordinates: [circle(lat, lon, c.time * v * 0.8)] } })).reverse() });
      }
      if (url.pathname === '/sources_to_targets') {
        const s = body.sources[0];
        return json(route, { sources_to_targets: [body.targets.map((t, i) => ({ from_index: 0, to_index: i, time: Math.round(hav(s, t) * 1.3 / v * 60 + 60), distance: hav(s, t) / 1000 }))] });
      }
    }
    if (host.startsWith('overpass')) {
      const q = decodeURIComponent((route.request().postData() ?? '').replace(/^data=/, ''));
      const m = /around:(\d+),([\d.-]+),([\d.-]+)/.exec(q);
      return json(route, { elements: m ? osmAround(+m[2], +m[3], +m[1]) : [] });
    }
    if (host === 'api-v3.mbta.com') {
      if (url.pathname === '/stops') {
        const lat = +url.searchParams.get('filter[latitude]'), lon = +url.searchParams.get('filter[longitude]');
        const names = ['Symphony', 'Northeastern University', 'Massachusetts Ave', 'Huntington Ave @ Opera Pl', 'Ruggles', 'Museum of Fine Arts'];
        return json(route, { data: names.map((n, i) => ({ id: `s${i}`, type: 'stop', attributes: { name: n, latitude: lat + (i - 2.5) * 0.0011, longitude: lon + (i % 2 ? 1 : -1) * 0.0012 * i, vehicle_type: i < 2 ? 0 : 3, location_type: i < 2 ? 1 : 0 } })) });
      }
      if (url.pathname === '/routes') {
        return json(route, { data: [
          { id: 'Green-E', attributes: { short_name: '', long_name: 'Green Line E', type: 0, color: '00843D' } },
          { id: 'Orange', attributes: { short_name: '', long_name: 'Orange Line', type: 1, color: 'ED8B00' } },
          { id: '39', attributes: { short_name: '39', long_name: 'Forest Hills - Back Bay', type: 3, color: 'FFC72C' } },
          { id: '1', attributes: { short_name: '1', long_name: 'Harvard - Nubian', type: 3, color: 'FFC72C' } },
        ] });
      }
    }
    if (host === 'data.boston.gov') {
      seed = 99;
      const sql = url.searchParams.get('sql');
      const [la0, la1] = /BETWEEN ([\d.]+) AND ([\d.]+)/.exec(sql).slice(1).map(Number);
      const lo = [...sql.matchAll(/BETWEEN (-[\d.]+) AND (-[\d.]+)/g)][0].slice(1).map(Number);
      const off = ['LARCENY SHOPLIFTING', 'LARCENY THEFT FROM BUILDING', 'VANDALISM', 'ASSAULT - SIMPLE', 'INVESTIGATE PERSON', 'LARCENY THEFT FROM MV - NON-ACCESSORY', 'BURGLARY - RESIDENTIAL', 'ROBBERY', 'SICK ASSIST', 'TRESPASSING', 'FRAUD - CREDIT CARD'];
      const records = Array.from({ length: 1400 }, (_, i) => {
        const cx = (la0 + la1) / 2 + 0.002, cy = (lo[0] + lo[1]) / 2 - 0.002;
        const g = () => (rnd() + rnd() + rnd() - 1.5) / 1.5;
        return { OFFENSE_DESCRIPTION: off[i % off.length], OCCURRED_ON_DATE: `2026-${String(1 + (i % 10)).padStart(2, '0')}-${String(1 + (i % 27)).padStart(2, '0')} 12:00:00+00`, Lat: String(cx + g() * (la1 - la0) / 2), Long: String(cy + g() * (lo[1] - lo[0]) / 2) };
      });
      return json(route, { success: true, result: { records } });
    }
    if (host === 'data.cambridgema.gov') {
      seed = 5;
      const centroids = Array.from({ length: 30 }, () => [42.373 + (rnd() - 0.5) * 0.03, -71.12 + (rnd() - 0.5) * 0.04]);
      const crimes = ['Larceny from Building', 'Shoplifting', 'Hit and Run', 'Simple Assault', 'Larceny from MV', 'Malicious Destruction', 'Aggravated Assault', 'Street Robbery'];
      return json(route, Array.from({ length: 2600 }, (_, i) => { const c = centroids[i % 30]; return { file_number: `2026-${i}`, date_of_report: '2026-09-01T10:00:00.000', crime: crimes[i % crimes.length], reporting_area: String(i % 30), location: { type: 'Point', coordinates: [c[1], c[0]] } }; }));
    }
    if (host === 'tiledimageservices.arcgis.com') {
      if (url.pathname.endsWith('/getSamples')) {
        const g = JSON.parse(new URLSearchParams(route.request().postData()).get('geometry'));
        return json(route, { samples: g.points.map((p, i) => { const road = Math.abs((p[1] - 42.34) * 3 + (p[0] + 71.088)); const db = 75 - road * 9000; return { locationId: i, value: String(db < 45 ? 0 : db.toFixed(1)) }; }) });
      }
      return route.fulfill({ status: 404, body: '' });
    }
    if (/tile\.openstreetmap\.org|fonts\./.test(host)) return route.fulfill({ status: 404, body: '' });
    return route.fulfill({ status: 404, body: 'unmocked ' + host });
  });
}
