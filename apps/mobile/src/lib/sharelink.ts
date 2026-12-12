// Share links compatible with the web app: https://msanden9.github.io/areareport/#s=<payload>
// (codec in packages/core/src/share.ts).
import { parseShareHash, shareHash, type ShareState } from '@areareport/core';

export const WEB_URL = 'https://msanden9.github.io/areareport/';

export const decodeShareHash = (hash: string): ShareState | null => parseShareHash(hash);

export const encodeShareUrl = (st: ShareState): string => `${WEB_URL}#${shareHash(st)}`;
