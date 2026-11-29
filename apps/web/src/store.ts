// Browser persistence: saved apartments, places and prefs in localStorage; the open report and shares in the URL hash.
import { encodeShare, decodeShare, type Place, type SavedApartment, type ShareState, type TravelMode, type LayerId } from '@areareport/core';

const K = { places: 'ar.places', apts: 'ar.apartments', prefs: 'ar.prefs', scores: 'ar.scores' };

function read<T>(key: string, fallback: T): T {
  try { const raw = localStorage.getItem(key); return raw ? (JSON.parse(raw) as T) : fallback; } catch { return fallback; }
}
function write(key: string, v: unknown): void {
  try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* storage blocked or full */ }
}

export interface Prefs { radiusMin: number; mode: TravelMode; prompted: boolean; layer: LayerId }
export const DEFAULT_PREFS: Prefs = { radiusMin: 15, mode: 'walk', prompted: false, layer: 'commute' };

export const loadPlaces = () => read<Place[]>(K.places, []);
export const savePlaces = (p: Place[]) => write(K.places, p);
export const loadApartments = () => read<SavedApartment[]>(K.apts, []);
export const saveApartments = (a: SavedApartment[]) => write(K.apts, a);
export const loadPrefs = (): Prefs => ({ ...DEFAULT_PREFS, ...read<Partial<Prefs>>(K.prefs, {}) });
export const savePrefs = (p: Prefs) => write(K.prefs, p);

/** Last computed sub-scores per apartment id, for the compare view. */
export interface ScoreSnapshot { overall: number | null; scores: Partial<Record<LayerId, number | null>>; at: string; radiusMin: number; mode: TravelMode }
export const loadScores = () => read<Record<string, ScoreSnapshot>>(K.scores, {});
export const saveScores = (s: Record<string, ScoreSnapshot>) => write(K.scores, s);

export const uid = () => Math.random().toString(36).slice(2, 10);

export interface Current { address: string; lat: number; lng: number; city?: string }

/** Reads `#s=` (a share: import everything) or `#r=` (just the open report). */
export function readHash(): { kind: 'share' | 'report'; state: ShareState } | null {
  const m = /^#([sr])=([A-Za-z0-9_-]+)/.exec(location.hash);
  if (!m) return null;
  const state = decodeShare(m[2]);
  return state ? { kind: m[1] === 's' ? 'share' : 'report', state } : null;
}

export function writeReportHash(current: Current | null, mode: TravelMode, radiusMin: number): void {
  const hash = current ? '#r=' + encodeShare({ apartments: [], places: [], current, mode, radiusMin }) : '';
  if (location.hash !== hash) history.replaceState(null, '', location.pathname + location.search + hash);
}

export function shareUrl(st: ShareState): string {
  return `${location.origin}${location.pathname}#s=${encodeShare(st)}`;
}

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');
export function mergeBy<T extends { address: string }>(mine: T[], theirs: T[]): { merged: T[]; added: number } {
  const have = new Set(mine.map(x => norm(x.address)));
  const add = theirs.filter(x => !have.has(norm(x.address)));
  return { merged: [...mine, ...add], added: add.length };
}
