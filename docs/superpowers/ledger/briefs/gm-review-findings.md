# gm-review: feat/ground-menu (5242822..721cfdf)

Read-only. Checks run: `npm run typecheck` (fails, see F3), eslint on touched trees (clean), prettier on code and docs (clean), vitest on the touched areas (80 files, 1060 tests pass). Measurement scripts are in `scratchpad/gm/*.mjs`. Run them with `node --import tsx <script>` from the worktree.

No S1 found. The seams agree: server `tryDropoff`, bots, `fareTimeLimit`, `CustomerPool` distance, client beacon, navigator, minimap and `announcePickup` all use `dropoffPoints(city)[destinationIndex]`. Client and server run the same function on the same JSON, so they get identical points. Shallow and deep water agree across `isSubmerged`, `isWading`, `isInWater` (drop-off clearance, kerbside, road graph) and the client predictor, which shares `stepCar`. The `carrying` → `customerCue` → minimap/objective path is consistent. Menu radios and the C/G/M keys go through the same `Match` setters, and `syncMenu` keeps them in step. The regenerated terrain meets the slope limit on every land–land pair (max 0.203). No building base floats above the terrain (0 with a gap over 0.3 m). The `SITE_DEPTH` bound holds.

---

## F1 — S2: some drop-offs are 300 m or more from their landmark, across the Thames

- `shared/src/dropoff.ts:55-78`, `server/src/game/customers.ts:93-103`
- Scenario: `london-covent-garden`. Royal Festival Hall `[356,-367]`, Hayward Gallery `[392,-396]`, Queen Elizabeth Hall and Christine Schwarzman Square sit on South Bank roads. `RoadGraph.keepLargestComponent` drops those roads, so all four drop-offs collapse to one point `[298,-57]` on the north bank, 301–352 m away. The customer is still told "Royal Festival Hall". The landmark model and name are across the river, while the beacon sits on a north-bank street. Westminster has the same problem on a smaller scale: Skateboard Graveyard is 136 m off and Old Admiralty Building 100 m off. The Game Rules doc records the issue, but the user's decision was "nearest reachable _kerbside_ point", and these points are not kerbside.
- The real-city test (`dropoff.test.ts:124-150`) checks that each drop-off is clear and routed, but not how far it moved, so it passes with 352 m.
- Fix: drop landmarks whose drop-off moved more than about 60 m (or whose landmark has no routed road on its own side) from `CustomerPool` destinations. Mapgen could also flag them. Then add a max-move assertion to the real-city test.

## F2 — S2: drop-offs land in front of edge blockades

- `shared/src/dropoff.ts:42-48` (`isClear`)
- Scenario: the check `nearBlockade(city.props, x, y)` (15 m) catches drop-offs for London's Royal Opera House `[259,825]`, Covent Garden's Royal Opera House `[-53,436]`, and Westminster's Royal Festival Hall, Skateboard Graveyard (`[476,216]`, 8 m from the east edge) and Mall Galleries `[-475,324]`. The cab, the bots and the route ribbon are sent onto the dead-end stub at a hoarding. This breaks the invariant in `Navigation.md:21` ("Bots route only to customers and landmarks, which are never within 15 m of a blockade … the route ribbon never leads into one"). Spawns and coins use the 15 m keep-out; drop-offs only get the 3 m wall clearance.
- Fix: add `!nearBlockade(this.city.props, x, y)` to `DropoffSite.isClear`, and assert it in the real-city test.

## F3 — S2 (blocks merge): `npm run typecheck` fails

- `shared/src/dropoff.test.ts:1`: `import { readFileSync } from "node:fs"`. `shared/tsconfig.json` has no node types, so tsc reports `TS2591: Cannot find name 'node:fs'`. No other shared file imports `node:`.
- Fix: move the real-city block to a server test (the server has node types and already reads `shared/data` in `simulation.test.ts`), or add node types for test files only. Don't widen `shared` runtime types.

## F4 — S2 (perf): `dropoffPoints` rebuilds the world and the graph, synchronously before the first frame

- `shared/src/dropoff.ts:28-33`, `client/src/play/match.ts:277` and `:378-385`, `server/src/game/simulation.ts:131-143`
- `DropoffSite` builds its own `CollisionWorld` and `RoadGraph`. On the client, `Match` calls it before `new CollisionWorld(city)` and before the first frame. That undoes the deliberate deferral of the navigator graph to "right after the first rendered frame" (`Navigation.md`, Graph build). The graph is then built a second time for the navigator. On the server, `createCityRuntime` builds a world and a graph, and `dropoffPoints` builds both again. This happens on the event loop the first time a city loads, so ticks stall for running matches.
- Measured in desktop Node (warm / cold):

  | City          | Whole `dropoffPoints` | Search only                                       |
  | ------------- | --------------------- | ------------------------------------------------- |
  | london        | 142 / 234 ms          | ≈ 23 ms; the rest is the duplicate graph (116 ms) |
  | covent-garden | 205 / 337 ms          | 194 ms                                            |
  | soho          | 50 ms                 | –                                                 |
  | westminster   | 51 ms                 | –                                                 |

  Expect 3–5× on phones.

- In Covent Garden the search cost comes from the far landmarks in F1. Every lane within 350 m is fully sampled, and `laneCandidates` allocates and sorts every 1 m × 5-offset candidate (`dropoff.ts:88-105`).
- Fix: `dropoffPoints(city, world, graph)` reuses the existing world and graph (the server already has both). On the client, compute the points right after the navigator graph and reuse it; they are needed only once a fare is carried. Fixing F1 removes most of the search cost.

## F5 — S2: the boarding jump and the pickup ring start at the road stop, not the kerb figure

- `client/src/play/match.ts:686` (`from: [customer.x, customer.y]`), `client/src/play/match.ts:1253-1261` (`showPickupRing` at `target.position`), against `client/src/render/worldView.ts:545-557` (`kerbPoint`)
- Scenario: a customer is drawn on the pavement up to `width/2 + 1.2` m (8.2 m on a 14 m road) from the server stop. At pickup the figure disappears from the pavement and the jumper starts mid-carriageway: a visible pop on every pickup. While hunting, the lime guidance `PickupRing` sits on the road centreline, and the customer's own coloured ring sits at the kerb, so two rings show up to 8 m apart.
- Fix: make the kerb point available to `Match`. Either expose `WorldView.kerbPoint(customer)`, or compute it in `Match` and pass it in. Use it for the board jumper's `from` and for `showPickupRing`.

## F6 — S2 (docs): several changed claims don't match the code

- `docs/architecture/Game Rules.md` §Fare timer says the route runs "to the destination landmark … plus the straight gaps … from the road to the landmark". The code routes to the drop-off point (`simulation.ts:950-956`).
- `docs/architecture/Game Rules.md` §Customers says "Destination: a random landmark ≥ 150 m … away in a straight line". The distance (and so the colour and pay) is now measured to the drop-off point (`customers.ts:98-103`).
- `docs/architecture/Navigation.md:34` says "Target while carrying: the fare's destination landmark". It is now the drop-off point (`navigation.ts:75-77`).
- `Navigation.md:21`: the blockade claim is false for drop-offs (F2).
- `Navigation.md` §Guide arrow doesn't say the arrow is off by default or toggled by G and Settings, and the intro still says "the guide arrow looks ahead along it" as if it were always shown.

## F7 — S3: How to play still says all water resets the cab

- `client/src/ui/howToPlay.ts:83`: "Driving into water puts you back on a road … costs 3 s". Only deep water (2000 m² or more) does that now. Fountains slow the cab and cost nothing.
- Fix: "Driving into the river or a lake…" and add "fountains only slow you down".

## F8 — S3: tests that would pass with the rule broken

- `server/src/game/simulation.test.ts:195` checks `fareTimeLimit(graph, stop, fare.destination.position)`, which is the landmark, not `runtime.dropoffs[i]`. It passes only because the test-city landmarks are open spots, where drop-off equals landmark. If the server reverted to the landmark, it would still pass. The `deliver()` helper (`:39`), `economy.test.ts:27` and `rounds.test.ts:158` park on the landmark for the same reason. Fix: use `runtime.dropoffs[fare.destinationIndex]`.
- `server/src/game/simulation.test.ts:644-670` ("delivers most fares in time"): bots drive about 23.6 m/s against the 8.8 m/s calibration, so the test also passes with the timer at roughly 0.4×. It guards neither the "+10 %" rule nor the floor. Fix: drop it, or assert something the calibration actually promises.
- `client/src/render/crowdMood.test.ts` `customerCue`: asserts a two-entry constant table, which the project rules forbid. The behaviour that matters (no ring or marker while carrying) is in `WorldView.drawCustomers` and is untested.

## F9 — S3: duplicate segment-distance helpers

- The branch adds `dropoff.ts:81` (`distanceToLane`) and `kerbside.ts:16-56` (`project`, `nearestSegment`, `onAnyRoad`). These sit beside the existing `perimeter.ts:70`, `physics.ts:766`, `client/src/render/cityMath.ts:66` (exported) and `crowd.ts:101`.
- `kerbside.onAnyRoad` scans every road for each probe, up to 18 per new customer (0.24 ms per call on London, which is fine). `WorldView` already owns a `CrowdSpots` whose grid-backed `onRoad` answers the same question.
- Fix: export one shared `distanceToSegment` and have kerbside use `CrowdSpots.onRoad` / `cityMath`.

## F10 — S3: fare-time cache keyed by float strings

- `server/src/game/fareTime.ts:24-37`: keys look like `"x,y:x,y"`. The cache is bounded by stops × landmarks, which on London is 1390 × 50 ≈ 69 500 entries. That is about 10–18 MB per city for the process lifetime (the ledger measured 17.9 MB).
- Fix: key by stop index × `destinationIndex` into a `Float32Array` (≈ 280 KB). The ledger lists this as a skipped change.

## F11 — S3: the drop-off fallback is unchecked

- `shared/src/dropoff.ts:77`: `best ?? this.graph.snap(...)?.point ?? landmark` returns a snapped point without `isClear`, so it can sit within 3 m of a wall. No current city hits it. Once F1 removes unreachable landmarks, the fallback can go.

## F12 — S3: shallow water is excluded from the slope limit

- `tools/mapgen/terrain.ts:136-147`: `limitSlope` skips every water node. Now that small water is drivable, land-to-fountain steps reach 5.5 m per 8 m cell (london and covent-garden; westminster 3.4 m, soho 3.9 m). The Trafalgar fountains measure only 1–2 m dips, so this is acceptable. Optionally, include bodies under `DEEP_WATER_M2` in `limitSlope`.

## F13 — S3: walkers tether at the desktop leash rate on every profile

- `client/src/render/walkers.ts:123` uses `LEASH_RATE_MAX` (0.14). Fauna uses the profile rate (phone 0.1, low 0.07). On phone and low profiles, 4–7 % of groups stand frozen without a dog. This is documented. Optionally, pass the active budget rate to `Walkers`.

## F14 — S3: fragile spread in mapgen stats

- `tools/mapgen/index.ts:32`: `Math.max(...decodeHeights(...))` spreads 58 k values (London). That is under V8's limit, but a bigger city would throw `RangeError`. Use a loop or `reduce`.
