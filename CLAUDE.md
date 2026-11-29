# AreaReport — rules for the overnight runs

Read PLAN.md first. It holds every product decision the owner settled; don't reopen them. Anything you have
to decide that the plan doesn't cover goes in MORNING.md under "Decisions made without the owner".

## Who owns what (two runs work in parallel)
- **Web run:** owns `packages/core` and `apps/web`. Works on `main`; every push to main deploys GitHub Pages.
- **Mobile run:** owns `apps/mobile`. Works on branch `mobile` and opens a PR into main. It changes
  `packages/core` only in small, separate commits whose message starts with `core:`, and rebases on main
  before finishing.
- `packages/core/src/types.ts` is the shared contract. Extend it; don't break it.

## Working rules
- Commit and push after each finished layer, so a partial night still leaves a working app.
- Build order if time runs short: core flow + Commute → Food/Daily → Crime → Parking → Noise.
- Keyless services only. Respect their limits (Nominatim and FOSSGIS: 1 req/s; MBTA: ~20/min keyless).
  Cache, debounce and show attribution.
- Every layer handles failure: "Couldn't load — retry", and the overall score leaves it out with a note.
- Use `/impeccable` for design: init → PRODUCT.md, new-work → DESIGN.md (bold and distinct). Brand color stays
  out of the data scale; heatmaps use one colorblind-safe better→worse scale everywhere.
- Mobile: Expo SDK 58. Read `apps/mobile/AGENTS.md` and the versioned Expo docs before using any API. Install with
  `npx expo install`. `apps/mobile` is not an npm workspace (React Native + hoisting); consume core through
  Metro `watchFolders` or a `file:` dependency. Don't run `eas build` (the owner's first build needs their
  Apple login).
- Never commit secrets. The repo is public.

## Finish
Write or update `MORNING.md` (one per run: a `## Web` and a `## Mobile` section): what shipped, what was cut,
known issues, the live URL, the PR link, and for mobile the exact morning steps:
`cd apps/mobile && npx.cmd eas-cli build -p ios --profile preview`, then install from the link and
check the share sheet from apartments.com.
