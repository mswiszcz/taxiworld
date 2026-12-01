# cw-roads — road generation upgrade loop

Read `docs/superpowers/ledger/briefs/cw-common.md` first. Task name `roads`, ports 3151/5251, browser session `cw-roads`.

## Problem (user)

"Some of the roads are still messy, run an upgrade loop so the code generates roads properly." Previous fix (in the base): one-way dual carriageways get one-way widths and no yellow centre line (`tools/mapgen/convert.ts`, `client/src/render/streetMarkings.ts`, `docs/architecture/City Pipeline.md` §Roads).

## Loop (your design, evidence-led)

Repeat up to 4 rounds, stop when a round finds nothing new:

1. **Find mess**: tour all four cities from the chase camera (teleport the cab to spots) and top-down. Also measure with a script (keep it in the scratch dir, not the repo): overlapping asphalt of non-connected roads, markings crossing other roads/junction boxes, centre lines/dashes running through junctions or roundabouts, crossings (zebra) on top of each other or mid-junction, road ribbons z-fighting with each other or with pavements/squares, slivers/spikes at sharp bends or ribbon self-intersection, short stubs/duplicated ways (OSM duplicates, `service`/`footway` mapped on top of carriageways), kerbs/pavements cutting across roads, gaps at junctions. Record a count per category per city.
2. **Fix the biggest category at its source** (mapgen data first, then the road/marking mesh builders), generically — never per-street patches or name lists.
3. **Re-measure** and screenshot the same spots.

Keep everything that already works: no doubled yellow lines (count stays 0), one-way handling, bridge decks, road smoothness (bumps.mjs curvature p95/p99 must not get worse), drop-off points and road graph (`shared/src/roadGraph.ts`, `shared/src/dropoff.ts` tests stay green).

## Fence

`tools/mapgen/convert.ts` (road code only; another worker may touch building/terrain code in convert.ts and `terrain.ts` — not you), new files under `tools/mapgen/` for road cleanup, `tools/mapgen/*road*` tests, `client/src/render/streetMarkings.ts`, road/pavement/junction mesh code in `client/src/render/cityGeometry.ts` (not buildings) and any road-only render module, `shared/data/*.json` (regenerate all four; the lead regenerates again after merge), `docs/architecture/City Pipeline.md` §Roads, the doc describing road markings (`docs/art/City and Landmarks.md`).

## Tests (behaviour)

One per rule you add (e.g. duplicate way removed, marking clipped at junction box). Break each once.

## Report

Plus: the per-category counts table per round per city, and before/after screenshot pairs per category.
