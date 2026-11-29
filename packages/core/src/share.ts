// Share-link codec: saved apartments, places and the open address go into the URL hash (no server).
import type { Place, SavedApartment, TravelMode } from './types';

export interface ShareState {
  apartments: SavedApartment[];
  places: Place[];
  current?: { address: string; lat: number; lng: number; city?: string };
  mode?: TravelMode;
  radiusMin?: number;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';

function utf8Encode(s: string): number[] {
  const out: number[] = [];
  for (const ch of s) {
    let c = ch.codePointAt(0)!;
    if (c < 0x80) out.push(c);
    else if (c < 0x800) out.push(0xc0 | (c >> 6), 0x80 | (c & 63));
    else if (c < 0x10000) out.push(0xe0 | (c >> 12), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
    else out.push(0xf0 | (c >> 18), 0x80 | ((c >> 12) & 63), 0x80 | ((c >> 6) & 63), 0x80 | (c & 63));
  }
  return out;
}

function utf8Decode(b: number[]): string {
  let s = '';
  for (let i = 0; i < b.length;) {
    const c = b[i++];
    let cp: number;
    if (c < 0x80) cp = c;
    else if (c < 0xe0) cp = ((c & 31) << 6) | (b[i++] & 63);
    else if (c < 0xf0) cp = ((c & 15) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
    else cp = ((c & 7) << 18) | ((b[i++] & 63) << 12) | ((b[i++] & 63) << 6) | (b[i++] & 63);
    s += String.fromCodePoint(cp);
  }
  return s;
}

export function base64UrlEncode(s: string): string {
  const b = utf8Encode(s);
  let out = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out += B64[(n >> 18) & 63] + B64[(n >> 12) & 63];
    if (i + 1 < b.length) out += B64[(n >> 6) & 63];
    if (i + 2 < b.length) out += B64[n & 63];
  }
  return out;
}

export function base64UrlDecode(s: string): string {
  const b: number[] = [];
  let buf = 0, bits = 0;
  for (const ch of s) {
    const v = B64.indexOf(ch);
    if (v < 0) throw new Error('bad base64');
    buf = (buf << 6) | v; bits += 6;
    if (bits >= 8) { bits -= 8; b.push((buf >> bits) & 255); }
  }
  return utf8Decode(b);
}

const r5 = (n: number) => Math.round(n * 1e5) / 1e5;

/** Compact, versioned payload. Field names are short to keep URLs small. */
export function encodeShare(st: ShareState): string {
  const payload = {
    v: 1,
    a: st.apartments.map(a => [a.address, r5(a.lat), r5(a.lng), a.listingUrl ?? '', a.city ?? '', a.note ?? '']),
    p: st.places.map(p => [p.label, p.address, r5(p.lat), r5(p.lng), p.primary ? 1 : 0]),
    c: st.current ? [st.current.address, r5(st.current.lat), r5(st.current.lng), st.current.city ?? ''] : undefined,
    m: st.mode, r: st.radiusMin,
  };
  return base64UrlEncode(JSON.stringify(payload));
}

function siteOf(url: string): string | undefined {
  const m = /^https?:\/\/(?:www\.)?([^/]+)/i.exec(url);
  return m?.[1];
}

export function decodeShare(s: string): ShareState | null {
  try {
    const d = JSON.parse(base64UrlDecode(s));
    if (!d || d.v !== 1) return null;
    const apartments: SavedApartment[] = (d.a ?? []).map((a: unknown[], i: number) => {
      const listingUrl = String(a[3] || '') || undefined;
      return {
        id: `s${i}-${String(a[0]).slice(0, 12)}`, address: String(a[0]), lat: +(a[1] as number), lng: +(a[2] as number),
        listingUrl, site: listingUrl ? siteOf(listingUrl) : undefined, city: String(a[4] || '') || undefined,
        note: String(a[5] || '') || undefined, savedAt: new Date(0).toISOString(),
      };
    });
    const places: Place[] = (d.p ?? []).map((p: unknown[], i: number) => ({
      id: `p${i}-${String(p[0]).slice(0, 12)}`, label: String(p[0]), address: String(p[1]),
      lat: +(p[2] as number), lng: +(p[3] as number), primary: p[4] === 1,
    }));
    const current = d.c ? { address: String(d.c[0]), lat: +d.c[1], lng: +d.c[2], city: String(d.c[3] || '') || undefined } : undefined;
    return { apartments, places, current, mode: d.m, radiusMin: typeof d.r === 'number' ? d.r : undefined };
  } catch { return null; }
}

/** URL-hash form both apps use: `#s=<payload>` (other `k=v` pairs may sit beside it). */
export const SHARE_PARAM = 's';

export function shareHash(st: ShareState): string {
  return `${SHARE_PARAM}=${encodeShare(st)}`;
}

/** Reads a share hash. Accepts `#s=<payload>`, a bare `#<payload>`, or the payload in any `k=v` pair. */
export function parseShareHash(hash: string): ShareState | null {
  const h = hash.replace(/^#/, '');
  if (!h) return null;
  const pairs = h.split('&').map(kv => kv.split('=')) as [string, string | undefined][];
  const preferred = pairs.find(([k]) => k === SHARE_PARAM)?.[1];
  for (const cand of [preferred, ...pairs.map(([k, v]) => v ?? k)]) {
    if (cand && /^[A-Za-z0-9_-]+$/.test(cand)) {
      const st = decodeShare(cand);
      if (st) return st;
    }
  }
  return null;
}
