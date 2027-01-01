import { describe, it, expect } from 'vitest';
import { encodeShare, decodeShare, base64UrlEncode, base64UrlDecode, shareHash, parseShareHash } from '../src/share';

describe('share link', () => {
  it('round-trips apartments, places, current address and settings', () => {
    const st = {
      apartments: [
        { id: 'a1', address: '360 Huntington Ave, Boston, MA 02115', lat: 42.340723, lng: -71.088759, listingUrl: 'https://www.apartments.com/x/abc/', site: 'apartments.com', city: 'Boston', note: 'top floor — café nearby', savedAt: '2026-11-29T00:00:00Z' },
        { id: 'a2', address: '9 Harvard St, Brookline, MA', lat: 42.3318, lng: -71.1212, savedAt: '2026-11-29T00:00:00Z' },
      ],
      places: [{ id: 'p1', label: 'Work', address: '1 Kendall Sq, Cambridge', lat: 42.3663, lng: -71.0907, primary: true }],
      current: { address: '360 Huntington Ave, Boston, MA 02115', lat: 42.340723, lng: -71.088759, city: 'Boston' },
      mode: 'bike' as const, radiusMin: 20,
    };
    const enc = encodeShare(st);
    expect(enc).toMatch(/^[A-Za-z0-9_-]+$/);
    const dec = decodeShare(enc)!;
    expect(dec.apartments.map(a => [a.address, a.lat, a.lng, a.listingUrl, a.city, a.note])).toEqual([
      ['360 Huntington Ave, Boston, MA 02115', 42.34072, -71.08876, 'https://www.apartments.com/x/abc/', 'Boston', 'top floor — café nearby'],
      ['9 Harvard St, Brookline, MA', 42.3318, -71.1212, undefined, undefined, undefined],
    ]);
    expect(dec.apartments[0].site).toBe('apartments.com');
    expect(dec.places[0]).toMatchObject({ label: 'Work', primary: true, lat: 42.3663 });
    expect(dec.current).toMatchObject({ address: st.current.address, city: 'Boston' });
    expect(dec.mode).toBe('bike');
    expect(dec.radiusMin).toBe(20);
  });
  it('base64url handles unicode', () => {
    for (const s of ['', 'a', 'ab', 'abc', 'Café ☕ 🏠 Straße']) expect(base64UrlDecode(base64UrlEncode(s))).toBe(s);
  });
  it('rejects garbage', () => {
    expect(decodeShare('!!!')).toBeNull();
    expect(decodeShare(base64UrlEncode('{"v":9}'))).toBeNull();
  });
  it('reads the URL-hash form in its accepted shapes', () => {
    const st = { apartments: [], places: [{ id: 'p', label: 'Work', address: 'x', lat: 42.36, lng: -71.09, primary: true }] };
    const h = shareHash(st);
    expect(h.startsWith('s=')).toBe(true);
    for (const form of [`#${h}`, h, `#${encodeShare(st)}`, `#x=1&${h}`]) {
      expect(parseShareHash(form)?.places[0].label).toBe('Work');
    }
    expect(parseShareHash('#')).toBeNull();
    expect(parseShareHash('#s=garbage')).toBeNull();
  });
});
