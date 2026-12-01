---
tags:
  - ledger
status: closed
---

# Cab polish

Goal (user, 2026-12-01): 1) cab interior is still filled, now with a white rectangle; 2) traffic bounce much stronger, dependent on hit speed; 3) spawn new customers in the player's sight so there is someone to pick up immediately; 4) bridges get a superstructure above the deck; the dual-carriageway bridge is still broken (side wall across the carriageway at the ramp start, median kerb wedges rising out of the road, dark sunken band at the ramp foot); 5) buildings on sloped streets look tilted (asked before); 6) people and cars clip through the player cab.

Integration branch `feat/cab-world`, base `f1d9e1d`. Advisor: off.

## Findings before dispatch (recon)

- Interior: the slab is the cab body. `tools/art/vehicles.py:135-139` `side_profile` closes the body with a flat top at `belt` across the cabin; `cabin()` lays the `interior` floor at `belt+0.01` (:196-198), dashboard (:200) and seat backs (:202) stand on it, `driver_seat` at `belt-0.2` (:318), so the driver torso is buried 0.2 m. Same for hatch, roadster and `traffic.glb` (`dummy_driver` :293). `client/src/render/models/cabin.ts:98-119` cushions and rear bench sit at `belt`.
- Knocks: `server/src/game/traffic.ts:36` `TRAFFIC_KNOCK`; `knock()` :207: velocity = Δv × fling 1.3 capped 22; spin ×0.9 capped 7; rise = min(4.5, kick×0.3). Lane followers never brake for cabs (`gapAhead`/`nextSpeed` :475-480 look only at traffic).
- Customers: `server/src/game/customers.ts` `surround()` spawns only on unseen stops 40–200 m in 6 sectors and off the cab's own road; spawn spots are `city.spawnPoints` (every 35 m on road centrelines). `inSight()`: < 40 m, or ≤ 250 m within 60° of heading.
- Bridges: one deck per road span (`shared/src/physics.ts:613 bridgeSpans`), parapets on each rail, `client/src/render/cityGeometry.ts:1207 buildBridges`. Parallel carriageways each get their own deck and both side rails, so rails stand between and across them.
- Slopes: facades are level; `buildingParts` (`cityGeometry.ts:330-344`) starts the facade at the highest ground on the whole perimeter; `plinth` (:393-415) adds stone up to low+1 m and basement window storeys when the facade start is ≥ 3.5 m above the low point. The sloping pavement cuts through basement window rows and a wedge-shaped stone strip, which reads as a tilted shopfront.
- Clipping, traffic: client prediction (`client/src/net/prediction.ts:108-113`) ignores traffic; traffic drawn at now−100 ms (`match.ts:904`, `interpolation.ts:15`) while the cab is predicted ahead, so traffic is drawn 2–3 m behind the server; buffer freezes on late snapshots (`interpolation.ts:47`).
- Clipping, people: no physics; `crowdMood.ts` dodge only above 6 m/s (`DODGE_SPEED` :38), lane half-width 1.8 m across velocity, one dodge per scare, far walkers (> 45 m) never react (`worldView.ts` drawCrowd far branch), walkers check traffic once before crossing (`walkers.ts:39,177`), dogs fear only the own cab (`fauna.ts:312`).

## Decisions (lead)

- Interior: hollow the cabin in the Blender generator (floor just above the wheel-arch tops), add door-sill walls, rebuild every vehicle GLB, base cushions on the seat height.
- Knocks: impact-scaled fling, hop and spin with much higher caps; lane followers brake for cabs ahead.
- Customers: every empty cab keeps at least 2 interested people inside its view cone (25–110 m, ±45°), spawned there if missing; the out-of-sight sector top-up stays.
- Bridges: parallel carriageways crossing together share one deck with parapets only on its outer edges; superstructure (truss or arch) above long spans, visual only.
- Slopes: terraces step down the hill in level slices; plain stone plinth, no window texture cut by the pavement; shopfronts only where the plinth is low.
- Clipping: client blocks the predicted cab against interpolated traffic and pushes drawn traffic out of the cab; people dodge at any speed and get pushed aside by any vehicle footprint.

## Tasks

| Task        | Tier  | Branch      | Fence                                                                                                                                                          | Status | Verified SHA | Next       |
| ----------- | ----- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------ | ------------ | ---------- |
| cp-interior | haiku | cp-interior | tools/art/vehicles.py, client/public/models/{cabbie,hatch,roadster,traffic}.glb, client/src/render/models/cabin.ts(+test), docs/art/Vehicles and Characters.md | merged | 6151957      | live check |
| cp-knock    | haiku | cp-knock    | server/src/game/traffic.ts(+test), simulation.ts call site                                                                                                     | merged | bd2ff41      | live check |
| cp-hail     | haiku | cp-hail     | server/src/game/customers.ts(+test), docs/architecture/Game Rules.md customers paragraph                                                                       | merged | 8428311      | live check |
| cp-crowd    | haiku | cp-crowd    | client/src/render/{crowdMood,walkers,fauna}.ts(+tests), worldView.ts drawCrowd/drawCustomers/fauna hunks                                                       | merged | da6b128      | live check |
| cp-traffic  | opus  | cp-traffic  | client/src/net/{prediction,interpolation}.ts(+tests), match.ts traffic draw, worldView.ts drawTraffic                                                          | merged | 1fea403      | live check |
| cp-bridges  | opus  | cp-bridges  | shared/src/physics.ts bridgeSpans, cityGeometry.ts buildBridges, mapgen validate, shared/data                                                                  | merged | 558d835      | live check |
| cp-slopes   | opus  | cp-slopes   | cityGeometry.ts buildingParts/plinth/groundSpan, facadeAtlas.ts                                                                                                | merged | 54c88b6      | live check |
| cp-contact  | haiku | cp-contact  | shared constants, traffic.ts + prediction.ts constant defs                                                                                                     | merged | 5d994c0      | —          |
| cp-inputs   | opus  | cp-inputs   | simulation.ts input handling                                                                                                                                   | merged | 8b3488f      | live check |

## Worker runs

| #   | Tier  | Kind | Task          | Wall time | Outcome | Notes                                                                                                                                                                                                                                                                               |
| --- | ----- | ---- | ------------- | --------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | haiku | impl | cp-hail       | ~10 min   | clean   | used `stops` (destination-filtered) instead of raw spawnPoints — right call; visual check inconclusive (no marker seen)                                                                                                                                                             |
| 2   | haiku | impl | cp-interior   | ~15 min   | clean   | Blender renders only, no live check; seat flush with floor (driver_seat unchanged) — accepted                                                                                                                                                                                       |
| 3   | haiku | impl | cp-knock      | ~12 min   | clean   | brief gap: hop 0.25 could not meet the brief's own 1.5 m test (cab mass ratio) — worker raised to 0.5; lane check used driving line (traffic drives 2 m off centre); followers now match leader speed for traffic too; added reach filter after a 3× tick regression; spin untested |
| 4   | haiku | impl | cp-crowd      | ~25 min   | fixed   | brief gap: fauna call is in match.ts:1031 not worldView (fence extended); worker miss: skipped visual check in round 1; left 4 Vite servers running (lead killed)                                                                                                                   |
| 5   | opus  | impl | cp-traffic    | ~35 min   | clean   | new file trafficClearance.ts outside fence (fine); probe measured overlap 2.05 m → 0; found server input drop (→ cp-inputs) and duplicated constants (→ cp-contact)                                                                                                                 |
| 6   | haiku | impl | cp-contact    | ~5 min    | clean   | —                                                                                                                                                                                                                                                                                   |
| 7   | opus  | impl | cp-slopes     | ~40 min   | clean   | before shot reproduced the user's diagonal band; threshold 1.5 m / up to 8 slices (brief's 2.5 m left wedges); +30% building triangles (326k→423k London) — accepted, flag to user                                                                                                  |
| 8   | opus  | impl | cp-inputs     | ~20 min   | clean   | probe: straight-drive corrections 627/1351 (max 1.27 m) → 0; queue cap 6, grace 4 ticks, ≤2 catch-up steps, steps never exceed ticks                                                                                                                                                |
| 9   | opus  | impl | cp-bridges    | ~45 min   | clean   | root cause: OSM carriageways end metres apart so the last station's outer rail swung across the other; dark band = AO on abutment edge; truss/arch per bay for spans ≥150 m; open: Belvedere Rd 2.4 m under Waterloo approach (pre-existing)                                        |
| 10  | haiku | impl | cp-fix-view   | ~5 min    | clean   | walkers/customers keep full threat list on purpose (crossing lookahead and far view customers exceed nearCars reach)                                                                                                                                                                |
| 11  | haiku | impl | cp-fix-server | ~6 min    | clean   | brief gap: directedAlong distance is to the centreline, not the driving line — worker kept the perpendicular offset to the driving line (correct); reviewer probe now min speed 12.00 with a cab behind                                                                             |
| 12  | opus  | impl | cp-fix-net    | ~30 min   | fixed   | 3 rounds: round 2/3 were scope I added (deck flag for first-seen height in prediction, then drawing) — brief gap: first-seen height needs data the snapshot lacked; stall probe max correction 4.8 → 3.2 m                                                                          |

## Known limits (after verify)

- Review #14: a merged bridge abutment tip uses one midpoint height across ~30 m; on a cross-sloped bank this can leave a small ledge. Not validated. Left.
- Review #9: `nearestAhead` still allocates a `consider` closure and `Leader` objects per car per tick (the `cabs.filter` allocation is gone). Left; tick cost measured fine.
- Verify S3: bridge-lane traffic always sends the 6-element tuple (deck flag): bandwidth only.
- Verify S3: a cab stopped exactly at a lane junction (past one lane's end, before the next lane's start) is not seen as a leader.
- Verify #5: fixed by cp-fix-queue (held-tick shed).
  | 13 | opus | impl | cp-fix-queue | ~15 min | clean | rejected my shed trigger after probing it (made server stalls worse) and shed exactly the held ticks instead — right call |

## Round 2 (user, 2026-12-01 12:20)

Goal: 1) pedestrians must not run into buildings; 2) fix building rendering (screenshot: National Gallery roofline — stepped grey parapet bands covering the top window row); 3) optimise prop destruction — GPU spike on smash.

Findings (recon):

- Walls: nothing checks a displaced figure against buildings (dodge leap `crowdMood.ts:182-283`, `escapeCars` :120-140, fauna flee `fauna/behaviour.ts:84-86`, walker offsets `walkers.ts:110-134`). `CollisionWorld.isBlocked` (`shared/src/physics.ts:349`) only measures distance to wall edges, so a point deep inside a footprint passes; footprints are not stored as polygons.
- Roofline: `london.json` buildings[2881] (National Gallery, 170×110 m, 14 m slope, restyled civic h 15 by `landmarks.ts:84-88,245-253`). `terraceSlices` (`cityGeometry.ts:378-399`) slices it; each slice is only `top − highest` ≈ 5 m tall and slices differ ~1 m, so per-slice parapets (`parapet()` :878-920, trim #F6F0E2, overhang 0.35) step and cover a partial window row; `plinth()` :659 fills below with basement windows. Partly a cp-slopes regression (stepping), partly older (5 m body).
- Smash spike: likely first-use shader compile — `ChunkPool` (`render/chunks.ts:43,59,122`) material never drawn before the first smash; hit-word canvas textures + hidden sprites (`render/vfx/comicWords.ts` ~:276) created/uploaded on first use; no `compile`/`compileAsync` anywhere. Smaller: regrow `setGrowth` re-uploads the whole BatchedMesh matrices texture per frame for 0.6 s; `Particles.update` (`render/particles.ts:109-140`) and `ChunkPool.update` upload full buffers every frame even when idle.

| Task     | Tier  | Branch   | Status     | Verified SHA | Next   |
| -------- | ----- | -------- | ---------- | ------------ | ------ |
| cr-walls | haiku | cr-walls | dispatched |              | verify |
| cr-roof  | opus  | cr-roof  | dispatched |              | verify |
| cr-smash | opus  | cr-smash | dispatched |              | verify |
| 14       | haiku | impl     | cr-walls   | ~25 min      | fixed  | brief gap: single-pass push failed on shared terrace walls (28% landed in the neighbour) — worker measured it and asked; round 2 party-wall exits → 0.2% residual; worker miss: visual check skipped in round 1; left 2 servers the sandbox cannot kill |
| 15       | opus  | impl     | cr-roof    | ~35 min      | clean  | rejected 3 of my design points with screenshots (storey-rounded steps, highest-ground landmark height, size rule) — all right; triangles 422k → 416k                                                                                                    |
| 16       | opus  | impl     | cr-smash   | ~50 min      | clean  | first smash 21 ms / 3 programs → 2 ms / 0; warm-up adds 60–75 ms to loading but removes a ~240 ms cold first frame; round 2 (setPropBroken range, SoftPoints idle) was scope I added from its own findings                                              |
| 17       | haiku | impl     | cr-fix-b   | ~20 min      | fixed  | brief gap: S3-6 needed cityView.ts (fence); my answer crossed its report — resent; camera walls use the highest slice top per building (conservative)                                                                                                   |
| 18       | haiku | impl     | cr-fix-a   | ~25 min      | clean  | world build 238 → 9 ms; flagged the 84 ms first-call cost — lead added a warm-up call behind the loading screen at merge                                                                                                                                |
