// Address extraction from a shared listing link.
// Pure parsing lives in `extractFromHtml` / `addressFromUrl` (no network, fully tested);
// `resolveListing` is the thin wrapper that fetches the page and geocodes.
// Order (PLAN.md): JSON-LD PostalAddress → og:title / <title> → (URL slug) → ask the user.

export type AddressSource = 'jsonld' | 'meta' | 'og:title' | 'title' | 'share-title' | 'url' | 'typed';

export interface Extracted {
  address: string;
  source: AddressSource;
  /** Present when the page itself carried coordinates (JSON-LD GeoCoordinates). */
  geo?: { lat: number; lng: number };
  city?: string;
}

export interface ResolvedListing {
  address: string;
  lat: number;
  lng: number;
  listingUrl: string;
  site: string;
  source: AddressSource;
  city?: string;
}

export type ResolveResult =
  | { status: 'found'; listing: ResolvedListing }
  /** Nothing usable: the UI asks the user to type the address. `hint` pre-fills it when we have a guess. */
  | { status: 'ask'; listingUrl: string; site: string; reason: string; hint?: string };

// ---------------------------------------------------------------------------
// Small HTML helpers (regex based: listing pages are huge and RN has no DOMParser).

const ENTITIES: Record<string, string> = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'", '#x27': "'", '#47': '/', '#x2F': '/',
};

export function decodeEntities(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (m, code: string) => {
    const lower = code.toLowerCase();
    if (lower in ENTITIES) return ENTITIES[lower];
    if (lower.startsWith('#x')) return String.fromCodePoint(parseInt(lower.slice(2), 16));
    if (lower.startsWith('#')) return String.fromCodePoint(parseInt(lower.slice(1), 10));
    return m;
  });
}

const clean = (s: string) => decodeEntities(s).replace(/\s+/g, ' ').trim();

function attr(tag: string, name: string): string | undefined {
  const m = tag.match(new RegExp(`\\b${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s>]+))`, 'i'));
  return m ? (m[2] ?? m[3] ?? m[4]) : undefined;
}

/** Content of <meta property|name="key" content="…">, attribute order independent. */
export function metaContent(html: string, key: string): string | undefined {
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    const k = attr(tag, 'property') ?? attr(tag, 'name') ?? attr(tag, 'itemprop');
    if (k && k.toLowerCase() === key.toLowerCase()) {
      const c = attr(tag, 'content');
      if (c && c.trim()) return clean(c);
    }
  }
  return undefined;
}

export function titleTag(html: string): string | undefined {
  const m = html.match(/<title\b[^>]*>([\s\S]*?)<\/title>/i);
  return m && m[1].trim() ? clean(m[1]) : undefined;
}

// ---------------------------------------------------------------------------
// JSON-LD

function jsonLdBlocks(html: string): unknown[] {
  const out: unknown[] = [];
  const re = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    const raw = m[1].trim().replace(/^<!\[CDATA\[|\]\]>$/g, '');
    try {
      out.push(JSON.parse(raw));
    } catch {
      // Some sites emit several objects or trailing commas; try a lenient pass.
      try {
        out.push(JSON.parse(raw.replace(/,\s*([}\]])/g, '$1')));
      } catch {
        /* skip unparseable block */
      }
    }
  }
  return out;
}

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown): string | undefined =>
  typeof v === 'string' && v.trim() ? clean(v) : typeof v === 'number' ? String(v) : isObj(v) && typeof v.name === 'string' ? clean(v.name) : undefined;

function typeIs(o: Obj, t: string): boolean {
  const ty = o['@type'];
  return ty === t || (Array.isArray(ty) && ty.includes(t));
}

function formatPostal(o: Obj): string | undefined {
  const street = str(o.streetAddress);
  if (!street) return undefined;
  const city = str(o.addressLocality);
  const region = str(o.addressRegion);
  const zip = str(o.postalCode);
  const tail = [region, zip].filter(Boolean).join(' ');
  return [street, city, tail].filter(Boolean).join(', ');
}

function num(v: unknown): number | undefined {
  const n = typeof v === 'string' ? parseFloat(v) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) ? n : undefined;
}

/** Walks every JSON-LD object; returns the first PostalAddress with a street, plus any nearby GeoCoordinates. */
export function addressFromJsonLd(html: string): Extracted | undefined {
  let found: Extracted | undefined;
  let geo: { lat: number; lng: number } | undefined;

  const visit = (v: unknown, depth: number) => {
    if (depth > 12 || v == null) return;
    if (Array.isArray(v)) return v.forEach((x) => visit(x, depth + 1));
    if (!isObj(v)) return;
    if (!found && (typeIs(v, 'PostalAddress') || 'streetAddress' in v)) {
      const a = formatPostal(v);
      if (a) found = { address: a, source: 'jsonld', ...(str(v.addressLocality) ? { city: str(v.addressLocality) } : {}) };
    }
    if (!geo && (typeIs(v, 'GeoCoordinates') || ('latitude' in v && 'longitude' in v))) {
      const lat = num(v.latitude);
      const lng = num(v.longitude);
      if (lat !== undefined && lng !== undefined && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat || lng)) {
        geo = { lat, lng };
      }
    }
    for (const k of Object.keys(v)) if (k !== '@context') visit(v[k], depth + 1);
  };
  jsonLdBlocks(html).forEach((b) => visit(b, 0));
  return found ? { ...found, geo } : undefined;
}

// ---------------------------------------------------------------------------
// Address-shaped text in titles

const STATES =
  'AL|AK|AZ|AR|CA|CO|CT|DE|DC|FL|GA|HI|ID|IL|IN|IA|KS|KY|LA|ME|MD|MA|MI|MN|MS|MO|MT|NE|NV|NH|NJ|NM|NY|NC|ND|OH|OK|OR|PA|RI|SC|SD|TN|TX|UT|VT|VA|WA|WV|WI|WY';

// "123 Main St, Boston, MA 02115", "45-47 Elm St #2, Cambridge, MA", "1 Kenmore Sq, Boston, MA 02215"
const ADDRESS_RE = new RegExp(
  String.raw`\b(\d+[A-Za-z]?(?:-\d+[A-Za-z]?)?\s+[A-Za-z0-9.'#\- ]+?,\s*[A-Za-z.'\- ]+?,\s*(?:${STATES})\b(?:\s+\d{5}(?:-\d{4})?)?)`,
);

/** Finds an address inside free text such as a page title; undefined when none is present. */
export function addressFromText(text: string | undefined): string | undefined {
  if (!text) return undefined;
  const t = clean(text);
  const m = t.match(ADDRESS_RE);
  return m ? m[1].replace(/\s+/g, ' ').trim() : undefined;
}

export function extractFromHtml(html: string): Extracted | undefined {
  const ld = addressFromJsonLd(html);
  if (ld) return ld;

  const street = metaContent(html, 'og:street-address') ?? metaContent(html, 'place:street_address');
  if (street) {
    const city = metaContent(html, 'og:locality');
    const region = metaContent(html, 'og:region');
    const zip = metaContent(html, 'og:postal-code');
    const tail = [region, zip].filter(Boolean).join(' ');
    return { address: [street, city, tail].filter(Boolean).join(', '), source: 'meta' };
  }

  const og = addressFromText(metaContent(html, 'og:title') ?? metaContent(html, 'twitter:title'));
  if (og) return { address: og, source: 'og:title' };

  const title = addressFromText(titleTag(html));
  if (title) return { address: title, source: 'title' };

  return undefined;
}

// ---------------------------------------------------------------------------
// URL helpers

export function siteOf(url: string): string {
  const m = url.match(/^[a-z]+:\/\/([^/?#:]+)/i);
  return m ? m[1].toLowerCase().replace(/^(www|m)\./, '') : '';
}

/**
 * Address in the URL slug, e.g. zillow.com/homedetails/123-Main-St-Boston-MA-02115/1234_zpid/.
 * Used when the page can't be fetched (bot walls) — it's pure and works offline.
 */
export function addressFromUrl(url: string): string | undefined {
  let path: string;
  try {
    path = decodeURIComponent(url.replace(/^[a-z]+:\/\/[^/]+/i, '').split(/[?#]/)[0]);
  } catch {
    return undefined;
  }
  const re = new RegExp(String.raw`(?:^|/)(\d+[A-Za-z]?(?:-[A-Za-z0-9]+)+?)-([A-Za-z]+(?:-[A-Za-z]+)*)-(${STATES})-(\d{5})(?:/|$|-)`, 'i');
  for (const seg of path.split('/').filter(Boolean)) {
    const m = ('/' + seg + '/').match(re);
    if (m) {
      const words = (s: string) => s.split('-').join(' ');
      // The street/city split is ambiguous in a slug; Photon is forgiving, so keep it as one line.
      return `${words(m[1])} ${words(m[2])}, ${m[3].toUpperCase()} ${m[4]}`;
    }
  }
  return undefined;
}

/** First http(s) URL in a blob of shared text. */
export function firstUrl(text: string | null | undefined): string | undefined {
  if (!text) return undefined;
  const m = text.match(/https?:\/\/[^\s<>"']+/i);
  return m ? m[0].replace(/[),.;!?]+$/, '') : undefined;
}

// ---------------------------------------------------------------------------
// Network wrapper

export interface GeocodeHit {
  label: string;
  lat: number;
  lng: number;
  city?: string;
}
export type Geocoder = (query: string, signal?: AbortSignal) => Promise<GeocodeHit | undefined>;

export interface ResolveOptions {
  fetchImpl?: typeof fetch;
  geocode: Geocoder;
  /**
   * Page metadata the iOS share extension read inside Safari: `title`, every <meta> tag, and
   * `areareport:ldjson` (the page's JSON-LD, injected by our preprocessor JS in app.json).
   * Lets us find the address even when the site blocks our own fetch.
   */
  shareMeta?: Record<string, string | undefined>;
  timeoutMs?: number;
}

// A normal iPhone Safari UA: listing sites serve bots a 403 page.
const PHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1';

export async function fetchListingHtml(url: string, fetchImpl: typeof fetch = fetch, timeoutMs = 12000): Promise<string> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetchImpl(url, {
      headers: { 'User-Agent': PHONE_UA, Accept: 'text/html,application/xhtml+xml', 'Accept-Language': 'en-US,en;q=0.9' },
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } finally {
    clearTimeout(timer);
  }
}

const escapeAttr = (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** Rebuilds a tiny HTML document from share-sheet metadata so the same extractor runs on it. */
export function htmlFromShareMeta(meta: Record<string, string | undefined> | null | undefined): string {
  if (!meta) return '';
  let html = '';
  let ld: unknown;
  try {
    ld = meta['areareport:ldjson'] ? JSON.parse(meta['areareport:ldjson']) : undefined;
  } catch {
    ld = undefined;
  }
  if (Array.isArray(ld)) {
    for (const t of ld) if (typeof t === 'string') html += `<script type="application/ld+json">${t.replace(/<\/script/gi, '')}</script>`;
  }
  for (const [k, v] of Object.entries(meta)) {
    if (!v || k === 'areareport:ldjson') continue;
    if (k === 'title') html += `<title>${escapeAttr(v)}</title>`;
    else html += `<meta property="${escapeAttr(k)}" content="${escapeAttr(v)}">`;
  }
  return html;
}

export async function resolveListing(url: string, opts: ResolveOptions): Promise<ResolveResult> {
  const site = siteOf(url);
  const candidates: Extracted[] = [];
  let fetchError: string | undefined;

  // 1. What Safari already saw (no network, survives bot walls).
  const fromShare = extractFromHtml(htmlFromShareMeta(opts.shareMeta));
  if (fromShare) candidates.push({ ...fromShare, source: fromShare.source === 'jsonld' ? 'jsonld' : 'share-title' });

  // 2. Fetch the page on the phone.
  if (!candidates.some((c) => c.source === 'jsonld')) {
    try {
      const html = await fetchListingHtml(url, opts.fetchImpl, opts.timeoutMs);
      const e = extractFromHtml(html);
      if (e) candidates.unshift(e);
    } catch (err) {
      fetchError = err instanceof Error ? err.message : String(err);
    }
  }
  // 3. The URL slug (Zillow and friends put the address there).
  const slug = addressFromUrl(url);
  if (slug) candidates.push({ address: slug, source: 'url' });

  for (const c of candidates) {
    if (c.geo) {
      return {
        status: 'found',
        listing: { address: c.address, ...c.geo, listingUrl: url, site, source: c.source, ...(c.city ? { city: c.city } : {}) },
      };
    }
    try {
      const hit = await opts.geocode(c.address);
      if (hit) {
        return {
          status: 'found',
          listing: {
            address: c.address,
            lat: hit.lat,
            lng: hit.lng,
            listingUrl: url,
            site,
            source: c.source,
            ...(c.city || hit.city ? { city: c.city ?? hit.city } : {}),
          },
        };
      }
    } catch {
      /* try the next candidate */
    }
  }

  return {
    status: 'ask',
    listingUrl: url,
    site,
    hint: candidates[0]?.address,
    reason: candidates.length
      ? "Found an address but couldn't place it on the map."
      : fetchError
        ? `Couldn't read the listing page (${fetchError}).`
        : 'The listing page has no address we can read.',
  };
}
