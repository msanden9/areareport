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

Branch `mobile`, PR: https://github.com/msanden9/areareport/pull/1. Live web app: https://msanden9.github.io/areareport/. A native iOS app (Expo SDK 58, Expo Router, MapLibre React Native) that runs
the same `packages/core` layers, scores, color scale and share codec as the web app.

### Morning steps (about 15 minutes)

1. `git pull` on `main` after merging the PR, or `git checkout mobile && git pull`.
2. ```
   cd apps/mobile && npm install && npx.cmd eas-cli build -p ios --profile preview
   ```
   EAS asks for your Apple ID and 2FA once. It creates provisioning for **two** targets: the app
   (`com.msanden9.areareport`) and the share extension (`com.msanden9.areareport.share-extension`), both in the
   App Group `group.com.msanden9.areareport`. Say yes to letting EAS manage the App Group capability.
3. Install from the link EAS prints (same as TriTrack: open it on the iPhone, install the profile if asked).
4. On the phone, check:
   - [ ] **Share sheet:** open a listing in the apartments.com app, tap Share. Look for **AreaReport Share**
     in the app row; you may have to tap *More* and turn it on once. It opens AreaReport, shows "Reading
     apartments.com…", then a confirm card with the address. Tap **Save**. The report opens.
   - [ ] Same from **Safari** on an apartments.com page and a Zillow page.
   - [ ] First launch: the "Where do you go most days?" prompt. Add work or school, or skip it.
   - [ ] Chips (Commute · Food · Daily needs · Crime · Noise · Parking) recolor the map. The radius slider redraws
     the dashed walk outline. The summary card shows the overall score and a note on which layers were left out.
   - [ ] **Nothing in the top-right corner.** The only floating control is the AreaReport / Saved pill, top-left.
   - [ ] Saved → tap a listing to open its report; "Open listing ↗" reopens the original page. Compare with 2+ saved.
     Share makes a `…/areareport/#s=…` link that opens in the web app.

After that first build, JS-only changes can ship with `eas update --channel preview`.

### What shipped
- **Share extension** via `expo-share-intent` 9 (config plugin + App Group). It takes web URLs, web pages and
  text, so apps that share "Check out this listing https://…" work too. While the user is still in Safari or the
  app's web view, the extension's preprocessor JS (in `app.json`) copies the page's JSON-LD and meta tags into
  the share. So the address is usually found **without fetching the page at all**, which avoids the 403 problem.
- **Address extractor** (`src/lib/extract.ts`), pure plus a fetch wrapper. It tries, in order: JSON-LD
  `PostalAddress` (with `GeoCoordinates` when present) from the share metadata; then the page fetched on the
  phone (JSON-LD → `og:street-address` → `og:title` → `<title>`); then the address in the URL slug (Zillow
  puts it there); then it asks the user, pre-filling any half-found guess. Text is geocoded with Photon through
  core. A confirm card and one **Save** tap store `{address, lat, lng, listingUrl, site, city, savedAt}`.
  You can also use **Paste link** on the Saved screen.
- **Map + report:** full-screen MapLibre on OpenFreeMap Positron (with an OSM raster fallback) and a pull-up sheet
  (30% / 58% / full; 180 ms ease-out, instant with Reduce Motion). Search and chips sit in the sheet header,
  within thumb reach. Commute bands, noise grid, food/daily heatmaps, crime heatmap and parking points are drawn
  from each layer's `render`/`polarity` with core's `scaleExpression`/`heatRamp`, so the colors match the web
  exactly. There's a legend with the unit, a walk-mode switch, MBTA lines, item lists with scale-colored minute
  pills, links ("Open transit … in Google Maps"), notes and per-layer sources.
- **Failure handling:** each layer loads on its own. A failed layer shows "Couldn't load — <reason>" with
  **Retry** (in the panel, and as a tap on its summary row), and the overall score lists what it left out.
- **Saved:** listings (each opens its report; the listing link reopens the original page), places with one ★
  primary (a skippable first-run prompt), compare (a sub-score table that runs one apartment at a time to respect
  rate limits, cached), and a share link using the web codec. Opening a web `#s=` or `#r=` link through the share
  sheet imports it.
- **Look:** DESIGN.md's "survey plate": ink, paper, chartreuse only on chrome (wordmark square, primary button,
  slider thumb, active-chip underline), with Bricolage Grotesque, IBM Plex Sans and Plex Mono bundled through
  `@expo-google-fonts`.
- **Core:** consumed through Metro `watchFolders` plus a module alias and tsconfig `paths` (no workspace).
  `configureCore()` gives core a SQLite kv-store cache and the Pages data URL. There is one `core:` commit:
  `shareHash` / `parseShareHash` (an additive helper for the `#s=` hash; it also reads the web's `#r=`).

### Verified overnight
- `npx tsc --noEmit`: clean.
- `npx jest`: 27 tests. They cover the extractor fixtures (apartments.com JSON-LD, Zillow `og:title`, a page with
  no address), the fallbacks (403 → URL slug, share-sheet title, share-sheet JSON-LD with no fetch, geocode miss →
  ask with hint), the share-intent handler, the share-link round trip through the core codec, and the
  saved-place/primary rules.
- `npx expo prebuild --platform ios --clean`: succeeds, and generates the `AreaReportShare` target with both App
  Group entitlements and the preprocessor JS. `ios/` is not committed.
- `npx expo export --platform ios`: the full Hermes bundle builds, so Metro resolves core, the fonts and every
  import.
- `npx expo-doctor`: 18/20 pass. The two failures are the two checks that need network access (`exp.host`
  config schema and the React Native Directory lookup), which this sandbox blocks.

### What was cut / not verified
- **Nothing has run on a device or simulator.** Linux sandbox, no Xcode, and `eas build` was off-limits. The live
  services (Photon, Valhalla, MBTA, Overpass, OpenFreeMap) were also unreachable from the sandbox, so no layer
  has been seen with real data on the phone.
- No LERC decoder on the phone, so noise **outside** the pre-built Boston box uses core's sample-only fallback
  (inside the box it uses the pre-built grid). This is the same contract as the web without `decodeLerc`.
- No map tap-to-report (long-press a point) and no dark mode: the app is light-only, matching DESIGN.md.

### Known issues / things to watch on the device
- The share-sheet entry is labelled **"AreaReport Share"**, not "AreaReport". The plugin uses that name for the
  Xcode target too, and "AreaReport" would collide with the app target.
- If a listing page renders its address only client-side and its JSON-LD carries no address, the extractor falls
  back to the title or the slug, or asks. apartments.com pages are expected to carry a JSON-LD address, but that
  couldn't be checked live from the sandbox; the fixture is hand-written in that shape.
- When the radius changes, Food/Daily/Parking briefly clear the map while they reload (they're cached after the
  first load).
- While the sheet is at the half or full snap, the floating legend sits under the sheet. The panel has its own
  legend.

### Decisions made without the owner
- **Share-sheet JSON-LD:** besides fetching on the phone, the share extension reads the page's JSON-LD and
  meta tags inside Safari and hands them over. This is the first strategy tried, and fetching is the fallback.
- **URL slug** is an extra fallback before asking (Zillow URLs carry the full address).
- **Share-link hash `#s=<payload>`**, added to core as `shareHash`/`parseShareHash`. The web run's `store.ts`
  already uses `#s=`/`#r=` with the same codec, so the two apps are compatible.
- **Storage:** `expo-sqlite/kv-store` (the Expo-recommended AsyncStorage replacement) for saved data and for
  core's cache. Fonts come from `@expo-google-fonts` (bundled with the app, so no runtime requests).
- **Sheet full height** stops below the top-left wordmark pill (DESIGN.md's 92% would cover it on a notched
  iPhone).
- The address pin is ink with a chartreuse ring. It counts as chrome, not data, so the brand never appears in a
  data color.
- **Compare** scores each saved apartment in turn (cached for the session) rather than all at once, to stay inside
  the MBTA/FOSSGIS limits.
