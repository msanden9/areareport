# AreaReport — build plan for tonight's overnight cloud run

## Context
Apartment sites describe the unit, not the place around it. AreaReport gives one page per address:
commute to your saved places, restaurants and daily needs with walk times, crime, noise and parking,
each as a heatmap plus a 0–100 sub-score, rolled into an overall score. Settled through five grilling
rounds on 2026-11-28. It's built overnight in a Claude cloud session, so the user can shut down. The plan doc
(https://claude.ai/artifact/D8VCkFNrpTQQbiCyaA5wpS, "Bigger idea" section) is updated to match.

## Product decisions (settled)
- **Users / coverage:** renters checking an address. Boston, Cambridge, Somerville and Brookline get every
  layer. Other US addresses get commute, places, noise and parking; crime shows "Not available here yet".
- **Flow:** type an address (autocomplete), and the report opens. On the first visit, a skippable prompt asks
  for a **primary place** (work or school). More places can be added, and each shows its times.
- **Layout (desktop first):** a full-screen map with a right-hand report panel. On a phone, it becomes a
  pull-up sheet, with no controls in the top-right corner.
- **Filters:** one active layer at a time, chosen with chips: Commute · Food · Daily needs · Crime · Noise ·
  Parking. The active layer colors the map; the panel shows its detail. A summary card at the top shows the
  overall score and every sub-score with its one-line verdict.
- **Radius slider:** sets "nearby" in walk minutes (5–30, default 15) for Food, Daily needs and Parking. A
  walk-time outline is drawn on the map.
- **Commute:** travel-time bands (5/10/15/20/30/45 min) from the primary place for walk, bike or drive. The
  panel lists times to every saved place, the nearest MBTA stops and lines, and an "Open transit in Google
  Maps" link.
- **Parking v1:** garages and lots only (OSM), with walk times. No meters, sweeping or permits.
- **Scores:** 0–100 per filter, with fixed thresholds shown beside each score. Overall = the equal-weight
  mean of the available sub-scores. Unavailable layers are left out and labelled. No user weights yet.
- **Color:** one colorblind-safe, better-to-worse sequential scale on every layer and score (cool = good,
  warm = bad), always with a legend.
- **Look:** bold and distinct, its own brand color and type. The heatmaps stay the loudest thing on the map:
  brand color goes in the chrome, never in the data scale.
- **Saved:** saved apartments and places live in localStorage, with no account. A compare view sets saved
  apartments side by side by sub-score. "Share" encodes addresses and places in the URL hash, so nothing
  is stored on a server.
- **Data:** keyless only. A nightly GitHub Action pre-builds the Boston-area data; live services cover the rest.
- **Delivery:** a public GitHub repo `areareport` (account msanden9), deployed to GitHub Pages by Actions.
- **Build order if time runs short:** core (search, places, panel, scores, saved, compare, share) +
  Commute, then Food/Daily, Crime, Parking, Noise.

## Mobile app (parallel overnight run)
- **Fully native iOS app.** Expo + MapLibre React Native, with the same layers, scores, color scale, filter
  chips and radius slider as the web app. It's laid out for a phone: full-screen map, a pull-up sheet, chips
  within thumb reach, and nothing in the top-right corner (the iPhone Duo status cluster covers it).
- **Share from any site:** it adds an iOS Share Extension through `expo-share-intent` (config plugin +
  App Group). In Safari or the apartments.com app, Share → AreaReport, and the app opens with the link.
- **Address from the link:** the phone fetches the listing page and reads the address from JSON-LD
  `PostalAddress`, then `og:title`/`<title>`, geocoding the text with Photon. If none works, it asks.
  A confirm card shows the address; one "Save" tap stores `{address, lat, lng, listingUrl, site, savedAt}`.
  The report opens from the saved listing, and the listing link reopens the original page. Phone fetches
  may get past the 403s our servers hit, but that's unconfirmed, so the fallbacks are required.
- **Web parity:** the web app's saved-apartment form also takes an optional listing link. Browser CORS
  blocks reading the page, so on the web you type the address.
- **Shared code:** a monorepo. `packages/core` (pure TS: services, layer fetch and score logic, thresholds,
  share-link codec), `apps/web`, `apps/mobile`. Each layer is written once and both apps draw it.
- **Running two runs in parallel without conflicts:** the starter pushed tonight sets the `packages/core`
  types and layer interface. The **web run owns `packages/core` + `apps/web` on `main`**. The **mobile run
  owns `apps/mobile` on branch `mobile`** and opens a PR. It may only touch core through small,
  separate commits, and it rebases on `main` before finishing.
- **Getting it on the phone (same route as TriTrack):** TriTrack was an Expo app with EAS cloud builds,
  installed from an EAS `preview` (internal) build, with later JS changes sent by `eas update`. AreaReport
  takes the same route, but its *first* build needs one Apple login from you. It's a new app with a
  share-extension target, so EAS has to create its provisioning profiles (Apple ID + 2FA), and a cloud run
  can't do that. In the morning: `npx.cmd eas-cli build -p ios --profile preview` in `apps/mobile`, then
  install from the link, like TriTrack. After that, JS changes reach the phone over the air.
- **Mobile verification overnight:** `tsc`, jest tests for the address extractor (fixtures:
  apartments.com JSON-LD, Zillow `og:title`, a page with no address) and the share-intent handler, and
  `expo-doctor` + `npx expo prebuild --platform ios` must succeed. Nothing runs on the phone until the
  morning build; `MORNING.md` lists what to check on the device.

## Data sources (verified 2026-11-28 with keyless curl and an Origin header; all return ACAO *)
| Layer | Source | Mode |
| --- | --- | --- |
| Autocomplete | Photon `photon.komoot.io/api/?q=&lat=&lon=` (debounced) | live |
| Geocode fallback | Nominatim (1 req/s, cache; no autocomplete use) | live |
| Commute bands | Valhalla `valhalla1.openstreetmap.de/isochrone` (pedestrian/bicycle/auto) | live, cached |
| Walk times to POIs | Valhalla `/sources_to_targets` (one matrix call per report) | live |
| Transit | MBTA V3 `/stops?filter[latitude]&filter[longitude]&filter[radius]` (keyless ~20/min) | live |
| Food / daily / parking POIs | Overpass. Boston-area extract pre-built; live fallback with mirrors outside the area (overpass-api.de was flaky today) | pre-built + live |
| Crime, Boston | CKAN `data.boston.gov/api/3/action/datastore_search_sql`, resource `b973d8cb-eeb2-4e7e-99da-c92938efc9c0`; cast `"Lat"`/`"Long"` to float; 11% of rows have no coordinates | live |
| Crime, Cambridge | Socrata `data.cambridgema.gov/resource/xuad-73uj.json` (reporting-area centroids, about 1 month lag) | live |
| Crime, Somerville | Socrata `aghs-hqvg` (census block only), joined to block centroids in the Action | pre-built |
| Crime, Brookline | none found, so shown as "Not available" | — |
| Noise (road + air + rail) | Esri-hosted BTS 2020 ImageServer `tiledimageservices.arcgis.com/P3ePLMYs2RVChkJx/.../USA_Transportation_Noise___Rail_Road_and_Aviation_2020/ImageServer`, LERC tiles z11 (dB 45–124, 30 m). The Action decodes them (`lerc` npm) into a Boston grid; the browser decodes a single tile live elsewhere | pre-built + live |
| Base map | MapLibre GL JS + OpenFreeMap vector tiles (keyless; confirm at build start, fall back to OSM raster) | live |

Attribution is shown for OSM, FOSSGIS, MBTA, the cities and BTS. BTS says its noise data is "for trends"; the panel says so too.

## Architecture
- **Stack:** Vite + TypeScript + Preact + MapLibre GL JS. MapLibre is WebGL, which fixes the slow
  pan, zoom and redraw of today's sites. It has native heatmap and fill layers, and the list is virtualized.
- **Pre-built bbox:** south 42.28, west -71.20, north 42.42, east -70.99.
- **Repo layout** (web paths below live under `apps/web/`; `layers/`, `score.ts`, `services/` and the
  share codec move to `packages/core/src/` so mobile reuses them):
  - `src/app/` (shell, search, panel, chips, slider, compare)
  - `src/map/` (MapLibre setup, color scale, legend)
  - `src/layers/{commute,places,crime,noise,parking}.ts`: each exports `fetch(address, ctx)` → `{geojson, items, subScore, verdict, available}`
  - `src/score.ts` (thresholds and the overall mean, all in one table)
  - `src/store.ts` (localStorage + URL-hash share encode/decode)
  - `src/services/` (photon, nominatim, valhalla, mbta, overpass, ckan, socrata; one rate-limited fetch helper with an in-memory and localStorage cache)
  - `scripts/build-data.mjs` → `public/data/{pois,noise-grid,somerville-crime}.json`
  - `.github/workflows/deploy.yml` (build, test, deploy Pages on push to main)
  - `.github/workflows/data.yml` (nightly `build-data` + commit)
  - `PLAN.md` (this plan), `PRODUCT.md`, `DESIGN.md`
- **Reuse from `apartment-hunt/scripts/build.mjs`:** the Overpass POST with long timeout, the Nominatim UA
  and caching, and the walk-minute logic. The cloud run can't see local files, so the starter copies these
  helpers into `scripts/lib/osm.mjs`.
- **Score thresholds** (linear between the ends, clamped; the dev calibrates them once against 5 Boston
  addresses and documents the result in `score.ts`):
  - Commute: primary place ≤10 min → 100, ≥45 → 0.
  - Food: restaurants within the radius, 0 → 0, ≥25 → 100 (+ a variety bonus by cuisine count, capped).
  - Daily needs: the mean of the nearest grocery, pharmacy, transit stop and park, ≤5 min → 100, ≥20 → 0.
  - Crime: severity-weighted incidents within 400 m over 12 months (violent ×3), banded.
  - Noise: dB at the point, ≤50 → 100, ≥75 → 0.
  - Parking: nearest garage or lot, ≤3 min walk → 100, ≥20 → 0.

## Execution steps
**Local, after approval, before the user shuts down:**
1. Update the plan doc's "Bigger idea" section with these decisions and the repo link.
2. `gh repo create msanden9/areareport --public`. Push `PLAN.md`, a Vite + Preact + TS scaffold,
   `scripts/lib/osm.mjs`, and both workflows. Enable Pages (source: GitHub Actions).
   The starter is a monorepo (`packages/core` with its types and layer interface, `apps/web` Vite scaffold,
   `apps/mobile` Expo scaffold with the EAS `preview` profile and bundle id `com.msanden9.areareport`, linked
   with `eas init` locally).
3. Check that the Claude GitHub app can reach the repo. Then launch **two** one-time cloud runs (the `/schedule`
   skill), the same way as TriTrack's routine: **web** (prompt: "Implement PLAN.md web + core") and **mobile**
   (prompt: "Implement PLAN.md mobile app on branch mobile"). Confirm that both started and are running in the
   cloud, not on this PC, before telling the user it's safe to shut down.

**Overnight cloud run (prompt = "Implement PLAN.md end to end"):**
1. Run `/impeccable` init (PRODUCT.md), then new-work to choose the bold visual world (DESIGN.md) under the
   rule that brand color stays out of the data scale.
2. Build in the build order above. Commit after each layer, so a partial night still deploys something working.
3. Verify each layer (below), deploy, and write `MORNING.md`: what shipped, what was cut, the known issues
   and the live URL.

## Verification
- `vitest`: score thresholds and the overall mean (missing layers excluded), share-link round trip,
  the rate limiter and cache.
- Playwright screenshots at 1440×900 and 390×844 for 3 addresses: 360 Huntington Ave Boston (every layer),
  a Cambridge address (centroid crime), and a Brookline address (crime "Not available"). Step through every
  chip and check the legend, the heatmap and the panel. `impeccable shot` + `audit` on the main view.
- Interaction: pan and zoom stay smooth (no layout jank on the slider), and autocomplete responds in under 300 ms
  after the debounce.
- Deploy: the Pages workflow is green, `curl` returns 200 on the live URL, and the data workflow runs once by hand.
- Failure modes: kill one service (mock a 502). That layer shows "Couldn't load — retry", and the
  overall score drops it with a note.
