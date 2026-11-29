# AreaReport — design

## Visual world: "survey plate"
A field surveyor's plate crossed with a transit poster. Near-black ink, warm paper, heavy condensed-feeling
grotesque headlines, tabular mono numerals, hairline rules, and one electric brand accent used only on
chrome. The map is a quiet grey base so the data layer is always the loudest color on screen.

## Color
| Token | Value | Use |
| --- | --- | --- |
| `--ink` | `#121317` | text, panel header, chip (active) background |
| `--paper` | `#f5f2ea` | panel background |
| `--paper-2` | `#ebe6da` | cards, inputs |
| `--rule` | `#d3ccbb` | hairlines |
| `--muted` | `#5f5b52` | secondary text (≥4.5:1 on paper) |
| `--brand` | `#c8f031` | **chrome only**: logo mark, focus ring, active chip underline, primary button |
| `--brand-ink` | `#121317` | text on brand |

**Brand rule:** the chartreuse brand never appears in the data scale, the legend, a score badge or a map layer.

### Data scale (one scale, every layer and score; better → worse)
Seven steps, blue → sand → orange → brick. It stays distinguishable for deuteranopia, protanopia and
tritanopia because it varies in lightness *and* runs blue→orange (the safe axis), never red↔green.

| Score | 100 | 85 | 70 | 55 | 40 | 25 | 0–10 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Color | `#1b4b8a` | `#2f78b7` | `#79b0d6` | `#e7dfc4` | `#f2a65a` | `#d6602a` | `#962a12` |

- Cool = good, warm = bad. Always with a legend that says "Better ← → Worse" and the layer's unit.
- Score badges use the same scale (text is white on the dark ends, ink on the light middle).
- Heatmaps: for "more is better" layers (Food, Daily needs, Parking) density runs transparent → blue;
  for "more is worse" (Crime) density runs transparent → sand → brick. Bands/grids (Commute, Noise) are
  filled by score value.

## Type
- Display: **Bricolage Grotesque** 700/800 — logo, overall score, section titles. Tight tracking.
- Text: **IBM Plex Sans** 400/500/600.
- Numbers: **IBM Plex Mono** 500, tabular — minutes, scores, thresholds.
Self-hosted via @fontsource (no third-party font requests).

## Layout
- **Desktop (≥900 px):** full-bleed map; a 420 px right panel (paper, ink header strip). Search sits top-left
  over the map. Legend bottom-left over the map. Attribution bottom-left.
- **Phone:** full-bleed map; a pull-up sheet with three snap points (peek 30%, half 58%, full 92%).
  Chips and slider live inside the sheet (thumb reach). Search is top-left and stops 96 px short of the
  right edge: **nothing in the top-right corner**.

## Components
- **Summary card:** huge overall number in a scale-colored block, then six rows: chip name, score badge,
  verdict, threshold note in mono-muted. Unavailable/error rows say so and are struck from the mean, with a
  note under the overall.
- **Chips:** pill row, ink outline; active = ink fill + paper text + 3 px brand underline.
- **Slider:** ink track, brand thumb, value in mono ("15 min walk").
- **Layer detail:** a list with a scale-colored minutes pill per item; sources line at the bottom.
- **Errors:** brick-free (errors aren't data): ink text, dashed rule box, "Couldn't load — retry" button.

## Motion
150–200 ms ease-out for sheet snaps and panel swaps; no motion on the map data itself; respects
`prefers-reduced-motion`.
