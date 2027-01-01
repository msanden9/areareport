// Turns whatever iOS's share sheet hands us into one action. Pure: no React, no native module,
// so it's unit-tested without a device.
import { firstUrl, siteOf } from './extract';

/** The subset of expo-share-intent's ShareIntent we read. */
export interface IncomingShare {
  type?: string | null;
  text?: string | null;
  webUrl?: string | null;
  meta?: Record<string, string | undefined> | null;
}

export type ShareAction =
  /** A listing (or any) page: extract the address from it. */
  | { kind: 'listing'; url: string; site: string; meta?: Record<string, string | undefined> }
  /** An AreaReport share link from the web app: import its addresses/places. */
  | { kind: 'import'; url: string; hash: string }
  /** Plain text with no link, e.g. an address copied from a listing. */
  | { kind: 'text'; text: string }
  | { kind: 'none' };

const AREAREPORT_HOSTS = ['msanden9.github.io'];

export function parseShare(share: IncomingShare | null | undefined): ShareAction {
  if (!share) return { kind: 'none' };
  const url = (share.webUrl && share.webUrl.trim()) || firstUrl(share.text);
  if (url) {
    const site = siteOf(url);
    const hashAt = url.indexOf('#');
    if (AREAREPORT_HOSTS.includes(site) && /\/areareport\b/i.test(url) && hashAt >= 0 && hashAt < url.length - 1) {
      return { kind: 'import', url, hash: url.slice(hashAt + 1) };
    }
    const meta = share.meta && Object.values(share.meta).some(Boolean) ? share.meta : undefined;
    return { kind: 'listing', url, site, ...(meta ? { meta } : {}) };
  }
  const text = share.text?.trim();
  if (text) return { kind: 'text', text };
  return { kind: 'none' };
}
