// The phone runs the same layers, services and scores as the web app: all from packages/core.
import Storage from 'expo-sqlite/kv-store';

import { configure, LAYERS as CORE_LAYERS, overallScore as coreOverall, type Layer, type LayerResult } from '@areareport/core';

let configured = false;
/** Called once at startup: persistent cache in SQLite kv-store, phone fetch, a plain app UA. */
export function configureCore() {
  if (configured) return;
  configured = true;
  configure({
    fetch: (...args) => globalThis.fetch(...args),
    storage: {
      getItem: (k) => Storage.getItem(k),
      setItem: (k, v) => Storage.setItem(k, v),
      removeItem: (k) => Storage.removeItem(k),
    },
    // Pre-built Boston data is served by the web app's GitHub Pages deploy.
    dataBaseUrl: 'https://msanden9.github.io/areareport/data/',
    userAgent: 'areareport-ios/1.0 (personal, non-commercial; github.com/msanden9/areareport)',
  });
}

export const LAYERS: Layer[] = CORE_LAYERS;

export function overallScore(results: LayerResult[]): number | null {
  return coreOverall(Object.fromEntries(results.map((r) => [r.id, r]))).overall;
}
