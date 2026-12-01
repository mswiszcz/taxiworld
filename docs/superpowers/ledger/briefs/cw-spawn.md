# cw-spawn — no spawns in courtyards, no roads through buildings

Read `docs/superpowers/ledger/briefs/cw-common.md` first, with base SHA `127e780ac751e0a6d93fea96aa56db6502e17aeb` (not a17d4a0). Task name `spawn`, ports 3154/5254, browser session `cw-spawn`.

## Problem (lead, live drive on the merged build)

The cab spawned on a short minor road that runs through an archway into a closed courtyard, boxed in by building walls on three sides, with the way out blocked by building geometry. Screenshots: `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/cw/lead/6.png`, `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/cw/lead/9.png`. Earlier workers also reported live spawns "landing on pavement or in the river".

## Known

- `tools/mapgen/convert.ts` `sampleSpawnPoints`: every major/minor road sampled every `SPAWN_SPACING`, kept if `isFree`. `server/src/game/simulation.ts` `shiftSpawns` = `innerSpawnPoints(...)`; `randomShiftSpawn` picks one at random. Spawn points are also customer stops (`customers.ts`), parcels and fare-time origins.
- OSM maps roads through building passages (`tunnel=building_passage`, `covered=yes`, `layer=-1`, `access=private`/`destination`, `service=*`) on top of building footprints, so the drawn road vanishes into a wall.

## What to do

1. **Measure** per city: spawn points (a) not on the largest connected component of the drivable road graph (`shared/src/roadGraph.ts`), (b) with less than ~40 m of drivable road reachable in some direction before a wall/dead end, (c) on a road segment that crosses a building footprint, (d) on pavement/water. Count roads/segments crossing building footprints too.
2. **Fix at the source** (generic rules, no name lists):
   - mapgen: roads through building passages / private courtyard access are dropped or cut at the footprint (decide from evidence: does the passage lead anywhere drivable? Usually no). A road piece cut off from the main network is dropped if it is a short stub.
   - spawn points only on the largest connected drivable component, with an open run ahead (e.g. both directions along the road clear for the cab for ≥ 20 m), and never within a footprint.
   - server: `randomShiftSpawn` keeps working with the new list; the cab's initial heading points along the road (check it does).
3. Regenerate all four cities. Keep every existing guarantee: doubled yellow count 0, bumps.mjs road curvature no worse, drop-offs (`shared/src/dropoff.ts` tests), customer stops, parcels.
4. Live check: start 10 shifts in London (Back to garage → Drive again) and screenshot each spawn; all must be on an open street.

## Fence

`tools/mapgen/convert.ts` (road filtering + spawn sampling), `tools/mapgen/roads.ts` (+ tests), `tools/mapgen/validate.ts`, `server/src/game/spawns.ts` + the spawn hunk of `simulation.ts` (+ tests), `shared/data/*.json`, `docs/architecture/City Pipeline.md` §Roads/§Spawn points, `docs/architecture/Server.md` spawn lines.

## Tests (behaviour)

Passage road dropped/cut; stub off the main component dropped; spawn rejected inside a footprint / on a dead-end court / off the main component. Break each once.

## Report

Plus: the counts (a)–(d) and roads-through-buildings per city before/after, and the 10 spawn screenshots' paths.
