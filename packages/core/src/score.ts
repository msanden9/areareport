// Every score threshold in one table. Linear between the ends, clamped to 0–100.
//
// Calibration (2026-11-29, from the pre-built Boston incidents, 12 months, weighted = all + 2 × violent, 400 m):
//   Roslindale Sq 78 · Charlestown (Main St) 122 · JP Centre St 129 · 360 Huntington Ave 142 ·
//   South Boston E Broadway 291 · Nubian Sq 1,257 · Back Bay Comm Ave 1,488 · Downtown Crossing 1,664.
// The bands below put quiet neighbourhoods at 85–100, busy residential at 55–70 and downtown cores at 10–25.
// Other thresholds are PLAN.md's settled values.
import type { LayerId, LayerResult } from './types';

export interface LinearThreshold { best: number; worst: number; unit: string }

export const THRESHOLDS = {
  commute: { best: 10, worst: 45, unit: 'min' },        // primary place, chosen mode
  food: { best: 25, worst: 0, unit: 'places' },          // restaurants within the radius
  foodVarietyCap: 10,                                     // +1 per distinct cuisine, capped
  daily: { best: 5, worst: 20, unit: 'min' },            // mean of nearest grocery, pharmacy, transit, park
  noise: { best: 50, worst: 75, unit: 'dB' },            // modeled 24 h LAeq at the point
  parking: { best: 3, worst: 20, unit: 'min' },          // nearest garage or lot
  /** Crime: severity-weighted incidents (violent ×3) within 400 m over 12 months → score. */
  crimeBands: [
    { max: 60, score: 100 },
    { max: 150, score: 85 },
    { max: 300, score: 70 },
    { max: 500, score: 55 },
    { max: 800, score: 40 },
    { max: 1200, score: 25 },
    { max: 1800, score: 10 },
    { max: Infinity, score: 0 },
  ],
  crimeRadiusM: 400,
  crimeViolentWeight: 3,
} as const;

/** best → 100, worst → 0, linear between, clamped. Works whether best is above or below worst. */
export function linear(v: number, t: { best: number; worst: number }): number {
  const f = (v - t.worst) / (t.best - t.worst);
  return Math.round(Math.max(0, Math.min(1, f)) * 100);
}

export const commuteScore = (min: number) => linear(min, THRESHOLDS.commute);
export const dailyScore = (min: number) => linear(min, THRESHOLDS.daily);
export const noiseScore = (db: number) => linear(db, THRESHOLDS.noise);
export const parkingScore = (min: number) => linear(min, THRESHOLDS.parking);

export function foodScore(count: number, cuisines: number): number {
  return Math.min(100, linear(count, THRESHOLDS.food) + Math.min(THRESHOLDS.foodVarietyCap, cuisines));
}

export function crimeScore(weighted: number): number {
  for (const b of THRESHOLDS.crimeBands) if (weighted <= b.max) return b.score;
  return 0;
}

export const thresholdNotes: Record<LayerId, string> = {
  commute: '≤10 min → 100, ≥45 min → 0 (to your primary place)',
  food: '0 places → 0, ≥25 → 100, +1 per cuisine (max +10)',
  daily: 'Mean of nearest grocery, pharmacy, transit, park: ≤5 min → 100, ≥20 → 0',
  crime: 'Weighted incidents within 400 m, 12 months (violent ×3): ≤60 → 100 … >1800 → 0',
  noise: '≤50 dB → 100, ≥75 dB → 0',
  parking: 'Nearest garage or lot: ≤3 min walk → 100, ≥20 → 0',
};

export interface Overall { overall: number | null; included: LayerId[]; excluded: LayerId[] }

/** Equal-weight mean of every layer that has a score. Unavailable, failed and pending layers are left out. */
export function overallScore(layers: Partial<Record<LayerId, LayerResult | undefined>>, ids?: LayerId[]): Overall {
  const all = ids ?? (Object.keys(layers) as LayerId[]);
  const included: LayerId[] = [], excluded: LayerId[] = [];
  let sum = 0;
  for (const id of all) {
    const r = layers[id];
    if (r && r.available && !r.error && typeof r.subScore === 'number' && Number.isFinite(r.subScore)) {
      included.push(id); sum += r.subScore;
    } else excluded.push(id);
  }
  return { overall: included.length ? Math.round(sum / included.length) : null, included, excluded };
}
