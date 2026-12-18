// Runs every layer for an address. Each layer loads and fails on its own; the overall score is the
// equal-weight mean of whatever is available, and the layers left out are listed for the note.
// Only what changed reruns: a new address reruns everything, the radius reruns Food/Daily/Parking,
// the travel mode or places rerun Commute (core caches the service calls underneath).
import { useCallback, useEffect, useRef, useState } from 'react';

import { RADIUS_LAYERS, type LatLng, type LayerId, type LayerResult, type Place, type ReportContext, type TravelMode } from '@areareport/core';

import { LAYERS, overallScore } from './engine';

export type LayerState = { status: 'loading' } | { status: 'done'; result: LayerResult } | { status: 'error'; error: string };

export interface ReportState {
  layers: Partial<Record<LayerId, LayerState>>;
  overall: number | null;
  /** Labels of layers left out of the overall score (unavailable, failed or still loading). */
  leftOut: string[];
  retry: (id: LayerId) => void;
}

interface Opts {
  radiusMin: number;
  mode: TravelMode;
  places: Place[];
  city?: string;
}

const errorState = (error: string): LayerState => ({ status: 'error', error: error || 'Couldn’t load' });

export function useReport(at: LatLng | null, opts: Opts): ReportState {
  const [layers, setLayers] = useState<ReportState['layers']>({});
  // One generation counter + abort controller per layer, so a stale answer never overwrites a newer one.
  const gens = useRef<Partial<Record<LayerId, number>>>({});
  const ctrls = useRef<Partial<Record<LayerId, AbortController>>>({});
  const latest = useRef({ at, opts });
  latest.current = { at, opts };

  const run = useCallback((ids: LayerId[]) => {
    const { at: p, opts: o } = latest.current;
    if (!p) return;
    setLayers((prev) => {
      const next = { ...prev };
      ids.forEach((id) => (next[id] = { status: 'loading' }));
      return next;
    });
    for (const layer of LAYERS.filter((l) => ids.includes(l.id))) {
      ctrls.current[layer.id]?.abort();
      const ctrl = new AbortController();
      ctrls.current[layer.id] = ctrl;
      const gen = (gens.current[layer.id] = (gens.current[layer.id] ?? 0) + 1);
      const ctx: ReportContext = { radiusMin: o.radiusMin, mode: o.mode, places: o.places, city: o.city, signal: ctrl.signal };
      const settle = (s: LayerState) => {
        if (gens.current[layer.id] === gen) setLayers((prev) => ({ ...prev, [layer.id]: s }));
      };
      layer
        .fetch(p, ctx)
        .then((result) => settle(result.error ? errorState(result.error) : { status: 'done', result }))
        .catch((e: unknown) => {
          if (!ctrl.signal.aborted) settle(errorState(e instanceof Error ? e.message : String(e)));
        });
    }
  }, []);

  const addressKey = at ? `${at.lat.toFixed(6)},${at.lng.toFixed(6)}|${opts.city ?? ''}` : '';
  const commuteKey = `${opts.mode}|${opts.places.map((p) => `${p.id}:${p.primary ? 1 : 0}:${p.lat},${p.lng}`).join(';')}`;
  const prev = useRef<{ addressKey: string; radius: number; commuteKey: string } | null>(null);

  useEffect(() => {
    const was = prev.current;
    prev.current = { addressKey, radius: opts.radiusMin, commuteKey };
    if (!addressKey) {
      setLayers({});
      return;
    }
    if (!was || was.addressKey !== addressKey) {
      setLayers({});
      run(LAYERS.map((l) => l.id));
      return;
    }
    const ids = new Set<LayerId>();
    if (was.radius !== opts.radiusMin) RADIUS_LAYERS.forEach((id) => ids.add(id));
    if (was.commuteKey !== commuteKey) ids.add('commute');
    if (ids.size) run([...ids]);
  }, [addressKey, opts.radiusMin, commuteKey, run]);

  // Abort everything on unmount.
  useEffect(
    () => () => {
      Object.values(ctrls.current).forEach((c) => c?.abort());
    },
    [],
  );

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
