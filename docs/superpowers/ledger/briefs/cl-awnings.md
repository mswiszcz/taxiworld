# cl-awnings — shop awnings must not slow cars

Read `docs/superpowers/ledger/briefs/cl-common.md` first. Task `awnings`, ports 3166/5266.

## Problem (user)

3. "Ensure the roller blind doesn't slow cars." The user confirmed they mean the shop awnings (striped blinds over shopfronts).

## Known (lead)

- Recon says awnings are visual only: `client/src/render/cityGeometry.ts:66-73` constants, `:647 shopAwnings`, `facadeAtlas.ts:173` stripes. No physics on them.
- Physics walls come from building footprints and perimeter: `shared/src/physics.ts:202-207`, `resolveWalls` `:308-335` (restitution 0.3, friction 0.85), blocked moves revert `:463-467`, smashables (stalls, bins, bollards) `:337-348`, `:499-502` (×0.85 per tick).
- Possible real causes to check (don't assume): the cab grinding along a building wall that sits on/near the kerb where awnings are (footprints overlapping the road after the road-carving change, `tools/mapgen/convert.ts carveRoads`), awnings drawn over the roadway so the player steers into the wall behind them, street-stall/bin props under awnings, traffic cars slowing near shops.

## What to do

1. Reproduce live: drive along shopping streets with awnings (Soho, Covent Garden, Strand) from the chase camera; find where and why the car slows. Measure speed over time near awnings vs open street (log from the client or a server-side probe). Report the cause with evidence before fixing.
2. Fix the cause so driving past/under awnings never slows the cab or traffic: awnings must never overhang the drivable roadway (clip them to the pavement edge), and whatever physics object really slows the car near them is fixed in the right place (if it's a building wall poking into the road, report the data and fix the physics/geometry rule, not the symptom). If the fix needs mapgen changes, stop and report first.

## Tests (behaviour)

Awnings never extend past the kerb into a road; a cab driving straight along the street next to awnings keeps its speed (physics test with a building + awning-side street). Break each rule once.

## Fence

`client/src/render/cityGeometry.ts` (`shopAwnings` and its constants only), `client/src/render/facadeAtlas.ts`, `shared/src/physics.ts` (wall/smashable parts only; another worker edits decks/bridges in the same file — keep your hunks separate), their tests, `docs/art/City and Landmarks.md` (awnings), `docs/architecture/Terrain and Physics.md` (walls). Anything else: stop and report.

Report per gm-common plus the cause with evidence (speed trace, screenshots).
