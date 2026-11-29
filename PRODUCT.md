# AreaReport — product

**One page per address that tells a renter what living there is like.** Apartment sites describe the unit;
AreaReport describes the place around it: how long the commute is, what's within a walk, how much crime,
how loud, where to park. Each answer is a map layer plus a 0–100 sub-score with a one-line verdict, rolled
into one overall score.

## Who it's for
Renters checking a specific address, usually with a listing open in another tab. They're comparing a
handful of apartments over a few weeks. They want an honest, fast read, not a real-estate brochure.

## Coverage
Boston, Cambridge, Somerville and Brookline get every layer. Other US addresses get commute, places
(food, daily needs), noise and parking; crime says "Not available here yet".

## The job, in order
1. Type an address (autocomplete) → the report opens.
2. First visit: say where you go most (work or school). Skippable. More places can be added.
3. Read the summary card: overall score and every sub-score with its verdict and threshold.
4. Pick one layer chip (Commute · Food · Daily needs · Crime · Noise · Parking) to color the map and see detail.
5. Drag the radius slider (walk minutes, 5–30) to redefine "nearby".
6. Save the apartment (optional listing link), compare saved apartments side by side, share by link.

## Principles
- **The data is the loudest thing on screen.** Chrome is confident but recedes when a layer is on.
- **Every score shows how it was judged.** Fixed thresholds next to each number; no hidden weights.
- **Honest about gaps.** A layer that failed says "Couldn't load — retry"; one with no data says so;
  the overall score says which layers it left out.
- **No account, no server.** Saved items live in the browser; sharing puts them in the URL.
- **Keyless, polite to free services.** Debounce, cache, rate-limit, attribute.

## Non-goals (v1)
User-defined score weights, meters/permits/street sweeping, accounts, listing scraping on the web.
