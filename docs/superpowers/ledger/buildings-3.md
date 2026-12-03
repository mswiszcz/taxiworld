# Ledger: buildings pass 3 (chimneys and slabs, facade depth maps)

Request (2026-12-03): "we still have the same problem with chimneys and some other buildings here and there… go for another pass. Then figure out a way for buildings to look less flat, an efficient way, so most probably maps will do the job."

Screenshots: `/tmp/claude-501/user3-1.png` (a chimney and a grey cornice slab sticking out over a pink neighbour) and `user3-2.png` (a chimney floating above the roofline with its cap offset, and a grey slab overhanging past the corner).

Integration branch `feat/buildings-3`, base `620b05e`. Advisor: off.

## Decisions

- Depth comes from baked maps, not geometry: normal maps plus ambient occlusion and cavity for the facade atlas and the surface packs, under a phone cost budget.

## Tasks

| ID   | Tier | Task                                                                    | Status | SHA     |
| ---- | ---- | ----------------------------------------------------------------------- | ------ | ------- |
| chim | opus | Chimneys and overhanging slabs: whole-city check and fix (cityGeometry) | merged | 9b0a834 |
| maps | opus | Facade depth maps: tooling, shader, cost measurement                    | merged | 2731285 |
| docs | —    | Docs for buildings pass 3 (City and Landmarks, Textures, Graphics Gap)  | merged |         |

## Worker runs

| #   | Tier  | Kind | Task | Wall time          | Outcome | Notes                                                                                                                                                       |
| --- | ----- | ---- | ---- | ------------------ | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | opus  | impl | chim | ~25 min + 1 round  | clean   | whole-city check: 3,668 floating chimneys, 2,270 floating boxes, 1,110 slab overhangs → 0; round 2 retracted its own "folded roof" claim (checker sampling) |
| 2   | opus  | impl | maps | ~45 min + 2 rounds | fixed   | brief gap: no target for 40 m read (round 1 too subtle); found the blind speckle was a shader seed bug; resolved the WebP merge with main                   |
| 3   | haiku | docs | docs | ~5 min             | clean   | caught 4 doc/brief mismatches (miter clamp vs bevel, roof boxes not per-corner, KB vs KiB)                                                                  |
