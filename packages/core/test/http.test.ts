import { describe, it, expect, beforeEach, vi } from 'vitest';
import { RateLimiter, fetchCached, clearMemoryCache, HttpError } from '../src/http';
import { configure } from '../src/config';

describe('RateLimiter', () => {
  it('spaces calls by minInterval', async () => {
    vi.useFakeTimers();
    let t = 0;
    const rl = new RateLimiter(1000, Infinity, () => t);
    const starts: number[] = [];
    const ps = [0, 1, 2].map(() => rl.schedule(async () => { starts.push(t); }));
    for (let i = 0; i < 5; i++) { t += 1000; await vi.advanceTimersByTimeAsync(1000); }
    await Promise.all(ps);
    expect(starts).toEqual([0, 1000, 2000]);
    vi.useRealTimers();
  });
  it('enforces a per-minute cap', () => {
    let t = 0;
    const rl = new RateLimiter(0, 2, () => t);
    rl.schedule(async () => 1); rl.schedule(async () => 2);
    expect(rl.waitMs()).toBe(60000);
    t = 30000; expect(rl.waitMs()).toBe(30000);
    t = 60001; expect(rl.waitMs()).toBe(0);
  });
});

describe('fetchCached', () => {
  const store = new Map<string, string>();
  let calls = 0;
  beforeEach(() => {
    store.clear(); calls = 0; clearMemoryCache();
    configure({
      storage: { getItem: k => store.get(k) ?? null, setItem: (k, v) => void store.set(k, v) },
      fetch: (async (url: string) => {
        calls++;
        if (String(url).includes('fail')) return new Response('bad', { status: 502 });
        return new Response(JSON.stringify({ url, n: calls }), { status: 200 });
      }) as typeof fetch,
    });
  });
  it('caches in memory and storage, and de-duplicates in-flight calls', async () => {
    const [a, b] = await Promise.all([fetchCached('https://x/a', { ttlMs: 1000 }), fetchCached('https://x/a', { ttlMs: 1000 })]);
    expect(a).toEqual(b);
    expect(calls).toBe(1);
    expect(store.size).toBe(1);
    clearMemoryCache();
    await fetchCached('https://x/a', { ttlMs: 1000 });
    expect(calls).toBe(1); // served from storage
  });
  it('does not cache when ttl is 0', async () => {
    await fetchCached('https://x/b'); await fetchCached('https://x/b');
    expect(calls).toBe(2);
  });
  it('expires entries', async () => {
    let now = 0;
    configure({ now: () => now });
    await fetchCached('https://x/c', { ttlMs: 100 });
    now = 200; clearMemoryCache();
    await fetchCached('https://x/c', { ttlMs: 100 });
    expect(calls).toBe(2);
    configure({ now: () => Date.now() });
  });
  it('throws HttpError on non-2xx', async () => {
    await expect(fetchCached('https://x/fail')).rejects.toBeInstanceOf(HttpError);
  });
});
