// Runs every layer for an address. Each layer loads and fails on its own; the overall score is the
// equal-weight mean of whatever is available, and the layers left out are listed for the note.
import { useCallback, useEffect, useRef, useState } from 'react';

import type { LatLng, LayerId, LayerResult, Place, ReportContext, TravelMode } from '@areareport/core';

import { LAYERS, overallScore } from './engine';

export type LayerState = { status: 'loading' } | { status: 'done'; result: LayerResult } | { status: 'error'; error: string };

export interface ReportState {
  layers: Partial<Record<LayerId, LayerState>>;
  overall: number | null;
  /** Labels of layers left out of the overall score (unavailable, failed or still loading). */
  leftOut: string[];
  retry: (id: LayerId) => void;
}

const errorResult = (error: string): LayerState => ({ status: 'error', error: error || "Couldn't load" });

export function useReport(at: LatLng | null, opts: { radiusMin: number; mode: TravelMode; places: Place[]; city?: string }): ReportState {
  const [layers, setLayers] = useState<ReportState['layers']>({});
  const gen = useRef(0);
  const ctrl = useRef<AbortController | null>(null);
  const placesKey = opts.places.map((p) => `${p.id}:${p.primary ? 1 : 0}:${p.lat},${p.lng}`).join('|');

  const run = useCallback(
    (ids: LayerId[]) => {
      if (!at) return;
      const myGen = gen.current;
      const signal = ctrl.current?.signal;
      const ctx: ReportContext = { radiusMin: opts.radiusMin, mode: opts.mode, places: opts.places, city: opts.city, signal };
      setLayers((prev) => {
        const next = { ...prev };
        ids.forEach((id) => (next[id] = { status: 'loading' }));
        return next;
      });
      for (const layer of LAYERS.filter((l) => ids.includes(l.id))) {
        layer
          .fetch(at, ctx)
          .then((result) => {
            if (gen.current !== myGen) return;
            setLayers((prev) => ({
              ...prev,
              [layer.id]: result.error ? errorResult(result.error) : { status: 'done', result },
            }));
          })
          .catch((e: unknown) => {
            if (gen.current !== myGen || signal?.aborted) return;
            setLayers((prev) => ({ ...prev, [layer.id]: errorResult(e instanceof Error ? e.message : String(e)) }));
          });
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [at?.lat, at?.lng, opts.radiusMin, opts.mode, opts.city, placesKey],
  );

  // Refetch everything when the address or the commute inputs change…
  useEffect(() => {
    ctrl.current?.abort();
    ctrl.current = new AbortController();
    gen.current++;
    setLayers({});
    run(LAYERS.map((l) => l.id));
    return () => ctrl.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [run]);

  const retry = useCallback((id: LayerId) => run([id]), [run]);

  const done = Object.values(layers)
    .filter((s): s is { status: 'done'; result: LayerResult } => s?.status === 'done')
    .map((s) => s.result);
  const overall = overallScore(done);
  const leftOut = LAYERS.filter((l) => {
    const s = layers[l.id];
    return !s || s.status !== 'done' || !s.result.available || s.result.subScore == null;
  }).map((l) => l.label);

  return { layers, overall, leftOut, retry };
}
