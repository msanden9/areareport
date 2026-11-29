// The one colorblind-safe better → worse scale used by every layer, score badge and legend (DESIGN.md).
// Blue (good) → sand → orange → brick (bad). Brand color never appears here.

export const SCALE: { score: number; color: string }[] = [
  { score: 100, color: '#1b4b8a' },
  { score: 85, color: '#2f78b7' },
  { score: 70, color: '#79b0d6' },
  { score: 55, color: '#e7dfc4' },
  { score: 40, color: '#f2a65a' },
  { score: 25, color: '#d6602a' },
  { score: 0, color: '#962a12' },
];

function hex(c: string): number[] { return [1, 3, 5].map(i => parseInt(c.slice(i, i + 2), 16)); }
function toHex(rgb: number[]): string { return '#' + rgb.map(v => Math.round(v).toString(16).padStart(2, '0')).join(''); }

/** Interpolated color for a 0–100 score (100 = best). */
export function colorFor(score: number): string {
  const s = Math.max(0, Math.min(100, score));
  for (let i = 0; i < SCALE.length - 1; i++) {
    const hi = SCALE[i], lo = SCALE[i + 1];
    if (s <= hi.score && s >= lo.score) {
      const f = (s - lo.score) / (hi.score - lo.score || 1);
      const a = hex(lo.color), b = hex(hi.color);
      return toHex(a.map((v, k) => v + (b[k] - v) * f));
    }
  }
  return SCALE[SCALE.length - 1].color;
}

/** Ink or white text, whichever reads on the score's color. */
export function textOn(score: number): string {
  return score >= 78 || score <= 32 ? '#ffffff' : '#121317';
}

/** MapLibre `interpolate` expression mapping a 0–100 value to the scale. */
export function scaleExpression(input: unknown): unknown[] {
  const stops = [...SCALE].reverse().flatMap(s => [s.score, s.color]);
  return ['interpolate', ['linear'], input, ...stops];
}

/** MapLibre heatmap-color ramps. 'more-better' runs to blue; 'more-worse' runs sand → brick. */
export function heatRamp(polarity: 'more-better' | 'more-worse'): unknown[] {
  return polarity === 'more-better'
    ? ['interpolate', ['linear'], ['heatmap-density'],
        0, 'rgba(121,176,214,0)', 0.15, 'rgba(121,176,214,0.45)', 0.4, '#79b0d6', 0.7, '#2f78b7', 1, '#1b4b8a']
    : ['interpolate', ['linear'], ['heatmap-density'],
        0, 'rgba(231,223,196,0)', 0.12, 'rgba(231,223,196,0.55)', 0.35, '#f2a65a', 0.65, '#d6602a', 1, '#962a12'];
}
