# Ledger: building crowns and cut window rows

Request (2026-12-03): "there are still buildings with missing rooftops or crowns which have like 1px of a window, could you please ensure, deep dive, into the code responsible for building those?" + "plenty of those", with /superpowers:systematic-debugging.

Screenshots: `/tmp/claude-501/crowns/user-1.png` (arched stone building: top window row runs into the wall top with no crown; arch slivers peek over a brick neighbour's cornice slab) and `user-2.png` (yellow terrace: window heads at the wall top with no crown, a neighbour's pitched brick roof cutting across its windows, a floating white roof box).

Integration branch `feat/building-crowns`, base `0410da2`.

## Decisions

- Root cause first (systematic debugging): every defect class gets a city-wide count in `render/cityCheck.ts` before a fix, and goes to 0 after.
- Root causes (worker, London desktop): (1) party walls get no crown, and 2,658 of 7,792 rise ≥ 1.5 m above the neighbour, so the neighbour's crest cuts their window rows; (2) `openSpans` clips parapets against any neighbour, whatever its height: 1,412 walls; (3) `bodyHeight` always adds `PARAPET_DROP`, even where no band covers it; (4) `roofEdge` is gated on `roofDetail`, so phone has 42 crownless roofs and low has no crown at all.
- Approved fix: a crown post-pass for exposed party, cut and clipped stretches; rows start at the first storey line above the neighbour's crest (blank-below-v encoded in facade channel 2, through named helpers with tests); no `PARAPET_DROP` without a cornice; roof edges independent of `roofDetail`; low gets the outer face only.
- Outskirt tops in `skyline.ts` are unsnapped too: hand that to taxiworld-fb, don't fix it here.
- Fix with geometry and UV snapping, not new geometry detail (mobile: [[mobile-bake-over-geometry]] memory): a wall that doesn't fit a whole storey shows plain wall or a crown, never a partial window row.

## Tasks

| ID     | Tier | Task                                                    | Status | Branch               | SHA     |
| ------ | ---- | ------------------------------------------------------- | ------ | -------------------- | ------- |
| crowns | opus | Diagnose + fix missing crowns and cut window rows, docs | merged | feat/building-crowns | e65d5da |

Next action: none. Gate green at `e65d5da` (208 files, 3,341 tests, lint, typecheck). Open with the user: +39.6 % building triangles on low; the floating white box in user-2 (needs the camera spot).

## Worker runs

| #   | Tier | Kind | Task   | Wall time | Outcome        | Notes                                                                                                                                                                                              |
| --- | ---- | ---- | ------ | --------- | -------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | opus | impl | crowns | ~60 min   | good, one gap  | crown.missing 12,294→2, cutTop 11,811→16, cutByNeighbour 9,279→2; tris +4 % desktop, +7 % phone, +36 % low; partly covered walls went blank on the street side → round 2; white box not reproduced |
| 1b  | opus | impl | crowns | ~15 min   | conditions met | encoding helpers + tests (b784397); tris +6.4 % desktop, +9.8 % phone, +39.6 % low; the round-2 message crossed and never arrived → re-sent together with the main merge                           |
| 2   | opus | impl | crowns | ~10 min   | merged         | merged main be73749 (bodyHeight gains `attic`: 0.6 m only under a drawn band); 12 walls split at bay edges, +77 tris; 159 one-bay walls stay blank (open in Graphics Gap)                          |
