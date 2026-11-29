import { config } from './config';

export class HttpError extends Error {
  constructor(public status: number, public url: string) { super(`HTTP ${status}`); }
}

/**
 * Spaces calls to one service: at most one start every `minIntervalMs`, and at most `perMinute` starts in any
 * rolling 60 s window. Calls run in FIFO order.
 */
export class RateLimiter {
  private queue: Array<() => void> = [];
  private starts: number[] = [];
  private last = -Infinity;
  private timer: ReturnType<typeof setTimeout> | null = null;
  constructor(public minIntervalMs: number, public perMinute = Infinity, private now = () => Date.now()) {}

  schedule<T>(fn: () => Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      this.queue.push(() => { fn().then(resolve, reject); });
      this.pump();
    });
  }

  /** ms until the next call may start (0 = now). */
  waitMs(): number {
    const t = this.now();
    this.starts = this.starts.filter(s => t - s < 60000);
    let wait = Math.max(0, this.last + this.minIntervalMs - t);
    if (this.starts.length >= this.perMinute) wait = Math.max(wait, this.starts[0] + 60000 - t);
    return wait;
  }

  private pump(): void {
    if (this.timer || !this.queue.length) return;
    const wait = this.waitMs();
    if (wait > 0) {
      this.timer = setTimeout(() => { this.timer = null; this.pump(); }, wait);
      return;
    }
    const t = this.now();
    this.last = t;
    this.starts.push(t);
    this.queue.shift()!();
    if (this.queue.length) this.pump();
  }
}

/** One limiter per service (shared across both apps' callers in a process). */
export const limiters = {
  fossgis: new RateLimiter(1000),        // Valhalla on valhalla1.openstreetmap.de: 1 req/s
  nominatim: new RateLimiter(1100),      // 1 req/s
  mbta: new RateLimiter(250, 18),        // keyless ~20/min; stay under
  overpass: new RateLimiter(1000),
  photon: new RateLimiter(150),
  open: new RateLimiter(0),
};

interface CacheEntry { t: number; v: unknown }
const memory = new Map<string, CacheEntry>();
const STORAGE_PREFIX = 'ar:c:';
const MAX_STORED_CHARS = 250_000;

/** Small stable hash for cache keys (FNV-1a, 2 rounds → 16 hex chars). */
export function hashKey(s: string): string {
  let h1 = 0x811c9dc5, h2 = 0x01000193;
  for (let i = 0; i < s.length; i++) {
    const c = s.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 16777619);
    h2 = Math.imul(h2 ^ c, 2246822519);
  }
  return (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
}

export async function cacheGet<T>(key: string, ttlMs: number): Promise<T | undefined> {
  const now = config.now();
  const m = memory.get(key);
  if (m && now - m.t < ttlMs) return m.v as T;
  const st = config.storage;
  if (!st) return undefined;
  try {
    const raw = await st.getItem(STORAGE_PREFIX + key);
    if (!raw) return undefined;
    const e = JSON.parse(raw) as CacheEntry;
    if (now - e.t >= ttlMs) return undefined;
    memory.set(key, e);
    return e.v as T;
  } catch { return undefined; }
}

export async function cacheSet(key: string, v: unknown): Promise<void> {
  const e = { t: config.now(), v };
  memory.set(key, e);
  const st = config.storage;
  if (!st) return;
  try {
    const raw = JSON.stringify(e);
    if (raw.length <= MAX_STORED_CHARS) await st.setItem(STORAGE_PREFIX + key, raw);
  } catch { /* quota full or storage unavailable: memory cache still works */ }
}

export function clearMemoryCache(): void { memory.clear(); }

export interface GetOpts {
  limiter?: RateLimiter;
  ttlMs?: number;           // 0 = no cache
  init?: RequestInit;
  signal?: AbortSignal;
  timeoutMs?: number;
  as?: 'json' | 'arrayBuffer';
}

const inflight = new Map<string, Promise<unknown>>();

/** Rate-limited, cached, de-duplicated fetch. Throws HttpError on non-2xx. */
export async function fetchCached<T = unknown>(url: string, opts: GetOpts = {}): Promise<T> {
  const { limiter = limiters.open, ttlMs = 0, init, signal, timeoutMs = 30000, as = 'json' } = opts;
  const key = hashKey(`${init?.method ?? 'GET'} ${url} ${typeof init?.body === 'string' ? init.body : ''}`);
  if (ttlMs > 0 && as === 'json') {
    const hit = await cacheGet<T>(key, ttlMs);
    if (hit !== undefined) return hit;
  }
  const existing = inflight.get(key);
  if (existing) return existing as Promise<T>;
  const p = limiter.schedule(async () => {
    const ctrl = new AbortController();
    const onAbort = () => ctrl.abort();
    signal?.addEventListener('abort', onAbort);
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await config.fetch(url, { ...init, signal: ctrl.signal });
      if (!res.ok) throw new HttpError(res.status, url);
      const v = as === 'json' ? await res.json() : await res.arrayBuffer();
      return v as T;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', onAbort);
    }
  }).then(async v => {
    if (ttlMs > 0 && as === 'json') await cacheSet(key, v);
    return v;
  }).finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

export const HOUR = 3600_000;
export const DAY = 24 * HOUR;
