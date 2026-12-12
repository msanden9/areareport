import { decodeShareHash, encodeShareUrl, WEB_URL } from '../sharelink';

describe('share link (core codec)', () => {
  it('builds a web-app URL that round-trips', () => {
    const url = encodeShareUrl({
      apartments: [{ id: 'a', address: '496 Commonwealth Ave, Boston, MA 02215', lat: 42.34887, lng: -71.09514, listingUrl: 'https://www.apartments.com/x/', savedAt: '2026-11-29T00:00:00Z' }],
      places: [{ id: 'p', label: 'Work', address: '1 Kendall Sq', lat: 42.3663, lng: -71.0907, primary: true }],
    });
    expect(url.startsWith(`${WEB_URL}#s=`)).toBe(true);
    const back = decodeShareHash(url.slice(url.indexOf('#') + 1))!;
    expect(back.apartments[0]).toMatchObject({ address: '496 Commonwealth Ave, Boston, MA 02215', site: 'apartments.com' });
    expect(back.places[0]).toMatchObject({ label: 'Work', primary: true });
  });
});

describe('web app hash forms', () => {
  it('reads the web app #r= (current report) link', () => {
    const { encodeShare } = jest.requireActual('@areareport/core') as typeof import('@areareport/core');
    const payload = encodeShare({ apartments: [], places: [], current: { address: '1 Kenmore Sq', lat: 42.349, lng: -71.095 } });
    expect(decodeShareHash(`r=${payload}`)?.current).toMatchObject({ address: '1 Kenmore Sq' });
  });
});
