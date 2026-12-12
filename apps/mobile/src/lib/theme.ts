// "Survey plate" (DESIGN.md on main): ink, warm paper, hairline rules, one chartreuse accent on
// chrome only. The data scale comes from packages/core so web and phone color data identically.
import { SCALE as CORE_SCALE, colorFor, textOn } from '@areareport/core';

export const color = {
  ink: '#121317',
  paper: '#f5f2ea',
  paper2: '#ebe6da',     // cards, inputs
  rule: '#d3ccbb',       // hairlines
  muted: '#5f5b52',      // secondary text (≥4.5:1 on paper)
  faint: '#8c877b',
  card: '#fbf9f4',
  brand: '#c8f031',      // chrome only: logo mark, active chip underline, primary button, slider thumb
  brandInk: '#121317',
  white: '#ffffff',
};

/** Better → worse, 7 steps (score 100 → 0). Same values as the web app. */
export const SCALE = CORE_SCALE.map((s) => s.color);

export function scoreColor(score: number | null | undefined): string {
  return score == null || !Number.isFinite(score) ? color.paper2 : colorFor(score);
}
export function scoreText(score: number | null | undefined): string {
  return score == null || !Number.isFinite(score) ? color.muted : textOn(score);
}

// Font families are the keys registered with useFonts() in app/_layout.tsx.
export const font = {
  display: { fontFamily: 'Bricolage-ExtraBold', letterSpacing: -0.6 },
  displayBold: { fontFamily: 'Bricolage-Bold', letterSpacing: -0.3 },
  text: { fontFamily: 'Plex-Regular' },
  medium: { fontFamily: 'Plex-Medium' },
  semi: { fontFamily: 'Plex-SemiBold' },
  mono: { fontFamily: 'PlexMono-Medium', fontVariant: ['tabular-nums'] as 'tabular-nums'[] },
};

export const radius = { sm: 6, md: 10, lg: 14, pill: 999 };
