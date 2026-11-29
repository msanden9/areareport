# Morning notes

## Web

**Live:** https://msanden9.github.io/areareport/ (deployed by `.github/workflows/deploy.yml` on every push to `main`).

### What shipped
Everything in PLAN.md's build order, on web and in `packages/core` (so the mobile app can reuse it):

- **Core flow:** address autocomplete (Photon, 250 ms debounce, Nominatim fallback on Enter), skippable
  first-visit "Where do you go most?" prompt (Work/School), full-screen MapLibre map with OpenFreeMap
  vector tiles (falls back to OSM raster if the style won't load) and a right-hand report panel; on phones a
  pull-up sheet with three snap points, chips inside the sheet and nothing in the top-right corner.
- **Summary card:** overall score (equal-weight mean of available sub-scores) + six rows with score badge and
  one-line verdict. Left-out layers are named under the overall ("Left out: Crime (not available here)").
- **Chips** (one active layer), **radius slider** (5–30 walk min, debounced) with a Valhalla walk-time
  outline on the map, **legend** on every layer that reads Better ← → Worse.
- **Commute:** 5/10/15/20/30/45-min bands from the primary place (walk/bike/drive), times to every saved
  place, nearest MBTA stops + lines nearby, "Open transit … in Google Maps".
- **Food** (restaurants/cafés/quick bites, cuisine variety), **Daily needs** (nearest grocery, pharmacy,
  transit stop, park), **Parking** (OSM garages + lots only): one POI fetch, walk times routed with one
  Valhalla matrix for the nearest few per category, the rest estimated (shown with "≈").
- **Crime:** Boston (CKAN SQL live, nightly pre-built fallback), Cambridge (Socrata, reporting-area centroids, live), Somerville
  (pre-built, census-block centroids), Brookline "Not available", elsewhere "Not available here yet".
- **Noise:** BTS 2020 road+rail+air dB — pre-built grid in the Boston box, live LERC tile decode elsewhere.
- **Saved apartments** (localStorage) with optional listing link + note, **Compare** table (best per row
  outlined; scores missing apartments one at a time), **Share** link (`#s=` hash: apartments, places, open
  address, mode, radius — no server). The open report also lives in the URL (`#r=`), so reload keeps it.
- **Failure handling:** each layer shows "Couldn't load — retry" (summary row + detail), retries only
  that layer, and the overall score leaves it out with a note.
- **Data build:** `scripts/build-data.mjs` (Overpass in 3×3 tiles, BTS LERC tiles → 55 m grid, Somerville
  blocks joined to TIGERweb 2020 block centroids). Ran on Actions tonight; output is committed (≈1.7 MB):
  9,742 POIs, 281×314 noise grid, 2,324 Somerville incidents (2025-11-29 → 2026-10-26), 27,187 Boston incidents. The data workflow now
  takes an `only` input (`pois,noise,somerville,boston,probe`) and rebases before pushing.
- **Design:** PRODUCT.md and DESIGN.md ("survey plate": ink + paper chrome, chartreuse brand only on chrome,
  Bricolage Grotesque / IBM Plex self-hosted). One 7-step blue→sand→brick scale for every layer and badge.

### Verification
- `npm test`: 23 vitest tests in `packages/core` — score thresholds, overall mean with missing/failed layers
  excluded, share-link round trip (incl. unicode), rate limiter (spacing + per-minute cap), cache
  (memory/storage/expiry/in-flight de-dup), and response shapes captured from the live services.
- `apps/web/e2e/shots.mjs` (Playwright): 1440×900 and 390×844, 360 Huntington Ave / 1 Brattle Sq Cambridge /
  9 Harvard St Brookline, every chip, legend present, Brookline crime left out, save → compare → share link
  opened in a fresh browser imports 2 apartments; mocked noise 502 shows "Couldn't load — retry" and the
  overall note. All passed. Run: `npm run build && npx vite preview` in `apps/web`, then
  `node e2e/shots.mjs http://localhost:4173/areareport/ ./shots`.
- Pages deploy green on every push tonight (one early run was cancelled by a newer push, as designed).
  The live URL can't be reached from this sandbox, so the data workflow's `probe` fetched it from a GitHub
  runner: `/` → 200, `data/status.json` → 200, `data/pois.json` → 200 (473 KB).

### Known issues / read before trusting the numbers
- **This cloud sandbox couldn't reach any data service** (egress proxy allowed only npm + GitHub), so the
  browser run used deterministic mocks for live services. Pre-built POIs and the noise grid in the
  screenshots are real. I used GitHub Actions to probe the real APIs: Photon, Valhalla (isochrone + matrix),
  MBTA, Cambridge Socrata, OpenFreeMap, TIGERweb, Overpass (tiled) and the BTS LERC tiles all worked and match
  the code; **noise `getSamples` is unsupported** on the hosted service, so the live path decodes a LERC tile.
- **Boston crime:** the CKAN `datastore_search_sql` endpoint returned **HTTP 403** to the GitHub runner,
  while plain `datastore_search` returned 200 with `Access-Control-Allow-Origin: *`. So the nightly Action now
  also pre-builds `boston-crime.json` (27,187 located incidents, 12 months, ~1 MB) by paging `datastore_search`,
  and the browser tries the live SQL query first and falls back to that file (the panel then says
  "Live query unavailable — showing the nightly copy"). Verified the fallback in Playwright with CKAN blocked.
  Unknown: whether real browsers get the 403 too — check the Crime panel note on the live site.
- **First look in the morning:** open the live URL, try 360 Huntington Ave, check that Crime loads (Boston
  CKAN from a real browser) and that the commute bands look right. Then try an address outside Massachusetts
  for live Overpass + noise tile decode.
- Crime bands were calibrated against 8 Boston addresses from the pre-built data (weighted incidents within
  400 m: Roslindale Sq 78, Charlestown 122, JP Centre St 129, 360 Huntington 142, South Boston 291,
  Nubian Sq 1,257, Back Bay 1,488, Downtown Crossing 1,664); the bands give 85, 85, 85, 85, 70, 10, 10, 10.
  Boston geocodes reports to intersections/blocks, so the heatmap shows hot dots rather than a smooth field.
- Cambridge publishes about a month late and at reporting-area centroids, so its heatmap is blobby.
- Somerville publishes census blocks only; "last 12 months" is computed from `year` + `day_and_month`.
- Bundle is ~1 MB (MapLibre); fine for Pages but no code-splitting yet.
- `impeccable` skill wasn't available in this session, so PRODUCT.md/DESIGN.md were written by hand;
  `impeccable shot`/`audit` weren't run.

### Cut / not done
- Autocomplete-latency measurement against the real Photon (no network here).
- Live-service integration tests (only mocked e2e + Actions probes).

### Decisions made without the owner
- **Commute without a primary place** is "unavailable" (left out of the overall) with an "Add a place" button,
  rather than scored 0.
- **Food count** uses sit-down restaurants for the 0→25 threshold; cafés and quick bites are listed and count
  toward cuisine variety only.
- **Daily needs transit** uses OSM stops (bus stops, stations) so it works outside MBTA land; MBTA's own stops
  appear in the Commute panel.
- **Parking** excludes `access=private/no` lots and street-side parking; `access=customers` lots are kept.
- **Crime filtering:** non-crime calls (medical, investigate person, lost property, towing, M/V accidents…)
  are dropped; violent = assault/robbery/homicide/sexual/weapons/threats (×3). Heatmap covers 1 km, score
  uses 400 m.
- **Noise at the address** = loudest cell within ~40 m (addresses sit on streets; the model is 30 m), and
  45 dB (the model's floor) reads as "quiet" and isn't drawn.
- **Share links import**: a `#s=` link merges apartments and places into the recipient's saved list
  (de-duplicated by address); the recipient's own primary place stays primary.
- **Compare** uses each apartment's last computed scores (stored in localStorage) and scores the missing
  ones in the background when Compare opens.
- Pre-built data is fetched by the mobile app from `https://msanden9.github.io/areareport/data/`
  (`configure({ dataBaseUrl })` in core).

## Mobile
_Written by the mobile run on branch `mobile`._
