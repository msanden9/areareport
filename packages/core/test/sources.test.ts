import { describe, it, expect } from 'vitest';
import { socrataPoint, isCrime, isViolent } from '../src/services/crime';
import { featureToSuggestion } from '../src/services/photon';
import { crimeArea } from '../src/layers/crime';
import { bandsToRings } from '../src/layers/commute';
import { gridCells } from '../src/layers/noise';
import { circlePolygon } from '../src/geo';

// Shapes captured from the live services on 2026-11-29 (GitHub Actions probe).
describe('live response shapes', () => {
  it('reads Cambridge reporting-area centroids', () => {
    const row = { file_number: '2026-10114', crime: 'Shoplifting', location: '2200 Massachusetts Ave, Cambridge, MA', reporting_area_lat: '42.3954', reporting_area_lon: '-71.1269', reporting_area_location: { type: 'Point', coordinates: [-71.1268544, 42.3953845] } };
    expect(socrataPoint(row)).toEqual({ lat: 42.3953845, lng: -71.1268544 });
  });
  it('turns a Photon feature into an address with a city', () => {
    const f = { geometry: { coordinates: [-71.0880556, 42.338953] as [number, number] }, properties: { osm_value: 'university', housenumber: '360', name: 'Northeastern University', street: 'Huntington Avenue', district: 'Fenway-Kenmore', city: 'Boston', state: 'MA', postcode: '02115', countrycode: 'US' } };
    const s = featureToSuggestion(f);
    expect(s.city).toBe('Boston');
    expect(s.address).toBe('Northeastern University, 360 Huntington Avenue, Boston, MA 02115');
    expect(crimeArea(s.city)).toBe('boston');
  });
});

describe('crime coverage and classification', () => {
  it('maps cities and Boston neighbourhoods', () => {
    expect(crimeArea('Cambridge')).toBe('cambridge');
    expect(crimeArea('Somerville')).toBe('somerville');
    expect(crimeArea('Brookline')).toBe('brookline');
    expect(crimeArea('Jamaica Plain')).toBe('boston');
    expect(crimeArea('Newton')).toBe('none');
    expect(crimeArea(undefined)).toBe('none');
  });
  it('drops non-crime calls and flags violent ones', () => {
    expect(isCrime('SICK ASSIST')).toBe(false);
    expect(isCrime('INVESTIGATE PERSON')).toBe(false);
    expect(isCrime('LARCENY SHOPLIFTING')).toBe(true);
    expect(isViolent('ASSAULT - SIMPLE')).toBe(true);
    expect(isViolent('Aggravated Assault')).toBe(true);
    expect(isViolent('VANDALISM')).toBe(false);
  });
});

describe('map geometry', () => {
  it('makes commute bands into rings with scores', () => {
    const c = { lat: 42.35, lng: -71.08 };
    const rings = bandsToRings([10, 5].map(m => ({ ...circlePolygon(c, m * 100), properties: { minutes: m } })));
    expect(rings.map(r => r.properties!.minutes)).toEqual([10, 5]);
    const outer = rings[0].geometry.coordinates as number[][][][];
    expect(outer[0].length).toBe(2);            // exterior + hole for the 5-min band
    expect(rings[1].properties!.value).toBe(100);
  });
  it('draws only noise cells above the 45 dB floor', () => {
    const g = { south: 42, north: 42.01, west: -71.01, east: -71, rows: 2, cols: 2, values: [45, 60, 0, 75] };
    const cells = gridCells(g, Uint8Array.from(g.values), { lat: 42.005, lng: -71.005 }, 2000);
    expect(cells.map(c => c.properties!.db).sort()).toEqual([60, 75]);
    expect(cells.find(c => c.properties!.db === 75)!.properties!.value).toBe(0);
  });
});
