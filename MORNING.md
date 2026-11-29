# Good morning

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
