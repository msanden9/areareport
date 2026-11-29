jest.mock('expo-sqlite/kv-store', () => {
  const m = new Map<string, string>();
  return { __esModule: true, default: { getItemSync: (k: string) => m.get(k) ?? null, setItemSync: (k: string, v: string) => void m.set(k, v) } };
});

import { getState, importShared, removePlace, saveApartment, savePlace, setPrimary } from '../store';

describe('saved places and listings', () => {
  it('stars the first place and keeps exactly one primary', () => {
    savePlace({ label: 'Work', address: '1 Kendall Sq', lat: 42.3663, lng: -71.0907 });
    savePlace({ label: 'Gym', address: '2 Main St', lat: 42.36, lng: -71.08 });
    let s = getState();
    expect(s.places.filter((p) => p.primary).map((p) => p.label)).toEqual(['Work']);
    expect(s.settings.primaryPrompted).toBe(true);

    setPrimary(s.places.find((p) => p.label === 'Gym')!.id);
    s = getState();
    expect(s.places.filter((p) => p.primary).map((p) => p.label)).toEqual(['Gym']);

    removePlace(s.places.find((p) => p.label === 'Gym')!.id);
    expect(getState().places).toMatchObject([{ label: 'Work', primary: true }]);
  });

  it('saves a shared listing once, with everything the plan asks for', () => {
    const a = saveApartment({ address: '496 Commonwealth Ave, Boston, MA 02215', lat: 42.34887, lng: -71.09514, listingUrl: 'https://www.apartments.com/x/', site: 'apartments.com' });
    expect(a).toMatchObject({ address: expect.any(String), lat: 42.34887, lng: -71.09514, listingUrl: 'https://www.apartments.com/x/', site: 'apartments.com', savedAt: expect.any(String) });
    saveApartment({ address: 'same listing again', lat: 1, lng: 1, listingUrl: 'https://www.apartments.com/x/' });
    expect(getState().apartments).toHaveLength(1);
  });

  it('imports a web share link without duplicating places', () => {
    importShared({ places: [{ id: 'x', label: 'Work', address: '1 Kendall Sq', lat: 42.3663, lng: -71.0907, primary: true }], apartments: [] });
    expect(getState().places).toHaveLength(1);
  });
});
