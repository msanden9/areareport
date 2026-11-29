// Pre-built Boston-area data (scripts/build-data.mjs → apps/web/public/data). Loaded once, memoized.
import { config } from './config';
import { fetchCached } from './http';

const memo = new Map<string, Promise<unknown | null>>();

/** Returns null when the file is missing or broken, so callers fall back to live services. */
export function loadPrebuilt<T>(name: 'pois' | 'noise-grid' | 'somerville-crime' | 'boston-crime'): Promise<T | null> {
  let p = memo.get(name);
  if (!p) {
    p = fetchCached<T>(`${config.dataBaseUrl}${name}.json`, { timeoutMs: 30000 })
      .then(v => (v && typeof v === 'object' ? v : null))
      .catch(() => null);
    memo.set(name, p);
  }
  return p as Promise<T | null>;
}

export function resetPrebuilt(): void { memo.clear(); }

export interface PrebuiltPois { v: 1; built: string; cats: string[]; rows: [number, number, number, string, string?][] }
export interface PrebuiltCrime { v: 1; built: string; since: string; offenses: string[]; rows: [number, number, number, string][] }
