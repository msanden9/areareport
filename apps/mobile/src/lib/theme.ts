// Visual system for the phone app. Brand colors live in the chrome only; the data scale
// (better → worse) is a separate, colorblind-safe ramp that never uses brand colors.

export const color = {
  ink: '#12131A',        // primary text, dark chrome
  inkSoft: '#4A4D5C',
  inkMute: '#8A8D9B',
  paper: '#F5F2EA',      // sheet background (warm off-white so the map reads as the "screen")
  card: '#FFFFFF',
  line: '#E2DDD0',
  brand: '#5B2EFF',      // ultraviolet: chrome, active chip, buttons. Never on the map data.
  brandInk: '#FFFFFF',
  brandSoft: '#ECE6FF',
  danger: '#B3261E',
  scrim: 'rgba(18,19,26,0.45)',
};

/**
 * Better → worse, 5 classes (ColorBrewer RdYlBu, reversed): colorblind-safe for the common
 * deficiencies, cool = good, warm = bad. Used by every heatmap, band, score badge and legend.
 */
export const SCALE = ['#2C7BB6', '#7FBBD9', '#E6E2B8', '#F4A259', '#D7301F'] as const;

/** Score 0–100 (100 = best) → scale color. */
export function scoreColor(score: number | null | undefined): string {
  if (score == null || !Number.isFinite(score)) return color.inkMute;
  const t = 1 - Math.max(0, Math.min(100, score)) / 100; // 0 = best
  return SCALE[Math.min(SCALE.length - 1, Math.floor(t * SCALE.length))];
}

/** Text color that stays readable on a scale swatch. */
export function onScale(bg: string): string {
  return bg === SCALE[2] || bg === SCALE[1] || bg === SCALE[3] ? color.ink : '#FFFFFF';
}

export const font = {
  // System SF with heavy weights + tight tracking reads bold without a font download.
  display: { fontWeight: '900' as const, letterSpacing: -0.8 },
  title: { fontWeight: '800' as const, letterSpacing: -0.3 },
  label: { fontWeight: '700' as const, letterSpacing: 0.2 },
  mono: { fontVariant: ['tabular-nums'] as ('tabular-nums')[] },
};

export const radius = { sm: 10, md: 16, lg: 24, pill: 999 };
export const space = (n: number) => n * 4;
