import { parseShare } from '../shareIntent';

describe('parseShare', () => {
  it('takes the webUrl from Safari / the apartments.com app', () => {
    expect(
      parseShare({
        type: 'weburl',
        webUrl: 'https://www.apartments.com/the-kenmore-boston-ma/k3x9p2b/',
        text: 'https://www.apartments.com/the-kenmore-boston-ma/k3x9p2b/',
        meta: { title: 'The Kenmore Apartments - Boston, MA' },
      }),
    ).toEqual({
      kind: 'listing',
      url: 'https://www.apartments.com/the-kenmore-boston-ma/k3x9p2b/',
      site: 'apartments.com',
      meta: { title: 'The Kenmore Apartments - Boston, MA' },
    });
  });

  it('finds the link inside shared text', () => {
    expect(
      parseShare({ type: 'text', text: 'Check out this place on Zillow! https://www.zillow.com/homedetails/12-Elm-St/1_zpid/' }),
    ).toMatchObject({ kind: 'listing', site: 'zillow.com', url: 'https://www.zillow.com/homedetails/12-Elm-St/1_zpid/' });
  });

  it('recognises an AreaReport share link from the web app', () => {
    expect(parseShare({ webUrl: 'https://msanden9.github.io/areareport/#s=abc123' })).toEqual({
      kind: 'import',
      url: 'https://msanden9.github.io/areareport/#s=abc123',
      hash: 's=abc123',
    });
  });

  it('treats the web app\'s single-report link (#r=) as an import too', () => {
    expect(parseShare({ webUrl: 'https://msanden9.github.io/areareport/#r=xyz' })).toMatchObject({ kind: 'import', hash: 'r=xyz' });
  });

  it('passes plain text through so the user can confirm it as an address', () => {
    expect(parseShare({ type: 'text', text: '  12 Elm St, Somerville, MA  ' })).toEqual({
      kind: 'text',
      text: '12 Elm St, Somerville, MA',
    });
  });

  it('ignores empty shares', () => {
    expect(parseShare(null)).toEqual({ kind: 'none' });
    expect(parseShare({ type: 'media', text: '', webUrl: null })).toEqual({ kind: 'none' });
  });
});
