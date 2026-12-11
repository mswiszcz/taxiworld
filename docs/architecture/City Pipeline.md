---
tags:
  - architecture
  - mapgen
  - openstreetmap
  - terrain
aliases:
  - mapgen
  - City generator
---

# City Pipeline

Cities are data, never hardcoded geometry. `tools/mapgen` turns an OpenStreetMap bounding box into `shared/data/<city>.json`, a `CityData` document (see `shared/src/city.ts`) that both the server ([[Terrain and Physics]] via `CollisionWorld`) and the client renderer load.

```bash
npm run mapgen -- london
```

> [!warning] Attribution is a licence requirement
> OpenStreetMap data is licensed under the ODbL; the elevation sources require credit too. Every generated file carries `attribution` = `"© OpenStreetMap contributors, ODbL; "` + `ELEVATION_ATTRIBUTION` (see [[#Elevation]]), and the client must show it on screen wherever the map is visible. Do not remove or shorten it.

## Stages

```mermaid
flowchart LR
  A[cities.ts bbox] --> B[Overpass query]
  A --> T[Terrarium z15 tiles]
  B -->|cached| C[OSM elements]
  T -->|cached| S[elevation source]
  C --> D[convertCity]
  S --> D
  D --> E[validateCity]
  E -->|pass| F[shared/data/city.json]
  E -->|fail| G[exit 1, nothing written]
```

| Module          | Role                                                                                                         |
| --------------- | ------------------------------------------------------------------------------------------------------------ |
| `cities.ts`     | City configs: id, name, bbox, `expectWater`, `verticalScale`, featured landmark names                        |
| `overpass.ts`   | Builds the Overpass QL query, POSTs it, caches the raw response                                              |
| `elevation.ts`  | Terrarium tile fetch/cache/decode, bilinear elevation source, attribution text                               |
| `terrain.ts`    | Height grid sampling, water-masked blur, exaggeration, water flattening, slope limit, building sites, `base` |
| `geometry.ts`   | Projection (and inverse), clipping, ring assembly, simplification, sampling                                  |
| `convert.ts`    | OSM tags → roads, buildings, areas, landmarks, spawn points; wires terrain and props                         |
| `footprints.ts` | Overlap resolution, party-wall inset, party-wall flags (uses `polygon-clipping`)                             |
| `perimeter.ts`  | Boundary crossings, blockades, road stops, hoarding lines, coverage check                                    |
| `props.ts`      | Ramps and smashable street furniture                                                                         |
| `hash.ts`       | `hashUnit(id, salt)` — deterministic 0–1 value per OSM id                                                    |
| `validate.ts`   | Free-spot and clearance checks, post-generation assertions                                                   |
| `index.ts`      | CLI wiring, stats output, file write                                                                         |

### Fetch

- Endpoint `https://overpass-api.de/api/interpreter`, form field `data`, headers `User-Agent: taxiworld-mapgen/0.1` and `Accept: application/json` (without them Overpass answers 406).
- One query fetches highways, buildings, parks, squares, water and landmark-tagged features with `out body geom`, so ways and relation members arrive with coordinates.
- HTTP 429/502/503/504 are retried up to four attempts with growing waits; other failures and Overpass `remark` errors abort.
- Responses are cached by query hash in `tools/mapgen/.cache/` (gitignored) or `$MAPGEN_CACHE_DIR`. Delete the cache file to refetch fresh data.

> [!tip] Running inside the Claude Code sandbox
> The `tsx` CLI opens an IPC socket the sandbox forbids. Use `NODE_USE_ENV_PROXY=1 node --import tsx tools/mapgen/index.ts london` instead; the env var makes Node's `fetch` use the sandbox proxy. The run needs `overpass-api.de` and `s3.amazonaws.com` (allow them for the command).

### Elevation

- Source: [AWS Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) (Mapzen/Tilezen "joerd"), Terrarium PNG encoding, public, no key: `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png`.
- Decoding: `metres = R × 256 + G + B / 256 − 32768` (`decodeTerrarium`), PNGs decoded with `pngjs` (dev dependency, tools only).
- Zoom 15 (≈ 3 m/px at London). Every tile touching the bbox is fetched once (9 for London) and cached as `terrarium-<z>-<x>-<y>.png` next to the Overpass cache.
- `createElevationSource` samples the tiles bilinearly between pixel centres, across tile seams. A point outside the loaded tiles throws.

> [!warning] Elevation attribution
> The terrain tiles bundle several datasets, each with its own credit line ([tilezen/joerd attribution](https://github.com/tilezen/joerd/blob/master/docs/attribution.md)). `ELEVATION_ATTRIBUTION` in `elevation.ts` carries the lines that apply to London: Mapzen Terrain Tiles on AWS; "United Kingdom terrain data © Environment Agency copyright and/or database right 2015. All rights reserved"; Copernicus EU-DEM; USGS SRTM/GMTED2010; NOAA ETOPO1. A city outside the UK/Europe must add its regional source line from that page (e.g. "United States 3DEP … courtesy of the U.S. Geological Survey").

### Terrain grid

1. Grid nodes every **8 m** (`CELL_SIZE`) from `(bounds.minX, bounds.minY)`, `cols × rows` = `ceil(extent / 8) + 1` each way. Each node is unprojected to lat/lon and sampled.
2. Nodes inside a water polygon get that body's class; all others are land. Water polygons are clipped to `bounds`, so a node is tested at its position clamped to 5 cm inside `bounds` (`EDGE_INSET`): the last column and row, which lie up to one cell past the bounds edge, take the class of the water they continue instead of becoming a strip of "land" at river-bed height.
3. Gaussian blur, σ = 4 cells (32 m, `BLUR_SIGMA_CELLS`), **masked by class**: land averages only land, each water body only itself. This removes LiDAR-scale bumps (single structures, kerbs, source noise) so that only broad hills are left, without dragging river banks down.
4. Exaggeration: `h' = (h − rawMin) × verticalScale`, where `rawMin` is the lowest blurred sample (London: `verticalScale = 3`).
5. Each water body is flattened (`flattenWater`). Bodies are split by polygon area with the same rule as the physics (`DEEP_WATER_M2`, 2000 m², see [[Terrain and Physics#Ground]]):
   - **Deep water** (river, lakes) goes `RIVER_DROP` (**4.5 m**, `tools/mapgen/terrain.ts`) below the **median** of the land nodes next to it (its bank, 4-neighbours). The drop is real metres and is not multiplied by `verticalScale`: the exaggeration is for hills, not for the river wall. The median ignores a few low bank nodes (a dip where the elevation tiles mix river pixels into the bank), which would otherwise pull the whole river down. A body with no land next to it keeps its lowest node. `terrain.waterLevel` is the level of the largest body (the river). See [[#Why the river sits 4.5 m below its bank]].
   - **Bank lift** (`raiseBanks`): every land node next to deep water is raised to at least the level plus `BANK_FREEBOARD` (**1.5 m**), and the land behind a raised node is raised to meet it at the slope limit (`MAX_SLOPE`, step 6), so the slope limit never cuts it back. Nothing is lowered. This is what keeps a low bank node above the water once the median sets the level.
   - **Small water** (fountains, ornamental pools, which cabs wade through) goes to the lowest land node around it (its **rim**, 8-neighbours), so it sits level with the square around it: a shallow pool, not a pit.
6. **Slope limit** (`limitSlope`): no two land nodes in an 8-neighbourhood differ by more than `MAX_SLOPE` (0.11) × their distance (8 m, or 8√2 m diagonally). The result is the highest surface at or below the data that meets the limit: forward and backward raster sweeps apply `h = min(h, h_neighbour + MAX_SLOPE × d)` until nothing changes (at most `cols + rows` sweep pairs). A hill steeper than the limit becomes one even climb at the limit from its foot; nothing is raised. Pairs with a deep water node are skipped, so the river and the river wall stay as they are. Small water nodes are fixed anchors: they are never moved, but land next to them is graded down to them.
7. **Second blur**, the same masked σ = 4 cells. The slope limit leaves a kink where a cut hill meets the ground it was not allowed to touch (the foot and the top of the climb); the blur rounds it into a gradual change of grade. A weighted average of land nodes that meet the limit meets it too, except next to the masked water, where the kernel is one-sided.
8. **Settle water**: flatten every body again and lift its banks (step 5), then run the slope limit (step 6); repeat while the limit still lowers something (at most `SETTLE_ROUNDS`, 8). This levels every pool with its rim after the blur and cuts the few node pairs next to water that the one-sided blur left above the limit.
9. Encoded as `heights` = base64 of little-endian Int16 **decimetres**, row-major from `(minX, minY)` (`encodeHeights` / `decodeHeights` in `shared/src/terrain.ts`).

Buildings do not change the terrain. Each one sits at `base`, the lowest ground under its footprint (see [[#Buildings]]), and its walls reach down to it.

> [!note] Why smooth first and limit second
> The previous pipeline blurred at σ = 1 cell, limited slopes to 0.2 by min-clamping only, and lowered the ground within 8 m of every footprint by up to 4 m. Exaggerated ×3, the 8 m LiDAR texture read as hills on hills, the min-clamping turned slopes into flats and ramps, and the site lowering dipped every street lined with buildings. Road curvature in London (|second difference| / 16 of heights sampled every 4 m along each road centreline, bridges excluded) had a 95th percentile of 0.027 and a 99th of 0.042. With the wide blur, the lower limit and the second blur it is 0.003 and 0.007.

> [!note] Why 0.11
> With the wide blur and a limit of 0.2, the 95th percentile of road grade in the Covent Garden district was 15 %. 0.11 keeps the 95th percentile of road grade at about 10–11 % in all four cities, so each district still has a clear hill up from the river, but the cab never meets a wall. The limit only lowers hilltops: London still rises from the Thames (16.7 m) to ~85 m.

> [!note] Why small water levels to its rim
> Flattened like deep water and left out of the slope limit, fountain basins on a slope became pits: steps of up to 5.5 m per 8 m cell from the square into the water, so a wading cab dropped into a hole. Levelled to the rim, with the land graded down to it by the slope limit and settled again after the second blur (step 8), a pool is entered over ground that meets the limit.

> [!note] Why the river sits 4.5 m below its bank
> Before 2026-12-08 deep water went to the lowest of its own nodes and its bank, and that is the bottom of the ×3 relief: the Thames lay about 21 m below the Victoria Embankment road. The real drop is about 5 m:
>
> - The statutory flood defence level at Westminster is **5.41 m** above Ordnance Datum (Environment Agency, [River Thames level at Westminster](https://check-for-flooding.service.gov.uk/station/7389)).
> - The Thames Tideway drawings for the Victoria Embankment Foreshore give the same defence level as 105.41 m ATD (ATD = AOD + 100 m), mean high water springs **103.9 m ATD (3.9 m AOD)** and mean low water springs **97.5 m ATD (−2.5 m AOD)** ([Tideway application drawings, Victoria Embankment Foreshore](https://infrastructure.planninginspectorate.gov.uk/wp-content/ipc/uploads/projects/WW010001/WW010001-006134-DCO-PP-16X-VCTEF-180047_Rev2_A3.pdf)). Chart datum steps on the Thames are tied to Ordnance Datum Newlyn ([PLA tides definitions](https://server1.pla.co.uk/Safety/Tides-Definitions-and-Notes)).
> - Mean tide is therefore about (3.9 − 2.5) / 2 ≈ **0.7 m AOD**, about 4.7 m below the wall top, and the Embankment road runs just under the wall top.
>
> `RIVER_DROP` is 4.5 m, the bank to mean tide. `BANK_FREEBOARD` is 1.5 m, the wall top above mean high water springs (5.41 − 3.9). Measured on the regenerated maps (bank = land nodes next to the river, 4-neighbours):
>
> | map                    | Thames level before → after | bank min / p10 / median after | St James's Park lake level before → after |
> | ---------------------- | --------------------------- | ----------------------------- | ----------------------------------------- |
> | `london`               | 0 → 16.7 m                  | 18.2 / 18.6 / 21.2 m          | 12.5 → 12.9 m                             |
> | `london-westminster`   | 0 → 16.2 m                  | 17.7 / 17.9 / 20.7 m          | 12.6 → 11.4 m (clipped, 5 989 m²)         |
> | `london-covent-garden` | 0 → 16.1 m                  | 17.6 / 19.7 / 20.6 m          | —                                         |
>
> `london-soho` has no deep water and is unchanged. Small water keeps its rim rule; it never stood below its rim. The bank lift raised 468 land nodes in `london` (up to 3.6 m), 479 in `london-westminster` (up to 3.3 m) and 272 in `london-covent-garden` (up to 4.4 m), all next to the river. Some dry land is still below the Thames level (516 nodes in `london`, down to 15.0 m, around St James's Park lake), but none of it touches the river, and each water surface covers only its own polygon, so it does not flood.

> [!note] No flattened bank margin
> A bank margin flattened to river level would also flatten roads running along the river wall (Victoria Embankment) and the bridge abutments. The masked blur keeps banks sharp instead; The renderer drapes a masonry embankment over the shoreline, from the waterline to the coping and paved path, using the existing road and bridge elevations.

Physics, bridge decks and ramp surfaces built on this grid are described in [[Terrain and Physics]].

### Projection and clipping

- Equirectangular projection around the bbox centre, which becomes `origin`. Metres, `x` = east, `y` = north (see the conventions in `CLAUDE.md`).
- `bounds` is the bbox in metres. Polygons are clipped with Sutherland–Hodgman against that rectangle; polylines are clipped per segment (Liang–Barsky) and split into separate roads where they leave and re-enter.
- All coordinates are rounded to 0.1 m.

### Roads

| `highway`                                                   | kind       | default width |
| ----------------------------------------------------------- | ---------- | ------------- |
| motorway, trunk, primary, secondary, tertiary (and `_link`) | major      | 12 m          |
| residential, unclassified, living_street                    | minor      | 8 m           |
| service                                                     | service    | 5 m           |
| pedestrian                                                  | pedestrian | 6 m           |

- `width` tag wins when it is a plain metre value (`"10"`, `"10 m"`).
- **One-way** (`oneway: true`, omitted on two-way roads): `oneway=yes|1|true|-1`, or, without a `oneway` tag, `junction=roundabout|circular` and `highway=motorway(_link)`. `oneway=no` keeps any road two-way. `oneway=-1` ways are reversed, so `points` always run in the driving direction.
- A one-way road without a `width` tag gets a one-way default: major 7 m, minor 4.5 m, service 3.5 m (pedestrian keeps 6 m). In London most one-way major ways are tagged `lanes=2` (225 of 536; 138 one lane, 50 three), so 2 × 3.5 m; tagged one-way residential widths cluster around 4.5–5 m.
- OSM maps dual carriageways (Whitehall, the Strand, Northumberland Avenue …) as two parallel one-way ways. With the two-way 12 m default each half overlapped its twin and both drew a double yellow line. With one-way widths, London has 61 major segments whose asphalt still overlaps a side-by-side major road (was 284 of 321 side-by-side segments). They are halves meeting at forks and merges or touching without a median; the asphalt is one colour drawn without depth writes and the lane lines stop short of the junction node, so nothing z-fights or doubles.
- Roads stay drivable both ways: the server's traffic and bots ignore `oneway` (traffic cars run both directions on a one-way half).
- `bridge` other than `no` → `bridge: true`; the [[Terrain and Physics#Bridge decks|physics]] turns each crossing into one straight deck between its bank heights with a gentle crest.
- Skipped: footway, path, steps, cycleway and every other highway value; tunnels (they would draw roads through buildings), except street archways ([[#Street archways]]); `area=yes` pedestrian ways (they become plazas).
- Bridge pieces of a road that also has tunnel pieces (same `name`) are dropped: with the tunnel skipped they would float as orphaned decks (e.g. the Strand Underpass).
- Polylines are simplified with Douglas–Peucker at 0.4 m, except at **junction nodes** (a point shared by two or more kept road ways): the line is simplified piece by piece between them, so a side street meeting a straight road keeps its shared node. Before this, 219 London side streets ended on a road that had lost the node, so the client found no junction there and drew centre lines and no crossings through it.
- **Boundary pair stitching & perimeter pull-in** (`stitchBoundaryPairs` & `pullGrazingRoadsInsidePerimeter` in `tools/mapgen/roadSimplify.ts`): before cutting dead-end passages and before building footprints are carved, adjacent or converging degree-1 boundary-clipped dead-end street pairs (8–36 m apart on the same edge, or ≤ 55 m apart when their outward rays intersect within 35 m outside `bounds`, e.g. Dover St ↔ Stafford St) are trimmed back `width/2 + 8 m` inside `bounds` and joined by a two-way `minor` connector across unobstructed ground so they form a clean drivable corner loop instead of twin edge blockades. Any remaining non-exit road vertices curving within `PERIMETER_INSET + width/2 + 2.5 m` of `bounds` are nudged strictly inside `innerRect` (keeping bridge ends and real boundary exits fixed, without crossing water or other roads) so the perimeter tape runs beside curved loop streets rather than slicing across them.
- **Arcade dead-end reconnection** (`bridgeDeadEndCuts` in `tools/mapgen/roadSimplify.ts`): after boundary pair stitching, remaining interior drivable dead-end tips (outside `overlay.protectedDeadEnds`) search up to 105 m through filtered OSM connective ways (`pedestrian`, `footway`, `steps`, `cycleway`, non-tunnel `access=private|no`, `covered=yes`, and dropped `service` links — ignoring parallel sidewalks along existing streets) or up to 48 m across clear building/water-free geometric gaps (including pairing nearby facing dead-ends). Valid links are emitted as 5.5 m `pedestrian` **bollard-guarded cuts**: traffic stays off them, smashable entrance bollards guard their mouths (`props.ts`), and cabs can blast straight through them.
- Road cleanup (`roads.ts`), after clipping, before the perimeter:
  1. **Way splits are merged** (`mergeContinuations`): where exactly two road ends meet and nothing else touches the node, ways with the same kind, width, bridge, one-way flag and name become one polyline (reversed as needed; one-way ways only head to tail). OSM splits a street wherever a tag changes (speed limit, lanes, surface); each split used to stop the markings for ~20 m and leave a notch in the asphalt. London: 1994 → 1342 roads.
  2. **Dangling ends are joined** (`snapDanglingEnds`): a road end that no other road uses and that lies inside another road's asphalt (closer than its half width, same bridge level) moves onto that road's centreline; the nearest vertex is reused when within 0.5 m, otherwise a vertex is inserted. These are OSM ways that stop next to a road without sharing a node (London 33, Westminster 5, Covent Garden 12, Soho 15 after step 1; 0 after).
  3. **Passages are cut at the wall** (`cutAtFootprints`, run on the resolved building footprints): a non-bridge minor or service road whose centreline runs at least `PASSAGE_MIN_RUN` (6 m) inside a footprint is split there, so it ends at the wall instead of vanishing into it. Shorter runs are corner clips and stay. Major roads are never cut, and by now major and minor carriageways are already clear of buildings ([[#Carriageways under buildings]]), so in practice this step cuts service roads. OSM tags these ways `covered=yes`, `access=private|destination`, `service=driveway` or nothing at all, so the rule is geometric, not tag-based (`tunnel=building_passage` is already skipped as a tunnel).
  4. **Cut-off stubs are dropped** (`dropStubs`): drivable roads are grouped by shared vertices; a group that is not the largest, is shorter than `STUB_MAX_LENGTH` (100 m) and holds only non-bridge minor/service roads is removed. These are the courtyards behind archways and the driveways left over from step 3. Groups with a major road or a bridge are mapping gaps, not courts, and stay.

Roads crossing a building footprint for 6 m or more (before steps 3–4 and the carriageway carve → after): London 49 → 1, Westminster 24 → 1, Covent Garden 7 → 0, Soho 2 → 0; each leftover is a service road right at the 6 m threshold. Road count: London 1342 → 1272, Westminster 274 → 248, Covent Garden 345 → 325, Soho 480 → 461.

### Buildings

Before footprint resolution, mapgen subtracts water polygons from building outlines. Buildings entirely in water are dropped. Landward fragments with an effective width of at least 2.2 m continue through overlap and party-wall resolution. The checked-in maps apply water clearance and ad placement to the existing data so roads, spawns and terrain retain their previous geometry.

- `building` ways and multipolygon relations (outer rings only); `building=no` and `building=roof` (canopies cars drive under) are skipped.
- Height: `height` tag → `building:levels` × 3.2 m → deterministic pseudo-random 12–24 m seeded by the OSM id, so regenerating never reshuffles the skyline.
- Rings are clipped, simplified (0.4 m), stripped of the repeated closing point, made counter-clockwise; footprints under 12 m² are dropped.
- `base` (`buildingBase`): the lowest terrain height under the footprint (bilinear height at each vertex plus every grid node inside it), taken from the final terrain (see [[#Terrain grid]]) and from the decimetre-encoded heights, so the renderer can sit the building on the slope. Height is measured from `base`. The renderer does not trust `base` alone: it extends each building down to the lowest drawn ground along its walls, starts the facade at the highest ground along its street-facing walls, snaps the body to whole storeys and steps long terraces down the hill (see [[City and Landmarks#Buildings]]).

#### Carriageways under buildings

OSM draws some streets under buildings (Westminster Bridge Road under the buildings by Waterloo, the Savoy courts, Adelphi Terrace) and many narrow streets narrower than the default road width, so the footprint walls stand in the carriageway and stop the cab. `carveRoads` runs on the raw footprints, before overlap resolution, against the merged and snapped roads:

- The carriageway of every non-bridge major and minor road segment is a rectangle `width/2` either side of the centreline, extended by `width/2` past each end so bends leave no gaps.
- A building is carved when it reaches more than `CARVE_MARGIN` (0.1 m) into the carriageway, i.e. its overlap with the corridor narrowed by 0.1 m per side is over `CARVE_MIN_OVERLAP` (0.1 m², a guard against rounding slivers). Walls standing at the kerb stay as they are. Until 2026-12-01 the margin was 1 m and the minimum overlap 2 m², which left terrace facades up to 1 m inside the road; cabs scraped along them (see [[Terrain and Physics]]).
- A carved building loses the full carriageway (`polygon-clipping` `difference`, holes split as in [[#Overlaps and party walls]] step 3). Each remaining piece goes through the normal ring cleanup and is kept when it is at least 12 m²; a building with no such piece is dropped.
- Bridges never carve (decks pass over buildings). Service roads only carve when subtracting the sidewalk corridor leaves a building intact as one piece (trimming corner grazes while keeping archway buildings whole for `throughBuildings` to cut at the wall), and `finishDeadEnds` pulls interior dead-end tips back 4 m clear of facing walls (marking two-way minor cul-de-sacs `deadEnd` so centre dashes are omitted and bollards guard the forecourt).

Before → after: buildings reaching over 1 m into a major/minor carriageway London 79 → 0, Westminster 7 → 0, Covent Garden 9 → 0, Soho 28 → 0; metres of major-road centreline under a footprint London 96 (Westminster Bridge Road 91, Waterloo Road 5) → 0, other cities 0. Building count London 2942 → 2949, Covent Garden 759 → 761 (carved buildings split in two), Westminster and Soho unchanged.

Tightening the margin to 0.1 m (2026-12-01): walls within 8 m of a major/minor road edge that reach more than 0.1 m into the carriageway London 3.8 % → 0.1 %, Westminster 2.1 % → 0 %, Covent Garden 2.6 % → 0 %, Soho 3.7 % → 0.1 %. Footprint area lost London 1129 m² (0.08 %), Westminster 32 m², Covent Garden 196 m², Soho 485 m²; one 11 m² building dropped in London and in Soho (its piece fell under 12 m²), no other building removed. Road smoothness (`bumps.mjs`) and mapgen warnings unchanged.

#### Street archways

A major or minor road tagged `tunnel=building_passage` is a street under an arch or a bridging wing of a building, not an underpass. `classifyRoad` keeps it as an ordinary road, so it joins the street on both sides and carves its carriageway out of the building above it ([[#Carriageways under buildings]]). The building is left as blocks either side of the carriageway, open to the sky: mapgen has no roofed passages. Every other tunnel value (`yes`, `covered`: the Strand Underpass, Upper Marsh and Carlisle Lane under Waterloo) is still skipped, and so are service and pedestrian building passages, which end at the wall ([[#Roads]] step 3) unless the overlay cuts them ([[#Overlay]]).

London has twelve such ways: The Mall under Admiralty Arch (three carriageways, ways 537932905, 537932911 and 817967121), Air Street under the Regent Street Quadrant (two), Corner House Street, Cockspur Court, King Charles Street, Dean's Yard, Station Approach Road, Crown Office Row and Middle Temple Lane.

Before → after (2026-12-06): street-class building passages left as a gap with a wall across it London 12 → 0, Westminster 5 → 0, Soho 6 → 0, Covent Garden 1 → 0. Road count London 1274 → 1265, Westminster 248 → 243, Soho 461 → 457, Covent Garden 325 → 324 (the pieces either side of each arch merge). Building count London 2933 → 2938, Westminster 227 → 230, Soho 1345 → 1348, Covent Garden 757 (carved buildings split). Spawn points London 1332 → 1362, Westminster 203 → 211, Soho 461 → 471, Covent Garden 282 → 284. Cockspur Court and Crown Office Row are no longer cut-off stubs, so their full length is kept. No centreline sample of an opened road lies inside a footprint or within 1.2 m of a wall. The three district files had not been regenerated since 2026-12-04, so their diff also carries what the generator changed since then: one building in Westminster and re-placed props in all three.

#### Overlaps and party walls

OSM outlines overlap (duplicate outlines, multipolygon outers with buildings mapped inside them, imprecise neighbours) and terraces share walls exactly. Extruded as-is they interpenetrate and z-fight. `resolveFootprints` fixes this in the data, so physics and rendering agree:

1. **Priority**: taller first, then larger area, then lower OSM id. The taller volume is the one you see, so trimming the lower building loses nothing visible.
2. **Subtract** every already placed footprint from the next one (`polygon-clipping` `difference`, a tools-only dev dependency: the sweep-line boolean handles the degenerate, touching and collinear cases hand-written clipping gets wrong).
3. **No holes**: a piece with a hole (a tower inside a lower block) is cut by a vertical line through the hole until no piece has one. The cut x is kept as a **seam**.
4. **Clean**: drop collinear points (0.05 m), round to 0.01 m, repair self-touching rings (Sutherland–Hodgman spikes along the bbox) with a `union`, drop **slivers** (< 4 m² or `2·area/perimeter` < 1 m), make counter-clockwise.
5. **Inset** every wall except seams by 0.1 m (mitred offset; edges that would flip are merged away). Terraced neighbours end up 0.2 m apart, so no two walls are coplanar. Seam walls stay flush: they face each other inside one building and are never seen. A piece whose inset is not a simple ring (a sharp spike) keeps its un-inset footprint and prints a warning (9 in London).
6. **Party walls**: each wall is probed every 0.25 m, 0.3 m outside. Probes inside another footprint are covered; covered or open runs shorter than 1 m are smoothed away. A wall partly covered is split at the run boundaries. `Building.party` lists the indices of covered walls (edge `i` runs from `footprint[i]` to `footprint[i + 1]`); it is omitted when empty. The renderer puts no parapet or awning on them (see [[City and Landmarks#Buildings]]).

London: 276 overlapping pairs (8934 m²) before, none after; 2050 exactly shared edges before; party walls on 2651 of 2942 buildings.

#### Landmark solids

`LANDMARK_SOLIDS` (`shared/src/landmarkSolids.ts`) lists the ground box of each solid landmark model, and of St Martin's nave block, with the model's lat/lon, heading and height. The client places the models from the same entries ([[City and Landmarks#Landmarks]]). Mapgen uses the solids of every featured landmark (`CityConfig.featuredLandmarks`, slugified) before resolving overlaps:

1. `solidFootprint` turns each box to the heading and projects it; it is clipped to the bounds like any footprint.
2. `clearSolids` cuts the solids out of every OSM footprint (`polygon-clipping` `difference`, holes split as in step 3 above). A footprint that loses more than half its area is the landmark's own outline and is dropped; one that loses 0.5 m² or less stays as it is.
3. The solids join the footprints as buildings of the model's height, so physics walls cover the model. `clearSolids` has already cut every generated footprint back to the solid, so `resolveFootprints` only trims the slivers of 0.5 m² or less that it left.
4. Wall ad slots skip buildings whose vertex-average centre lies in a solid, so no poster hangs on a model.

`landmarkSolids.test.ts` in the client checks each solid that names a model against that `.glb`'s bounds, so a re-exported model that changes size fails the tests until the table follows. The St Martin's nave solid has no model and is not checked.

Before → after (2026-12-03): London landmark models overlapping a generated building 3 → 0 (St Martin's model inside its body block, 552 m²; the Abbey west front 4 m into College Hall, way 364238694, and 1.5 m into way 1182370162). St Martin's outline (way 30734422) is dropped in London, Covent Garden and Soho; College Hall loses its strip in front of the south tower in London and Westminster.

> [!note] Landmarks still find their buildings
> Landmark specs hide and restyle the footprints containing their anchor point. After resolution a point lies in exactly one footprint, the tallest one there, so Big Ben's tower, the Eye slab and the Palace restyle resolve to the same buildings as before.

### Areas

| kind  | OSM tags                                                                |
| ----- | ----------------------------------------------------------------------- |
| water | `natural=water`, `waterway=riverbank`                                   |
| park  | `leisure=park`, `leisure=garden`, `landuse=grass`                       |
| plaza | `place=square`, `highway=pedestrian` areas (`area=yes` or multipolygon) |

> [!note] Rivers are multipolygon relations
> The Thames is relation `natural=water` + `water=river` whose outline is split across dozens of member ways spanning far beyond the bbox. `assembleRings` joins outer members end-to-end (reversing ways as needed) into closed rings, then the ring is clipped to the bbox. Chains that fail to close are reported as warnings.

### Landmarks

1. Candidates: named features with `tourism=attraction|museum|gallery` or `place=square` (rank 0), `railway=station` (1), `amenity=theatre|cinema` (2), `historic=*` (3). Ways/relations beat nodes within a rank. Centres outside the bbox are ignored.
2. Duplicates by name (case-insensitive) keep the best-ranked one.
3. The city's `featuredLandmarks` go first, in order. A featured name with no tagged feature falls back to the centre of roads carrying that name (e.g. Downing Street). Missing names produce a warning.
4. The rest fill up to 50 landmarks by rank, skipping anything within 70 m of an already chosen landmark.
5. Each position is snapped to the nearest point on a drivable road (non-pedestrian, non-bridge preferred) that passes the free-spot check, so a taxi can stop there. `id` is the ASCII slug of the name.

### Spawn points

Sampled every 35 m along major and minor roads (first sample at 17.5 m), keeping only **spawn sites** (`isSpawnSite`): a free spot (below) that

- is not inside a plaza area (a road drawn through a square is paved over),
- lies within 1 m of the main road network: the largest connected part of the `RoadGraph` built with the server's blocked test (walls and water), so a court behind a wall or archway never counts,
- has an open run (`createRunCheck`) of at least `SPAWN_RUN` (40 m) of clear drivable road in **both** directions along the road network (a run may turn at junctions). Dead-end courts and stubs that end at a wall fail.

Before → after (spawn points; off the main network / under 40 m open run / on a road crossing a footprint / in water, plaza or building): London 1434 (73 / 132 / 23 / 1) → 1329 (0 / 0 / 0 / 0); Westminster 234 (22 / 25 / 3 / 1) → 203 (0 / 0 / 0 / 0); Covent Garden 322 (20 / 42 / 9 / 1) → 283 (0 / 0 / 0 / 0); Soho 509 (36 / 59 / 6 / 0) → 461 (0 / 0 / 0 / 0).

A spot is free when it lies inside the perimeter (2.5 m margin), is at least `BLOCKADE_KEEPOUT` (15 m) from every blockade, `CollisionWorld.isBlocked(x, y, 2.5)` is false, `isInWater` is false, the point is not inside any building footprint (wall checks alone miss the interior of large buildings that a road passes under), and no bridge deck rises more than `DECK_STEP` (1 m) above the terrain there. The last rule drops spots under a viaduct (Victoria Embankment under Waterloo Bridge) and on decks high over the river, so `createCarState(position, heading, world)` — which puts the car on the highest surface — is never ambiguous.

### Perimeter & Dead-End Closures

The playable city ends at a closed perimeter `PERIMETER_INSET` (5 m) inside `bounds` (`shared/src/perimeter.ts`, `tools/mapgen/perimeter.ts`), combined with 2-core pullback (`buildSmartClosures`) used by both mapgen and runtime districts (`shared/src/districts.ts`):

- **2-core pullback**: `buildSmartClosures` builds the player-drivable connectivity graph (`major`, `minor`, `service`, and bridged `pedestrian` cuts), protects `protectedDeadEnds`, cantilever jump bridges, active shortcuts, and district hotspots, and iteratively peels degree-1 dead-end trees.
  - **Boundary dead-end branches** longer than the junction setback + 10 m are pulled back to their root junction on the 2-core (the last cross-street) rather than letting players drive 60–140 m into a map-edge wall; the road and buildings behind the strip remain visible as city backdrop while traffic, bots, spawns, and landmarks stay on the open side.
  - **Interior dead-ends** stay open by default (`closeInteriorDeadEnds = false` in `buildSmartClosures` and mapgen) with no closure strip; connectable ones are bridged into bollard-guarded cuts by `bridgeDeadEndCuts`. When explicitly enabled (`closeInteriorDeadEnds: true`), unconnectable interior dead-end trees receive an `interior: true` `BlockadeProp` at their junction mouth.
- **Smart flank anchoring & open-flank ribbons**: Each pulled-back closure casts laterally left and right; when a building wall or water bank lies within `CLOSURE_MAX_STRIP_STRETCH` (5.5 m), the strip stretches flush into the wall. On wider open flanks (wide sidewalks, parks, plazas, riverfront), `findAngledRibbonTarget` prefers lateral or tight adjacent wall-pinch anchors (`-30° / -45°` within `CLOSURE_BACKWARD_WALL_REACH = 12 m`) over forward-angled rays across open plazas, adding a sealing polyline to `CityData.closureRibbons` out to the nearest wall, water edge, or perimeter line without crossing open 2-core roads. If either flank of a boundary candidate cannot reach a valid anchor, pullback is skipped so the road falls back cleanly to an outer blockade on `innerRect`.
- **Crossings & outer blockades**: boundary road crossings not already sealed upstream by a pulled-back closure receive a `BlockadeProp` on the perimeter line (`(width/2 + 1.5 m pavement) / sin(angle)`, merged within 1 m). Permanent blockades emit no warning cones (`derivedProps.ts`); only dynamic city-event shut stretches keep cones alongside physical barriers.
- **Road stops & perimeter**: road stops are inserted 6 m before/after outer crossings; `CityData.perimeter` holds the boundary polylines minus outer blockade spans, water (± 8 m bank margin), and building footprints.
- Blockades, `closureRibbons`, and perimeter lines are solid walls ([[Terrain and Physics#Ground|physics]]); `clampToBounds` stays as the last safety net.

London: 60 boundary blockades (0 interior strips), 29 closure ribbons, 136 perimeter lines (3799 m).

### Props

`generateProps` (`props.ts`) adds `CityData.props`, deterministic per OSM id (`hashUnit(osmId, salt)`), independent of element order, sorted ramps first, then smashables, each by position, then the blockades (indices are stable across runs and are what the server and client exchange for smashed props).

**Ramps** — `{ kind: "ramp", style?, position, heading, length, width, height }`, `position` = footprint centre, `heading` = uphill direction (or road axis for symmetric street bumps). Rather than random or fixed-distance placement, `generateProps` scores candidates by gameplay purpose (`byScore`, deterministic ties broken by position and heading) and verifies each candidate across multiple speeds with a calibrated ballistic flight check (`AIR_GRAVITY = 32 m/s²`, `TICK_DT`, air clearance via `isAirClear`, dry landing with lateral water-bank margin, post-landing rollout clearance, `±5°` landing fan on park/plaza jumps, and corridor deconfliction across generated and authored `existingRamps`):

| Type       | Purpose & where                                                                                                                                                                                                                                                        | Size                                                                                    | Cap |
| ---------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | --- |
| Park/Plaza | 1) Launching over fountains/pools (`15–1999 m²`, cleared at `36 m/s` onto dry bank); 2) jumping across cross-streets; 3) aligned park/plaza-to-road launches & road-to-road shortcuts; 4) downhill flights (`≥ 0.8 m` drop over 35 m) — all verified at `29–46 m/s`    | `style: "park" \| "plaza"`, length 8.5–11.5 m, width 6.5–6.8 m, height 2.1–2.8 m        | 40  |
| Speed bump | On non-bridge `major`/`minor` segments ≥ 24 m with width ≥ 5.5 m (clear of `drivableJunctionKeepouts`, road ends, and ≥ 32 m from dead ends): 1) steep downhill runs (`≥ 1.0 m` drop over 40 m, favouring the upper hill); 2) beside crossings; 3) major straightaways | `style: "bump"`, length 8 m, width `clamp(road.width - 1, 4.5, 11)`, height 1.25–1.35 m | 36  |

Park and plaza ramps sit wholly inside their area polygon and off carriageways with ≥ 30–32 m dry approach, clear flight at `29–46 m/s` (`36–46 m/s` over fountains), and ≥ 28–30 m dry rollout past landing (plus sightline bonus up to 90 m). Street speed bumps pass the same ballistic + rollout verification in **both** directions at `29 m/s` (≥ 26 m rollout) and `43 m/s` (≥ 28 m rollout) on a `28 m` approach, keep ≥ 35 m and corridor-clear from area ramps, and stay ≥ 85 m from other speed bumps.

**Smashables** — `{ kind: "stall" | "bin" | "bollard", position, heading }`:

- Stalls: on a 9 m grid along the axis of plazas ≥ 600 m², ~35 % of grid points, ≤ 12 per plaza.
- Bins: alternating sides every 20 m along pedestrian streets; every 80 m on the left edge of major/minor roads.
- Bollards: a row of three (1.6 m apart) across each end of every pedestrian street.
- At most 400, chosen by hash rank; ≥ 1.2 m apart, ≥ 2 m clear of ramps, clear of walls/water/decks.

Ramps and smashables must be inside the perimeter (`isClear` checks it with the prop's radius). All props keep `10 m + reach` from landmarks and `2.5 m + reach` from spawn points (reach = smashable radius, or half the ramp diagonal).

### Advertising slots

Ad slots are the `adSlots` list in `CityData`: `billboard`, `post` and `wall` (`AdSlot` in `shared/src/city.ts`). They are not props, but billboards and posts break like one and restore after `PROP_RESPAWN_SECONDS`; walls never break (see [[Advertising#Breaking]]). `tools/mapgen/adSlots.ts` generates them after props, from a second Overpass request.

The advertising query (`buildAdvertisingQuery` in `tools/mapgen/overpass.ts`) asks only for `node["advertising"]` in the bounding box. It is cached like the main query. OSM nodes tagged `billboard` become billboard candidates, `column` and `poster_box` become post candidates, and other values are ignored. OSM candidates are tried first, so they win over procedural ones when they fit.

Candidates are then placed in this order, and each one is kept only when it passes the checks below:

| Kind      | Where                                                                                                                                              | Max | Min gap to same kind |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------- | --- | -------------------- |
| billboard | Every 40 m along non-bridge major roads and minor roads at least 10 m wide, 4 m beyond the carriageway edge and away from chain ends.              | 120 | 80 m                 |
| post      | 12 m along each arm of a junction with at least 3 major or minor arms, 2 m beyond the carriageway edge on a hash-chosen side.                      | 200 | 34 m                 |
| wall      | One per building at least 14 m tall: its longest edge that is at least 8 m long, is not a party wall, and faces a major or minor road within 25 m. | 240 | 62 m                 |

- Billboards first try a 35° turn toward oncoming traffic and up to 4 m of additional setback. If that cannot fit, they try the opposite turn and then face straight across the road. Previously published billboards and posts are kept where they still pass placement checks.
- Billboards and posts must stay at least 10 m from a slot of the other kind.
- Ranking uses `hashUnit`, so the same map always gets the same slots.
- Ids are kept across regenerations: `assignSlotIds` gives each new slot the id of an old slot of the same kind within 2 m, retires the unmatched old ids and takes fresh ids from `nextAdSlotId` (see [[Advertising#Slot ids]]). Ids are unique within a file but not dense.

The shared checks come from `createAdSlotCheck` in `tools/mapgen/validate.ts`:

- A billboard or post face must not stand on a road (1.5 m road margin), must be clear of buildings, water and props within 1 m of each face sample, must not be in a ramp run-up, and must keep 16 m from landmarks, 8.5 m from spawn points and `prop reach + 3 m` from props.
- A wall slot's point 2 m in front of its face must be clear (0.5 m radius), and the slot must sit within 0.5 m of a building edge that is at least 6 m long (the face width) and not a party wall, on a building at least 14 m tall. Generation is stricter (8 m edges), so validation only catches slots no generator should produce.

### Overlay

`tools/mapgen/overlay.ts` defines what a city's hand-authored overlay may declare. London's overlay is `tools/mapgen/overlays/london.ts`. `index.ts` picks an overlay by city id (`OVERLAYS`). A city without an entry, such as a district, gets `NO_OVERLAY`, so it has no bridges, passages, authored props or shortcuts.

An overlay declares six lists:

- **`bridges`**: an OSM way (`osmWay`, optional `trim` in metres) or a synthetic polyline (`line`, optional `name`) admitted as an open `pedestrian` bridge deck (`bridge: true`, `parapets: false`, optional `cantilever: "start" | "end"`, optional `cantileverHeight` in metres). A cantilevered half-bridge anchors only its non-cantilever bank, rises to `cantileverHeight` (or `anchored + min(2, length × 0.04)`) at the open launch tip, and omits the far abutment ([[Terrain and Physics#Bridge decks]]). London admits OSM way 23713786 (Blue Bridge, 3 m wide) and five synthetic cantilevered half-bridges: the opposing pairs `Jubilee Leap South` / `Jubilee Leap North` (both `cantileverHeight: 25`), `Temple Leap North` / `Temple Leap South` (both `cantileverHeight: 24`), and `Duck Island Pier` (each 5 m wide, `cantilever: "end"`).
- **`roads`**: optional synthetic ground-level approach roads (`line`, `kind`, `width`, optional `name`). London adds four 8 m `pedestrian` approaches linking `Jubilee Leap` and `Temple Leap` to Belvedere Road, Victoria Embankment, and Upper Ground.
- **`passages`**: an OSM way, or an explicit `line`, and a `width`. The corridor is cut out of the building footprints. London cuts four 6 m passages (ways 195406730, 372845797, 372846668 and 652441797).
- **`props`**: hand-placed ramps and smashable props. Generated props are filtered for no-smash clearance, but authored props are not. An authored prop that sits too close to a landmark or spawn point is dropped with a warning. Authored props are added after the generated ones, so they sit outside the 400 generated-smashable cap (`MAX_SMASHABLES`). London has seven authored ramps (the Embankment Steps kicker, the four Thames split-bridge launch ramps, Mall Leap, and Duck Island Leap) and twelve barriers in four triples at Chinatown Gate.
- **`excludeRamps`**: optional `{ position, radius }` circles used to drop unwanted procedurally generated ramps after `generateProps` finishes (without allowing `areaRamps` to backfill replacements). London excludes the two procedural park ramps along The Mall north of St James's Park Lake.
- **`shortcuts`**: `id`, `name`, `path`, `gateWidth`, `checkpoints`, optional `noSmash`, optional `oneWay`, and optional `jump`. `buildShortcut` (`tools/mapgen/overlay.ts`) makes:
  - one gate across the first and last path points, `gateWidth` wide and square to the path;
  - one gate across each checkpoint point, square to the line between its two neighbours. A checkpoint must be a whole index strictly between the ends, or the build throws;
  - `maxSeconds` = the path length divided by 10 m/s, rounded up;
  - `noSmash: true`, `oneWay: true`, and `jump: true` only when the overlay sets them.

  Gate ends are rounded to 0.1 m.

`convertCity` (`tools/mapgen/convert.ts`) merges the overlay in this order:

1. Bridge ways and synthetic bridges are emitted as open decks (`parapets: false`).
2. Passage corridors are cut from the building footprints, together with the water, before overlap resolution.
3. Generated ramps matching `excludeRamps` are dropped; other generated props within 10 m of a `noSmash` path are dropped. Authored props are appended.
4. Shortcuts are built from the overlay. The `shortcuts` key is written only when the list is not empty.

The shortcut checks in [[#Validation]] run on the result.

Cache: `MAPGEN_CACHE_DIR` sets the directory for Overpass responses and elevation tiles. It defaults to `tools/mapgen/.cache` (gitignored). A cached file is read before any request is made (`fetchOverpass`, `fetchTile`), so a city regenerates offline once its files are cached. Delete a cached file to fetch it again. Regenerate London with `npm run mapgen -- london`.

London after the overlay: 975 roads (including Blue Bridge, 5 cantilevered half-bridges/piers, and 4 connecting approaches), 2888 buildings, 81 ramps, 12 authored barriers, and 10 shortcuts. See [[#Current cities]].

### Validation

The CLI fails loudly and writes nothing when:

- any landmark is not a free spot;
- fewer than 95% of spawn points are spawn sites (free, off plazas, on the main network, 40 m open both ways);
- `expectWater` is set and no water area is at least 1 ha (fountains do not count);
- the terrain grid does not cover the bounds;
- a ramp footprint overlaps a building or water (unless every ramp sample sits cleanly on an unblocked bridge deck inside the perimeter);
- a land node next to a water body (4-neighbours) is lower than the body's level, plus `BANK_FREEBOARD` (1.5 m) for deep water; the error names the body's lowest bank node;
- a bridge deck station over water is less than `BRIDGE.clearance` (3.5 m) above the level of the water body under it (London's lowest stations: Blue Bridge 4.6 m over the lake, Westminster Bridge 5.9 m, Waterloo Bridge 11.0 m);
- a bridge road belongs to no span from `bridgeSpans` (its crossing has no outer end or bend joint on one side of its middle, e.g. a stub hanging back off the deck), so physics would give it no deck; the error names the road's index and name;
- a straight bridge piece strays from its span's axis by more than its road width (the spread of its points' offsets across the axis), because the span would become one slab skewed across the roads; with bends already split ([[Terrain and Physics#Bridge decks]]) this catches carriageways splayed apart within one crossing;
- a bridge rail crosses the centreline of a non-pedestrian road whose surface there (the deck for a bridge road, the terrain for a street) is within the band the rail blocks (1 m below to 2.5 m above the rail), so the rail would wall off a drivable carriageway; streets passing under a deck are lower than that and pass;
- a span mixes open decks (`parapets: false`) with railed roads;
- a shortcut's id repeats, it has fewer than two gates, its `maxSeconds` is not positive, a gate midpoint is more than 2 m off its path, the gates are not in path order, a gate end lies outside the perimeter, any gate centre is blocked or submerged, or a path point (every 1 m, both ends included) is blocked (or submerged when neither `jump` nor `oneWay` is set);
- a prop is within 10 m (+ reach) of a landmark or sits on a spawn point;
- an ad slot fails the checks above, ad slot ids repeat or fall outside `0..nextAdSlotId - 1`, or a wall slot is not on a building edge;
- two building footprints overlap by more than 0.5 m²;
- a road crosses the perimeter without a blockade spanning it;
- the minified JSON exceeds 5 MB.

It always prints counts of roads, buildings, areas, landmarks, spawn points, the raw and exaggerated elevation range, the overlaps it resolved, buildings with party walls, hoarding length, prop counts by kind (blockades included) and the file size.

## Adding a city

1. Add an entry to `CITIES` in `tools/mapgen/cities.ts`: `id` (file name), `name`, a bbox of roughly 2 × 1.7 km (`south`, `west`, `north`, `east` in degrees), `expectWater` if a river or lake must be present, `verticalScale` (relief exaggeration; 3 for a gently sloping centre, lower for a hilly city), and `featuredLandmarks` — names exactly as tagged in OSM. A district is not a `CITIES` entry: it is a runtime-derived playable zone over its parent city, listed in `PARTY_MAPS` (`shared/src/party.ts`) with its parent city (see [[#Districts]]).
2. Check that `ELEVATION_ATTRIBUTION` covers the city's region (see [[#Elevation]]).
3. Run `npm run mapgen -- <id>` and read the warnings: missing featured names usually mean a different OSM spelling.
4. Check the counts, relief and size, then commit `shared/data/<id>.json`.

## Manual city edits

Manual layout overrides authored in the [[Client#Dev city editor]] live in `shared/data/<id>.edits.json` (`CityEdits`, validated by `cityEditsSchema` in `shared/src/cityEdits.ts`). Saving in the editor writes `<id>.edits.json` and runs `applyCityEdits` idempotently into `shared/data/<id>.json`; `npm run mapgen -- <id>` validates the generated base city first and then re-applies `<id>.edits.json` so manual placements survive OSM regeneration.

Supported overrides:

- **Props (`addProps`, `excludeProps`)**: add, move, rotate, resize, or suppress ramps, speed bumps (`style: "bump"`), smashable props, and blockades. Editor-owned entries carry `editorId`.
- **Street props (`streetProps`)**: add decorative `SCATTER_KINDS` items or define `PropExclusionZone` circles cleared by `placeStreetLife` (`client/src/render/streetPlacement.ts`) in both live rendering and `citybake`.
- **Additional bridges (`addBridges`, `excludeBridges`)**: add polyline bridges (tagged `editorId`, preserved by `demoteFlatBridges` in `shared/src/bridges.ts`) or suppress generated bridges.
- **End-game stage (`podium`)**: override the podium anchor position, heading/sightline, and keepout discs consumed by `resolvePodiumAnchor` and `podiumKeepouts` (`client/src/game/podiumLayout.ts`).
- **Spawn overrides**: `orbSpawns` (`shared/src/chaosOrb.ts`), `coinSpawns` (`shared/src/coins.ts`), `parcelSpawns` (`resolveParcelSpots` used by `server/src/game/simulation.ts` and `client/src/game/soloSession.ts`), and `eventSpawns` (`shared/src/cityEvents.ts`). Coins, gifts, and events each support `"merge"` (manual + auto minus exclusions) or `"manual"` (manual-only) modes. `applyDistrict` and `districtVisualCity` (`shared/src/districts.ts`) clip all override coordinates to district bounds.

## Daily events

The day's city is the base city plus that day's events. Both sides derive it in memory at load; the JSON on disk and `GET /api/cities/:id` stay the base city. Rules and player view: [[Game Design Document#Daily city events]].

- `pickCityEvents(city, day)` (`shared/src/cityEvents.ts`) seeds `mulberry32` from a hash of `${city.id}:${day}`. Target count: `clamp(round(2 + area_km² × 1.65), 2, 10)`. `ceil(target / 2)` events are shut, alternating `protest` and `collapse`; the rest are `roadworks`.
- `applyCityEvents(city, events)` appends the shut events' two `blockade` ends and every event's obstacles after the base props, so base prop indices do not move (`brokenProps`, `propRestored`). It drops spawn points within 14 m of a shut path. Roadworks ends are not added as props: they only cut AI traffic (`trafficCuts`). It then appends the derived smashables (`derivedSmashableProps` in `shared/src/derivedProps.ts`): a row of `cone` props 2.4 m on the city side of every blockade (base and event ends alike) and a `bump_sign` prop on each side of every speed bump ramp according to traffic rules (opposite left kerbs before the bump on two-way roads, both kerbs before the bump facing approaching traffic on one-way roads), dropped when both kerb spots fall inside a building. Derived props are computed in memory on both sides, so the city JSONs carry no cones or signs; cones and bump signs also skip the junction keepout in `CollisionWorld`, because closures and kerbs put them at junction mouths by construction.
- Limits the picker enforces (constants in the same file): shut length 20–28 m between junctions on major and minor roads, not on bridges; roadworks 30–70 m on roads at least 7 m wide; 10 m from junctions; 30 m from perimeter and blockades; 15 m from ramps; 20 m from bridges; 150 m between event midpoints; 20 m from drop-offs; at most 6 spawn points removed per shut event and 10 % of all spawns; a detour of at most 500 m (`MAX_DETOUR`); every spawn point and drop-off must still route.
- Smashable kinds `cone` and `barrier` (`shared/src/city.ts`) are roadworks obstacles: barriers every 2.4 m along one side, four tapered cones at each end. Smashables are not walls, so `CollisionWorld.isBlocked` ignores them.

## Districts

A district is no longer a separate mapgen city or JSON file. Districts (`london-westminster`, `london-covent-garden`, `london-soho`) are runtime-derived playable zones over `london.json`: `applyDistrict` in `shared/src/districts.ts` derives them in memory from the parent city at load, using the bbox in `DISTRICT_BBOXES`, mapped to its parent in `PARTY_MAPS` (`shared/src/party.ts`). Districts exist for private parties ([[Game Design Document#Districts]], [[Game Rules#Parties]]).

Derivation clips roads to the district bounds (bridge roads are kept whole when any part lies inside), keeps only landmarks, spawn points and shortcuts inside the perimeter, and drops the parent city's blockades. It then adds road blockades at every perimeter crossing and hoarding panels along the perimeter line, clipped against buildings and water (water gets the bank margin, so panels never stand on the river wall). Because the parent is the single `london.json`, a district's streets cannot drift from the same streets in full London. Districts skip daily events: no city events are picked or applied for a district round.

| id                     | bounds (W × H) |
| ---------------------- | -------------- |
| `london-westminster`   | ~1018 × 945 m  |
| `london-covent-garden` | ~969 × 890 m   |
| `london-soho`          | ~969 × 890 m   |

`london-westminster` was widened to `east: -0.1158` (from `-0.1165`), giving ~1018 × 945 m.

There is nothing to generate: `tools/mapgen/cities.ts` lists only `london`, and `npm run citybake` bakes only the `DATA_LEVEL_IDS` (`london`, `school`). To change a district, edit its bbox in `shared/src/districts.ts`.

## Driving School level

The `school` level is hand-authored. It is not built from OpenStreetMap. `tools/schoolgen/layout.ts` builds it, and `npm run schoolgen` (`tools/schoolgen/index.ts`) writes `shared/data/school.json` in the `CityData` format, so the server and client load it like any city. Its id is `SCHOOL_LEVEL_ID` (`shared/src/school.ts`). It is in `LEVEL_IDS` but not in `CITIES`, so it is never a public city, a party district or a `random` party map. `GET /api/cities/school` serves it ([[Server#HTTP API]]).

Layout, in metres (`x` east, `y` north):

- Bounds: x −200 to 200, y −150 to 150. The yard is the bounds inset by 5 m (`PERIMETER_INSET`, `shared/src/perimeter.ts`), and the ground is flat at 0 m.
- Drift Slalom: a 24 m wide service road along y −110 from x −185 to x 168, which runs 80 m past the last gate. The gates come from the lesson data.
- Bridge Jump: a 24 m wide service road runs from x −185 to the ramp's back edge at x −135. The ramp is 9 m long, 8 m wide and 2.2 m high, ending at the lip (−126, 110). The water channel runs from 3 m to 17 m past the lip and is 36 m wide. A 24 m wide service road starts at the channel's far edge and runs 100 m on.
- Three Fares: 10 m wide service roads along y −50 and y 50 from x −140 to 60, and along x −140, −40 and 60 from y −50 to 50.
- Nine sheds, 6 to 14 m tall, as building footprints.
- Spawn points: the three lesson start positions.
- Props: the ramp, then 17 smashable props from `SMASHABLES` in `tools/schoolgen/layout.ts`, all at heading 0.

### Smashable props

The smashables stand where a sloppy line hits them:

| Course      | Props                                                                                                                                                       |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Slalom      | Bollards and bins 15.5 m either side of the strip's centre line (3.5 m outside its edge), beside gates 1 to 6 on the side the gate is offset to             |
| Bridge Jump | Two bins, a bollard and a stall on the landing road between x −98 and −66, 7 to 8.5 m from its centre line                                                  |
| Three Fares | Stalls at the outer north-west and south-east corners, bins and a bollard just inside the corners at (−133, 43), (−47, −43), (53, −43), (53, 43), (−33, 43) |

Placement rules, each checked by a test in `shared/src/schoolLessons.test.ts` (`with smashable props on the level`). A prop's reach is its `SMASHABLE_RADIUS`. The car's reach is the largest car radius in `CARS` (2.2 m), because physics breaks a prop when the car's centre is within both radii.

- Every course has at least three props within 18 m of its course line.
- No prop is in water, inside a building or outside the walls.
- No prop is within its reach plus the car's reach of a gate line.
- No prop is on the run-up or ramp: from the start to the lip, within 12 m plus its reach of the centre line.
- No prop is on the landing centre: from 17 m to 117 m past the lip, within 4 m plus its reach of the centre line.
- No prop is within 6 m (`SCHOOL.ringRadius`) plus its reach plus the car's reach of a pickup or drop-off.
- No prop is within its reach plus the car's reach of a fare street's centre line.
- No scripted run smashes a prop: full and half throttle jumps, the plain and sharp fare drivers, and the straight and drift slalom drivers, with every car. The scripted drift slalom reaches 12.7 m from the strip's centre line, so the slalom props stand at 15.5 m.

### Yard plazas

The yard is not one plaza. `plazasAround` in `tools/schoolgen/layout.ts` makes the plazas from the courses:

1. Each course is a keepout box, the bounding box of its points grown by the clearance `COURSE_CLEARANCE` (6 m). A road's box also grows by half its width, so the 6 m is measured from the road's edge. The channel and the ramp get the 6 m box alone.
2. The yard is cut along every keepout edge, so the cut lines split it into a grid of cells.
3. A grid cell whose centre lies inside a keepout is not plaza. Each run of open cells in a row of the grid becomes one `plaza` rectangle.

So every course has at least 6 m of ground around it that is not plaza. The school test `keeps decor 6 m clear of every course` in `shared/src/schoolLessons.test.ts` measures from each road's edge, the water outline and the ramp's edges.

Why the clearance: the renderer scatters decor on plazas. `placeInPlaza` in `client/src/render/scatter.ts` puts planters and benches along plaza edges, and fills the rest of the plaza on a grid. `fountainSpots` in `client/src/render/landmarks.ts` draws a fountain at the centroid of any water area of 20 to 1500 m² whose centroid lies in a plaza. Without the clearance, plaza decor could stand on the course, and the 14 × 36 m channel (504 m²) would get a fountain. With it, the channel's centroid sits inside its own keepout, so no plaza holds it and no fountain is drawn.

The yard roads are `service` roads, so no road in the school level has kerbside decor. The kerbside rules in `client/src/render/scatter.ts` (`ROAD_RULES` and `FRONTAGE_ROADS`) list only `major`, `minor` and `pedestrian` roads. The school test `lines no road with kerbside decor` requires every school road to be `service`.

What the channel meets in code: `throughRiver` (`shared/src/waterfront.ts`) picks a river only when its polygon has an edge on the map cut, 0.3 m inside the bounds. The channel stays well inside the bounds, so it is not a through river. Its area is 14 m × 36 m = 504 m², below `DEEP_WATER_M2` (2000 m², `shared/src/constants.ts`), so `shared/src/physics.ts` treats it as shallow water.

## Current cities

| id     | bbox (S, W, N, E)                  | size          | raw elevation | relief (×3) | ramps | smashables | file    |
| ------ | ---------------------------------- | ------------- | ------------- | ----------- | ----- | ---------- | ------- |
| london | 51.4985, −0.1420, 51.5135, −0.1100 | 2215 × 1668 m | −2.6–26.2 m   | 0–85.1 m    | 41    | 407        | 1.02 MB |

London's hills: the Thames lies at 16.7 m, 4.5 m below the median of its bank; St James's Park lake at 12.9 m; the lowest dry ground is 15.0 m, around the lake; the Embankment sits at ~21 m (20–27 m along Victoria Embankment), Whitehall 19–29 m, Trafalgar Square ~39 m, Strand 31–48 m, and the ground keeps climbing north-west to Covent Garden Market (~34 m), Piccadilly Circus (~66 m), Chinatown (~77 m) and Charing Cross Road (up to 78 m). Haymarket climbs ~27 m from Pall Mall to Piccadilly; Villiers Street and Savoy Street climb ~14 m off the Embankment. Road grades (4 m steps, bridges excluded): median 2 %, 90th percentile 8 %, 99th 12 %.
