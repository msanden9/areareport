// The iOS share extension opens `areareport://dataUrl=areareportShareKey#…`. Expo Router would
// treat that as an unknown path, so send it to the share screen, where the share-intent hook reads it.
import { getShareExtensionKey } from 'expo-share-intent';

export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    if (path.includes(`dataUrl=${getShareExtensionKey()}`)) return '/share';
    return path;
  } catch {
    return '/';
  }
}
