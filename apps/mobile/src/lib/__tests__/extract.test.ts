import { readFileSync } from 'fs';
import { join } from 'path';

import {
  addressFromText,
  addressFromUrl,
  extractFromHtml,
  firstUrl,
  resolveListing,
  siteOf,
  type Geocoder,
} from '../extract';

const fixture = (name: string) => readFileSync(join(__dirname, 'fixtures', name), 'utf8');

const okResponse = (body: string) =>
  ({ ok: true, status: 200, text: async () => body }) as unknown as Response;
const statusResponse = (status: number) =>
  ({ ok: false, status, text: async () => '' }) as unknown as Response;

describe('extractFromHtml', () => {
  it('reads the JSON-LD PostalAddress (and coordinates) from an apartments.com page', () => {
    const e = extractFromHtml(fixture('apartments-com.html'));
    expect(e).toEqual({
      address: '496 Commonwealth Ave, Boston, MA 02215',
      source: 'jsonld',
      geo: { lat: 42.34887, lng: -71.09514 },
      city: 'Boston',
    });
  });

  it('falls back to og:title on a Zillow page', () => {
    const e = extractFromHtml(fixture('zillow.html'));
    expect(e).toEqual({ address: '12 Elm St APT 3, Somerville, MA 02143', source: 'og:title' });
  });

  it('returns undefined for a page with no address', () => {
    expect(extractFromHtml(fixture('no-address.html'))).toBeUndefined();
  });

  it('uses <title> when there is no og:title', () => {
    const html = '<html><head><title>88 Beacon St, Boston, MA 02108 - Rentals</title></head></html>';
    expect(extractFromHtml(html)).toEqual({ address: '88 Beacon St, Boston, MA 02108', source: 'title' });
  });

  it('survives broken JSON-LD and decodes entities', () => {
    const html =
      '<script type="application/ld+json">{not json</script>' +
      '<meta property="og:title" content="7 O&#39;Brien Hwy, Cambridge, MA 02141 &amp; more">';
    expect(extractFromHtml(html)?.address).toBe("7 O'Brien Hwy, Cambridge, MA 02141");
  });
});

describe('text and URL helpers', () => {
  it('finds addresses only when they look like one', () => {
    expect(addressFromText('Find apartments for rent near you')).toBeUndefined();
    expect(addressFromText('The Kenmore Apartments - Boston, MA')).toBeUndefined();
    expect(addressFromText('Unit at 45-47 Elm St, Cambridge, MA')).toBe('45-47 Elm St, Cambridge, MA');
  });

  it('reads a Zillow URL slug', () => {
    expect(addressFromUrl('https://www.zillow.com/homedetails/12-Elm-St-APT-3-Somerville-MA-02143/2077251_zpid/')).toBe(
      '12 Elm St APT 3 Somerville, MA 02143',
    );
    expect(addressFromUrl('https://www.apartments.com/the-kenmore-boston-ma/k3x9p2b/')).toBeUndefined();
  });

  it('normalises site names and pulls URLs out of shared text', () => {
    expect(siteOf('https://www.apartments.com/x/')).toBe('apartments.com');
    expect(siteOf('https://m.zillow.com/x')).toBe('zillow.com');
    expect(firstUrl('Check this out: https://www.apartments.com/the-kenmore-boston-ma/k3x9p2b/.')).toBe(
      'https://www.apartments.com/the-kenmore-boston-ma/k3x9p2b/',
    );
    expect(firstUrl('no link here')).toBeUndefined();
  });
});

describe('resolveListing', () => {
  const geocode: jest.MockedFunction<Geocoder> = jest.fn(async (q: string) =>
    q.includes('Elm') ? { label: q, lat: 42.38, lng: -71.1 } : undefined,
  );
  beforeEach(() => geocode.mockClear());

  it('uses JSON-LD coordinates without geocoding', async () => {
    const fetchImpl = jest.fn(async () => okResponse(fixture('apartments-com.html'))) as unknown as typeof fetch;
    const r = await resolveListing('https://www.apartments.com/the-kenmore-boston-ma/k3x9p2b/', { fetchImpl, geocode });
    expect(r).toEqual({
      status: 'found',
      listing: {
        address: '496 Commonwealth Ave, Boston, MA 02215',
        lat: 42.34887,
        lng: -71.09514,
        listingUrl: 'https://www.apartments.com/the-kenmore-boston-ma/k3x9p2b/',
        site: 'apartments.com',
        source: 'jsonld',
        city: 'Boston',
      },
    });
    expect(geocode).not.toHaveBeenCalled();
  });

  it('geocodes the og:title address', async () => {
    const fetchImpl = jest.fn(async () => okResponse(fixture('zillow.html'))) as unknown as typeof fetch;
    const r = await resolveListing('https://www.zillow.com/homedetails/x/1_zpid/', { fetchImpl, geocode });
    expect(r.status).toBe('found');
    expect(geocode).toHaveBeenCalledWith('12 Elm St APT 3, Somerville, MA 02143');
  });

  it('falls back to the URL slug when the site blocks the fetch', async () => {
    const fetchImpl = jest.fn(async () => statusResponse(403)) as unknown as typeof fetch;
    const r = await resolveListing('https://www.zillow.com/homedetails/12-Elm-St-Somerville-MA-02143/1_zpid/', {
      fetchImpl,
      geocode,
    });
    expect(r.status === 'found' && r.listing.source).toBe('url');
  });

  it('asks the user when the page has no address', async () => {
    const fetchImpl = jest.fn(async () => okResponse(fixture('no-address.html'))) as unknown as typeof fetch;
    const r = await resolveListing('https://example.com/listing/42', { fetchImpl, geocode });
    expect(r).toMatchObject({ status: 'ask', site: 'example.com', reason: expect.stringMatching(/no address/) });
  });

  it('asks with the network error when the fetch fails outright', async () => {
    const fetchImpl = jest.fn(async () => {
      throw new Error('Network request failed');
    }) as unknown as typeof fetch;
    const r = await resolveListing('https://example.com/listing/42', { fetchImpl, geocode });
    expect(r).toMatchObject({ status: 'ask', reason: expect.stringMatching(/Network request failed/) });
  });

  it('prefers the share-sheet title when the page fetch fails', async () => {
    const fetchImpl = jest.fn(async () => statusResponse(403)) as unknown as typeof fetch;
    const r = await resolveListing('https://example.com/listing/42', {
      fetchImpl,
      geocode,
      shareMeta: { title: '12 Elm St, Somerville, MA 02143 | Rentals' },
    });
    expect(r.status === 'found' && r.listing.source).toBe('share-title');
  });

  it("reads the JSON-LD Safari handed over and skips the fetch entirely", async () => {
    const fetchImpl = jest.fn(async () => statusResponse(403)) as unknown as typeof fetch;
    const ld = fixture('apartments-com.html').match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)!
      .map((s) => s.replace(/^<script[^>]*>|<\/script>$/g, ''));
    const r = await resolveListing('https://www.apartments.com/the-kenmore-boston-ma/k3x9p2b/', {
      fetchImpl,
      geocode,
      shareMeta: { title: 'The Kenmore Apartments - Boston, MA', 'areareport:ldjson': JSON.stringify(ld) },
    });
    expect(r).toMatchObject({ status: 'found', listing: { address: '496 Commonwealth Ave, Boston, MA 02215', lat: 42.34887, source: 'jsonld' } });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it('keeps the guess as a hint when geocoding finds nothing', async () => {
    const fetchImpl = jest.fn(async () =>
      okResponse('<title>1 Nowhere Rd, Faketown, MA 01000</title>'),
    ) as unknown as typeof fetch;
    const r = await resolveListing('https://example.com/l/1', { fetchImpl, geocode });
    expect(r).toMatchObject({ status: 'ask', hint: '1 Nowhere Rd, Faketown, MA 01000' });
  });
});
