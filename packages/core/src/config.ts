// Runtime configuration so core stays platform-neutral. Web and mobile call configure() once at start.

/** A key-value store; web passes localStorage, mobile can pass an AsyncStorage wrapper. */
export interface KV {
  getItem(key: string): string | null | Promise<string | null>;
  setItem(key: string, value: string): void | Promise<void>;
  removeItem?(key: string): void | Promise<void>;
}

export interface DecodedRaster { width: number; height: number; pixels: ArrayLike<number>; mask?: ArrayLike<number> | null }

export interface CoreConfig {
  fetch: typeof fetch;
  storage: KV | null;
  /** Where pre-built data lives, ending in '/'. Web: `${BASE_URL}data/`; mobile: the Pages URL. */
  dataBaseUrl: string;
  /** Optional LERC decoder (web passes lerc's decode); without it, noise outside the pre-built box uses getSamples only. */
  decodeLerc?: (buf: ArrayBuffer) => Promise<DecodedRaster> | DecodedRaster;
  /** Sent as a header where browsers allow it (Node/mobile); browsers ignore User-Agent. */
  userAgent: string;
  now: () => number;
}

export const config: CoreConfig = {
  fetch: (...args) => globalThis.fetch(...args),
  storage: null,
  dataBaseUrl: 'https://msanden9.github.io/areareport/data/',
  userAgent: 'areareport/0.1 (personal, non-commercial; github.com/msanden9/areareport)',
  now: () => Date.now(),
};

export function configure(partial: Partial<CoreConfig>): void {
  Object.assign(config, partial);
}
