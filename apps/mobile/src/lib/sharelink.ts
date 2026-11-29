// Share links, compatible with the web app: https://msanden9.github.io/areareport/#<hash>.
// TEMPORARY local codec until packages/core ships the shared one; then this file just re-exports it.
import type { Place, SavedApartment } from '@areareport/core';

export const WEB_URL = 'https://msanden9.github.io/areareport/';

export interface SharePayload {
  apartments?: SavedApartment[];
  places?: Place[];
}

export function decodeShareHash(hash: string): SharePayload | null {
  void hash;
  return null;
}

export function encodeShareUrl(p: SharePayload): string {
  void p;
  return WEB_URL;
}
