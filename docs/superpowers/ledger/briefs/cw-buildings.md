# cw-buildings — buildings sit properly on slopes

Read `docs/superpowers/ledger/briefs/cw-common.md` first. Task name `buildings`, ports 3153/5253, browser session `cw-buildings`.

## Problem (user)

"Buildings should also take slope into consideration, it looks like it's still clipping."

## Known (lead)

- `tools/mapgen/terrain.ts` (smooth-first pipeline, no building site shaping since gm-smooth) produces the terrain grid; buildings get `base` = lowest ground under the footprint (`convert.ts`/`terrain.ts`), the client extrudes from `base` (`client/src/render/cityGeometry.ts:313`). Terrain mesh: find where the client builds it (cityGeometry / chunks). Building rise p95 ≈ 4.3 m in London: the uphill side of a building has up to several metres of terrain above its base, so the ground mesh passes through walls/doors, and the facade's ground floor is buried uphill.
- The previous attempt that lowered ground within 8 m of every footprint made roads bumpy (user rejected). Road smoothness must not regress: `bumps.mjs` road curvature p95/p99 and grade p95 per city must stay ≤ the base values (measure the base first).

## What to do

1. **Investigate**: screenshots from the chase camera along streets on slopes (find them: buildings with the largest rise), list the failure kinds (terrain through walls, buried doors/shopfronts, floating corners, gaps under walls, triangles of terrain poking through interiors, mismatch between data heights and rendered terrain mesh interpolation).
2. **Fix** in the way that looks right from the street, evidence-led. Options to weigh: a stepped plinth/foundation skirt per building (stone base following the ground along the facade so downhill sides look like a raised basement and uphill floors aren't buried — e.g. base at lowest, a plinth visible down to the ground, ground floor detail starting at the highest ground), flattening the terrain locally inside the footprint only (not outside it, so roads don't change), clipping/hiding terrain triangles fully inside footprints, making the terrain mesh interpolation match the height function. Pick the combination with no regression in road smoothness. Building colliders/physics (`shared/src/physics.ts`) must stay consistent with what's drawn.
3. Check all four cities and both quality tiers.

## Fence

Building code in `tools/mapgen/convert.ts` and `tools/mapgen/terrain.ts` (no road code; another worker edits road code in convert.ts), their tests, building and terrain mesh code in `client/src/render/cityGeometry.ts` / `chunks.ts` (not roads/markings), `shared/src/physics.ts` only if building collision must change, `shared/data/*.json` (regenerate all four; the lead regenerates again after merge), `docs/architecture/City Pipeline.md` §Buildings/§Terrain grid, `docs/architecture/Terrain and Physics.md`, `docs/art/City and Landmarks.md` (buildings).

## Tests (behaviour)

One per rule (e.g. plinth reaches the ground at every footprint corner, terrain inside a footprint never rises above the building's floor, roads outside footprints unchanged). Break each once.

## Report

Plus: failure kinds with before/after screenshot pairs, bumps.mjs before/after per city, building rise stats before/after.
