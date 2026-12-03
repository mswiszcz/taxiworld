# Ledger: buildings pass 2 (floating roofs, intersections)

Request (2026-12-03): "there are still issues with buildings - either intersecting with each other or rooftops still broken". Screenshots `/tmp/claude-501/user2-{1..4}.png`:

1. A parapet or mansard band floats above the wall top with sky between.
2. A coping or gable strip floats diagonally in the air over a brick building.
3. A whole pitched roof floats above its building with a gap.
4. A church portico intersects a neighbouring building.

Integration branch `feat/buildings-2`, base `ce634f7`. Advisor: on (asked; not confirmed).

## Decisions

- Ads (user, 2026-12-03: "ads should be breakable, and billboards should be both sided"):
  - Billboards and post ads break like the smashables: server-authoritative, smash tip, 30 s restore, no impressions while broken.
  - Wall murals stay solid.
  - The billboard back shows the same creative, readable.
  - No new ad slots; bus-stop posters are unchanged.
- OSM drift in the regenerated `london.json` is accepted as current OSM truth (review 2, finding 3): Monmouth, Tower, Surrey and Tweezers reshaped, Beak St split into two roads (1272 to 1273), and props, perimeter and spawn points rewritten. The old raw Overpass data is not kept.
- St Martin mixed-deploy drift is accepted (review 2, finding 8): city JSON is served `no-cache` with an etag, so only stale tabs see old data with a new client or the reverse. Ship JS and data together.
- Ad slot ids are stable across regenerations (review 2, finding 2): matched by kind within 2 m, unmatched ids retired, `nextAdSlotId` in the city file. Covent Garden wall slot 36 (moved 32 m) is retired; its new place is slot 63.

## Tasks

| ID     | Tier | Task                                                          | Status | SHA     |
| ------ | ---- | ------------------------------------------------------------- | ------ | ------- |
| roof   | opus | Find and fix floating roofs, bands and copings (cityGeometry) | merged | 71e4729 |
| xsect  | opus | Diagnose building intersections, fix outside cityGeometry     | merged | 1399aa7 |
| ads    | -    | Breakable billboards and posts, two-sided billboards          | merged | 14ccfd6 |
| review | -    | Review of the buildings-2 branch                              | done   | R       |
| fix2   | -    | Fix review 2: panel breaks, stable slot ids, debris           | merged | 920339f |
| docs   | -    | Docs for the buildings pass 2                                 | merged |         |

## Worker runs

| #   | Tier  | Kind   | Task        | Wall time          | Outcome  | Notes                                                                                                                                                                |
| --- | ----- | ------ | ----------- | ------------------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | opus  | impl   | roof        | ~35 min + 1 round  | clean    | one cause for all 3 screenshots (gable 0.45 m above the wall on party and cut edges, older than the last pass); browser crashed in round 1, captures done in round 2 |
| 2   | opus  | impl   | xsect       | ~30 min + 1 round  | fixed    | asked about client polygon-clipping; it shipped a hand-written cut before the lead's reply; redone in mapgen with shared solids                                      |
| 3   | haiku | recon  | ads map     | ~3 min             | accurate |                                                                                                                                                                      |
| 4   | opus  | impl   | ads         | ~20 min + 2 rounds | fixed    | brief gap: no requirement on how a 12 m break should look (bin-sized puff, then round chunks)                                                                        |
| 5   | opus  | review | final range | ~10 min            | accurate | 0 S1, 3 S2 (panel did not break, slot id reuse, OSM drift), 5 S3                                                                                                     |
| 6   | opus  | impl   | fix2        | ~15 min            | clean    | found that slot ids were positional (every regen could renumber them)                                                                                                |
| 7   | haiku | docs   | docs        | ~5 min             | clean    | corrected 2 more stale lines; asked to confirm impression keys (confirmed)                                                                                           |
