// Saved listings, places and settings. Persisted on the phone with expo-sqlite's kv-store
// (no account, like the web app's localStorage). A tiny external store + useSyncExternalStore.
import Storage from 'expo-sqlite/kv-store';
import { useSyncExternalStore } from 'react';

import type { Place, SavedApartment, TravelMode } from '@areareport/core';

export interface Settings {
  radiusMin: number;
  mode: TravelMode;
  /** The first-run "add your primary place" prompt was shown (saved or skipped). */
  primaryPrompted: boolean;
  /** Last address viewed, so the app reopens where you left it. */
  last?: { address: string; lat: number; lng: number; city?: string; aptId?: string };
}

export interface State {
  apartments: SavedApartment[];
  places: Place[];
  settings: Settings;
}

const KEY = 'areareport:v1';
export const DEFAULT_SETTINGS: Settings = { radiusMin: 15, mode: 'walk', primaryPrompted: false };
const EMPTY: State = { apartments: [], places: [], settings: DEFAULT_SETTINGS };

function load(): State {
  try {
    const raw = Storage.getItemSync(KEY);
    if (!raw) return EMPTY;
    const s = JSON.parse(raw) as Partial<State>;
    return {
      apartments: Array.isArray(s.apartments) ? s.apartments : [],
      places: Array.isArray(s.places) ? s.places : [],
      settings: { ...DEFAULT_SETTINGS, ...(s.settings ?? {}) },
    };
  } catch {
    return EMPTY;
  }
}

let state: State | null = null;
const listeners = new Set<() => void>();

export function getState(): State {
  if (!state) state = load();
  return state;
}

function setState(next: State) {
  state = next;
  try {
    Storage.setItemSync(KEY, JSON.stringify(next));
  } catch {
    /* storage full / unavailable: keep in memory for this session */
  }
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function useStore<T>(select: (s: State) => T): T {
  return useSyncExternalStore(subscribe, () => select(getState()));
}

export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

// --- apartments -----------------------------------------------------------

export function saveApartment(a: Omit<SavedApartment, 'id' | 'savedAt'> & Partial<Pick<SavedApartment, 'id' | 'savedAt'>>) {
  const s = getState();
  const same = (x: SavedApartment) =>
    (a.listingUrl && x.listingUrl === a.listingUrl) || (Math.abs(x.lat - a.lat) < 1e-5 && Math.abs(x.lng - a.lng) < 1e-5);
  const existing = s.apartments.find(same);
  const apt: SavedApartment = {
    ...existing,
    ...a,
    id: existing?.id ?? a.id ?? newId(),
    savedAt: a.savedAt ?? new Date().toISOString(),
  };
  setState({ ...s, apartments: [apt, ...s.apartments.filter((x) => x.id !== apt.id)] });
  return apt;
}

export function removeApartment(id: string) {
  const s = getState();
  setState({ ...s, apartments: s.apartments.filter((a) => a.id !== id) });
}

// --- places ----------------------------------------------------------------

export function savePlace(p: Omit<Place, 'id' | 'primary'> & { id?: string; primary?: boolean }) {
  const s = getState();
  const id = p.id ?? newId();
  const makePrimary = p.primary ?? !s.places.some((x) => x.primary);
  let places = s.places.filter((x) => x.id !== id);
  if (makePrimary) places = places.map((x) => ({ ...x, primary: false }));
  places = [...places, { ...p, id, primary: makePrimary }];
  setState({ ...s, places, settings: { ...s.settings, primaryPrompted: true } });
}

export function setPrimary(id: string) {
  const s = getState();
  setState({ ...s, places: s.places.map((x) => ({ ...x, primary: x.id === id })) });
}

export function removePlace(id: string) {
  const s = getState();
  let places = s.places.filter((x) => x.id !== id);
  if (places.length && !places.some((x) => x.primary)) places = places.map((x, i) => ({ ...x, primary: i === 0 }));
  setState({ ...s, places });
}

// --- settings --------------------------------------------------------------

export function updateSettings(patch: Partial<Settings>) {
  const s = getState();
  setState({ ...s, settings: { ...s.settings, ...patch } });
}

/** Merge places/apartments decoded from a web share link (dedupes by coordinates). */
export function importShared(data: { apartments?: SavedApartment[]; places?: Place[] }) {
  data.places?.forEach((p) => {
    const s = getState();
    if (!s.places.some((x) => Math.abs(x.lat - p.lat) < 1e-5 && Math.abs(x.lng - p.lng) < 1e-5)) {
      savePlace({ ...p, id: undefined, primary: p.primary && !s.places.some((x) => x.primary) });
    }
  });
  data.apartments?.forEach((a) => saveApartment({ ...a, id: undefined }));
}
