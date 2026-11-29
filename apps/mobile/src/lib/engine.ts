// The layer engine the phone runs. Layers, services and scoring are meant to come from
// packages/core so web and mobile share one implementation.
import type { Layer, LayerResult } from '@areareport/core';

export const LAYERS: Layer[] = [];

/** Equal-weight mean of the available sub-scores; null when none are available. */
export function overallScore(results: LayerResult[]): number | null {
  const s = results.filter((r) => r.available && !r.error && r.subScore != null).map((r) => r.subScore as number);
  return s.length ? Math.round(s.reduce((a, b) => a + b, 0) / s.length) : null;
}
