# Ads project 1: final review

Range: `5242822..354ecdc` (feat/ads), excluding the ledger and briefs. All docs and spec-drift points are dropped: commit fd3014e (after this range) already documents `ads`, `/api/ads/creatives/:file`, `welcome.ads` and the clock rotation.

## What I ran

- `vitest run shared tools client/src/render/adView.test.ts server/src/ads`: 22 files, 413 tests, all passed.
- `vitest run server/src/game/world.test.ts server/src/game/party.test.ts`: 73 tests, all passed.
- `tsc` on all four projects: clean.
- `eslint` and `prettier --check` on the changed areas: clean.
- `validateCity` on all 4 committed city files: no ad-slot errors. Soho has 1 error that is not about ads.
- Slot counts per city, as billboard / post / wall:
  - london: 27 / 118 / 133
  - westminster: 8 / 25 / 20
  - covent-garden: 4 / 25 / 35
  - soho: 1 / 37 / 49
- All 9 creative PNGs match the `AD_FACES` pixel sizes.

## Seams that check out (no action)

- **Physics change to `halfWidth`.** Before this range every wall segment had `halfWidth: 0`: building edges, perimeter lines and blockade edges all go through `addWall`. So `distance - 0` behaves exactly as before. Bridge decks live in their own `decks` grid and are untouched. `SpatialGrid.addSegment` already padded by `halfWidth`. No change in behaviour.
- **Client and server use the same collision world.** The only runtime `new CollisionWorld` calls are `client/src/play/match.ts:268` and `server/src/game/simulation.ts:130,246`. Both are built from the full `CityData`, so prediction and the authoritative simulation both include the legs. `coinSites` and `RoadGraph` use the same world.
- **No `CityData` is built without `adSlots` at runtime.** Mapgen validation deliberately passes `{...city, adSlots: []}` to `createSiteChecks` (`tools/mapgen/validate.ts:285`). This stops a post's own leg from failing its own clearance check. Spacing to spawn points and props is enforced by `createAdSlotCheck` instead.
- **Party rounds.** `PartyRounds` buffers `ads` messages in order and keeps them when it collapses snapshots. Each round gets a fresh `World` with that map's runtime, so `welcome.ads` matches the map. `Match` connects only after `cityView` exists, so `welcome.ads` is never dropped.
- **Creative route.** The id must match `^[a-z0-9][a-z0-9-]{0,63}$`, which rules out `/` and `.`, so the path cannot be traversed. The tests cover an encoded `../`.
- **Leftovers.** No comments in new code, no alias methods.

## Findings

### S2-1: Billboards face across the road, not towards oncoming traffic

- **Where:** `tools/mapgen/adSlots.ts:192` sets `heading: angle - side*PI/2`. `osmCandidates` (`adSlots.ts:100-114`) does the same, aiming at the nearest road point.
- **Spec:** "Billboards along primary/secondary roads facing oncoming traffic".
- **What happens:** every billboard face lies parallel to its road. A cab on the road sees it almost edge-on until it is close.
- **Why it matters for project 2:** take the spec's impression rule (in front of the face < 70°, heading within 60°) and a lateral offset `s = width/2 + 4` (about 10 m). The cab only qualifies while it is between about 0.58·s and 2.75·s along the road, roughly 6 to 27 m. At 30 m/s that window lasts under 1 s, so the "at least 1 s" rule almost never triggers on billboards.
- **It is also less readable from the cab now**, which goes against the verify-from-cab bar.
- **Fix:** turn the face 30–45° towards traffic approaching on that side (left-hand traffic for the London maps). Leg collision and rendering both derive from `heading`, so they follow automatically. Update the "sets them beside the road, facing it" test in `adSlots.test.ts`, and check the on-road face samples still pass at the new angle.

### S2-2: A browser-cached city JSON without `adSlots` crashes match start

- **Where:**
  - `server/src/http/public.ts`: `/api/cities/:id` sends `cache-control: public, max-age=3600`.
  - `client/src/render/cityView.ts:321` calls `new AdView(city.adSlots, …)`.
  - `adView.ts:161` runs `for (const slot of slots)` with no fallback.
- **Scenario:** a player loaded a city in the hour before a deploy. The new client JS gets the cached old JSON, and `AdView` throws a TypeError inside `Match.start()`. The loading screen hangs and the page has to be reloaded.
- **Physics stays consistent only by luck:** `CollisionWorld` tolerates the missing field (`?? []`), so the client predicts without legs while the server collides with them. That causes rubber-banding at every billboard for up to an hour.
- **Same exposure on the server:** if anyone drops a regenerated city file without `adSlots` into `shared/data`, `World` throws in its constructor (`world.ts:57`).
- **Fix:** version the city URL or response (data hash or build id in the path, or `no-cache` plus an ETag). That fixes the mismatch, not just the crash. At minimum, parse city files on load (the server `cityStore`) so a missing field fails loudly. I would not add `?? []` to `AdView` alone: it hides the prediction mismatch.

### S3-1: Billboard leg geometry is duplicated as magic numbers between physics and rendering

- **Where:** `shared/src/physics.ts:353-358` (setback 0.4, ±4.5, radius 0.3) and `client/src/render/adView.ts:87-91` (setback -0.4, ±4.5, rendered radius 0.25). The post pole is collision radius 0.12 against rendered 0.08.
- **Scenario:** someone retunes the frame in `adView.ts` and the collision legs silently stop matching what the player sees. Today they are already about 5 cm apart.
- **Fix:** add the leg offsets and radii to `AD_FACES` (or a sibling `AD_FRAMES`) in `shared/src/ads.ts` and use them on both sides.

### S3-2: The creative route reimplements static serving

- **Where:** `server/src/http/adCreatives.ts:13-28`. `@fastify/static` is already a dependency (`app.ts` uses it for the client).
- **Problem:** the hand-written route reads the whole file on every request, sends no ETag or Last-Modified (so revalidation after max-age is a full re-download), and duplicates the ENOENT-to-404 handling.
- **Fix:** register `fastifyStatic` with `root: adDirectory`, `prefix: "/api/ads/creatives/"`, `decorateReply: false`, and an `allowedPath` that checks the id regex. Keep the existing tests.
- **Naming nit:** rename `adCreativeRoutes` to `registerAdCreativeRoutes` to match `register*Routes`. It does not need to be `async`.

### S3-3: Nothing checks that `HOUSE_CREATIVES` matches the files in `server/ads/`

- **Where:** `server/src/ads/houseAds.ts`.
- **Scenario:** someone renames or removes a PNG, or adds an id without rendering it. Every slot on that rotation shows the placeholder, with only a client console warning.
- **Fix:** one test that each `HOUSE_CREATIVES` id has a `server/ads/<id>.png`. This tests a real seam between data and assets, not a constant.

### S3-4: Validation is weaker than generation for wall slots

- **Where:** `tools/mapgen/validate.ts` `adSlotErrors` / `createAdSlotCheck` wall branch.
- **What it checks:** only "2 m in front is clear" and "on some building edge".
- **What it does not check, and generation assumes:**
  - the building is tall enough (`elevation + height + 2 = 14 m`);
  - the edge is at least the 6 m face width (generation uses 8 m);
  - the edge is not a party wall.
- **Scenario:** a hand-edited or future-generator slot puts a 12 m mural on a 9 m building and validation passes.
- **Fix:** look up the owning building and edge in `onBuildingEdge`, and check height, length and that it is not a party wall.

### S3-5: Billboard legs share one ground height

- **Where:** `adView.ts:162,87-91`. A single `groundHeight(slot.position)` is used for both legs, 9 m apart.
- **Scenario:** on a sloped street one leg floats and the other sinks.
- **Fix:** sample the ground at each leg position for the leg matrices.

### S3-6: Test gaps around the anti-goals

- **Mapgen:** `adSlots.test.ts` and `validate.test.ts` do not cover rejection near a ramp run-up, a landmark, a spawn point or a prop, or the `MAX_SLOTS` caps. Those are exactly the spec's "no slot may block…" anti-goals.
- **Client:** no `partyRounds` or `partySession` test shows an `ads` message buffered before attach and replayed in order.

### S3-7: Exports used only inside their own file

- **Where:** `adFaceSamples` and `interface Segment` in `tools/mapgen/validate.ts`.
- **Extra confusion:** `Segment` also shadows the same name in `physics.ts`, `geometry.ts` and others.
- **Fix:** drop the `export`s, or rename it to `RoadSegment`.

### S3-8: Mapgen makes a second Overpass round trip for advertising nodes

- **Where:** `tools/mapgen/overpass.ts` `buildAdvertisingQuery`, `index.ts:18`, and the extra `convertCity` parameter.
- **Fix:** add `'node["advertising"]'` to `SELECTORS` and filter in `convertCity`. That removes the extra query, the extra cache file and the extra parameter. The spec says `nwr`, but node-only is fine.

### S3-9: `render.sh` leaves headless Chrome running

- **Where:** `tools/adart/render.sh`.
- **Fix:** add `trap 'agent-browser --session "$session" close' EXIT`.

### S3-10: Negative-round handling is YAGNI

- **Where:** `server/src/ads/rotation.ts:264` (the double modulo) and its two "negative round" tests. The round is `floor(Date.now()/AD_ROTATION_MS)`, which is never negative.
- **Fix:** this is optional. A single `%` would do, and the tests could go.
