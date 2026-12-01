# Task M — generate ad slots in mapgen and regenerate the four cities

Workspace: /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-m (branch ads/m). Read `ads-common.md` next to this file first. `tools/mapgen/.cache` is already copied in (Overpass + elevation cache).

Read: `tools/mapgen/index.ts`, `overpass.ts`, `osm.ts`, `convert.ts` (esp. ~:300-440, projection, `createSiteChecks`, the `adSlots: []` stub), `props.ts` (PropSite, `hashUnit` use, `JUNCTION_CLEARANCE`, `keepsDistance`, `byPosition`), `validate.ts`, `cities.ts`, `geometry.ts`, `shared/src/city.ts` (`Building.party` — read how it is produced in convert/footprints to know what its numbers mean), `docs/architecture/City Pipeline.md`.

## Goal

`CityData.adSlots` filled for `london`, `london-westminster`, `london-covent-garden`, `london-soho`. Slots read as a real city's ad furniture: billboards along main roads, posts at junction corners, murals on tall street-facing walls. They never block a road, ramp run-up, landmark, spawn point or another prop.

## Rules (starting values; you may tune numbers, report every change)

Face sizes are `AD_FACES` (`shared/src/ads.ts`). `n = (cos heading, sin heading)` is the face normal, `u` along the face.

OSM first:

- A **separate** Overpass query `[out:json][timeout:180];(node["advertising"](bbox););out body;` fetched through `fetchOverpass` (own cache key). Do NOT add to `SELECTORS`: changing the main query busts its cache and refetches all geometry.
- `advertising=billboard` → billboard; `column` or `poster_box` → post; other values ignored.
- Heading: face towards the nearest point on the nearest road (any kind). Billboard position is moved so the face sits `road.width/2 + 4` m from that road's centreline along the same normal; post position kept. Drop the node if it fails the checks below.

Procedural:

- Billboards: `major` non-bridge roads. Candidates every 120 m of road length from 60 m, skipping anything within `JUNCTION_CLEARANCE` of a road end. Side from `hashUnit`. Face parallel to the road, looking at it, centre `road.width/2 + 4` m from the centreline.
- Posts: at junctions of ≥3 road ends among `major`/`minor` roads; one candidate per arm, 12 m along the arm from the junction, `width/2 + 2` m to the side chosen by `hashUnit`; heading = the arm's direction (double-sided, read by traffic both ways).
- Walls: building edges not shared with a neighbour (`party`), length ≥ 8 m, building `height ≥ AD_FACES.wall.elevation + AD_FACES.wall.height + 2`. Outward normal (use footprint winding). A `major`/`minor` road point within 25 m in front (`dot(p - mid, n) > 5`). Position = edge midpoint, heading = normal. At most one per building, longest qualifying edge.

Checks for every billboard/post (export one function, reused by validate):

- face samples (billboard: 5 points along `u` across the width at depth 0 and -1 m; post: the position) are `isClear(p, 1.0)` and off every road: distance to each road polyline > `road.width/2 + 1.5`.
- ≥ `LANDMARK_PROP_DISTANCE + 6` from landmarks, ≥ `CLEARANCE + 6` from spawn points, ≥ `propReach(prop) + 3` from props.
- Wall: the point `mid + n*2` is `isClear(p, 0.5)`.
  Spacing (OSM placed first, then procedural in deterministic order): billboard–billboard ≥ 80 m, post–post ≥ 60 m, wall–wall ≥ 50 m. Caps per city: 80 billboards, 120 posts, 150 walls (tune after you see counts).

Ids: sort kinds billboard, post, wall; within kind by position (`byPosition` style); id = index in the final array. Round positions like props do (`round1`), headings to 3 decimals.

## Validation (`validate.ts`)

- ids are exactly 0..n-1 unique;
- billboard/post pass the exported check;
- wall slots lie within 0.5 m of some building edge.
  Tests in `tools/mapgen/adSlots.test.ts` (new) and `validate.test.ts`: billboard placed beside a major road and off it; none on minor roads; post at a 3-way junction; no wall on a party edge or a short/low building; spacing; determinism (same input → same output); validate errors for a slot on a road and duplicate ids. Synthetic cities only, like `props.test.ts`.

## Regenerate

`npm run mapgen -- <id>` for all four (needs network to overpass-api.de for the new small query; if denied, stop and report). The main geometry must be byte-identical apart from `adSlots`: prove it with a node script comparing the old JSON (git HEAD) and new JSON with `adSlots` deleted from both. Report slot counts per kind per city.

## Fence

`tools/mapgen/**` (new `adSlots.ts`, `adSlots.test.ts`, edits to `overpass.ts`, `convert.ts`, `index.ts`, `validate.ts`, `validate.test.ts`), `shared/data/*.json`.

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-m
timeout 600 ./node_modules/.bin/vitest run --project tools
timeout 600 ./node_modules/.bin/tsc -p tools --noEmit
./node_modules/.bin/eslint tools/mapgen
./node_modules/.bin/prettier --check tools/mapgen
```

Plus the byte-identical proof and counts. Fix until it passes, at most 3 attempts.
