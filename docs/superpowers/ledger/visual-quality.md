---
title: Visual quality ledger
tags:
  - ledger
status: closed
---

# Visual quality — buildings and map

Goal: the streets match the reference images (`docs/gdd/reference/*.png`, closest: `london-pickup.png`) and the art pillars in [[Art Direction]]. Branch `feat/visual-quality`, base `6ce2729` (main).

## Gap list (lead, from baseline screenshots)

Baseline: `scratchpad/vq/baseline/{street-corner,chase-1,chase-2}.png` (desktop profile, Westminster).

1. Washed out: pale pavement fills a third of the frame, cream walls dominate, low contrast and weak shadows. References: saturated, sunny, crisp.
2. Buildings read alike: long runs of cream stucco, flat roofs, few shopfronts. References: colour blocks per building, shopfronts with signs and awnings, roof silhouettes.
3. Ground: wide blank pavement and plaza, no slab joints or kerb read; open lots look like empty concrete.
4. Streets feel sparse next to the references: few trees, people and props per metre of pavement.

## Decisions

- Footprints, roads and collision stay the physics truth; only the look changes.
- Budgets: desktop draw calls ≤ baseline + 15 %, triangles ≤ baseline + 30 %; `phone` and `low` profiles never get more expensive than their baseline.
- No new dependencies, no textures loaded from files (canvas-generated textures and vertex colours only, per [[City and Landmarks]]).
- `client/src/render/quality.ts` is outside every fence: workers report the profile values they want, the lead applies them at merge.
- Docs after the last code merge.

## Tasks

| Task      | Tier  | Fence                                                                                                      | Status | Branch         | SHA     | Next action     |
| --------- | ----- | ---------------------------------------------------------------------------------------------------------- | ------ | -------------- | ------- | --------------- |
| buildings | opus  | `client/src/render/{facades,facadeAtlas,cityGeometry,skyline}.ts` + tests                                  | merged | `vq-buildings` | 42440a5 | lead after-pass |
| ground    | opus  | `client/src/render/{stage,environment,terrainGeometry,groundDetail,roadBed,textures}.ts`, `post/*` + tests | merged | `vq-ground`    | 6de4840 | lead after-pass |
| life      | opus  | `client/src/render/{scatter,crowd,crowdMood,streetLife,ambience}.ts` + tests                               | merged | `vq-life`      | c728d08 | lead after-pass |
| docs      | haiku | `docs/**`                                                                                                  | merged | `vq-docs`      | 581d184 | done            |

## Pitfalls

- Run the dev server on your own ports (see `briefs/vq-common.md`); never stop another server.
- The first `agent-browser --session <name> open` call runs alone, with nothing chained.
- `textures.ts` is shared by facades, terrain and roads: the ground worker owns it; others ask.

## Worker runs

| #   | Tier | Kind | Task      | Wall time       | Outcome            | Notes                                                                                                                                                  |
| --- | ---- | ---- | --------- | --------------- | ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | opus | impl | ground    | ~10 h (stalled) | stopped, code kept | Code done ~1 h in; then looped on screenshots under load ~250–380. Out-of-fence debug hook in `play/match.ts` (reverted). worker miss                  |
| 2   | opus | impl | life      | ~10 h (stalled) | stopped, code kept | Same stall after code done; also a `match.ts` camera hook (reverted). worker miss; brief gap: no time cap on screenshot retries                        |
| 3   | opus | impl | buildings | ~10.5 h         | clean              | Built a CityView harness page for fixed cameras when the live game timed out under load; harness deleted. Desktop building tris +23 %, phone/low flat. |

## Gate and after-pass

- Gate on `42440a5` (clean detached checkout): typecheck, lint, 1602 tests in 114 files, build: all green.
- Build cost on London (node bench, loaded machine): city geometry ≈ 0.5–0.75 s → 0.65–1.0 s; scatter 0.07–0.11 s → 0.29–0.57 s; scatter props 5469 → 10004.
- Live game at spawn, desktop: base 187–220 calls / 1.19–1.40M tris; after 216–218 calls / 1.39M tris. Within budget.
- After screenshots: `scratchpad/vq/after/a2.png`, `a3.png`. Guest-pass expiry seen during the run comes from machine load (load 250–380 delays the hello past `HELLO_TIMEOUT_MS`), not from the change.
  | 4 | haiku | docs | docs | ~15 min | clean | Also updated `UI and VFX.md` / `Vehicles and Characters.md` where values changed; flagged dogs-on-leads vs crowd groups (follow-up). |
  | 5 | opus | impl | polish | ~40 min | fixed | Shaded walls fixed first pass; clouds came out grey and oversized (unseen: browser crashed under load), fixed in one round after the lead's browser pass. |

## Polish round and close

- Gaps after the first merge (lead browser pass): drab olive shaded walls, empty sky, landmark view unchecked. vq-polish: cool light hemisphere ground `#C9CDD2` at 1.35, environment 0.4, sun 2.85, exposure 1.0, contrast 1.08; clouds on a ring 0.30–0.55 × fog distance, white, unfogged, 0.045–0.105 rad wide.
- Lead after-pass: `scratchpad/vq/polish/q1.png`, `r3.png` (blue sky with small white clouds, clean shaded walls).
- Final gate on `f6ef650`: typecheck, lint, 1612 tests in 115 files, build, prettier: green.
- Follow-ups: dogs on leads reuse grouped crowd spots (may stand close to a group member); crowd density is not scaled per quality profile (pre-existing); Westminster landmark view not compared side by side (could not steer there by keyboard); aerial roofs still mostly flat slate on big blocks.
  | 6 | opus | impl | roofs | ~60 min | clean | Harness page with fixed cameras (deleted). Found the Palace estate rendered as pastel townhouses: added an `estate` restyle; fixed pinnacles floating over hidden Big Ben. Desktop building chunks +6 %. |

## Roofs and Westminster round

- Westminster wide view now matches `london-pickup.png`'s framing: one honey-sandstone gothic block, Elizabeth Tower and the Eye against blue sky (`scratchpad/vq/roofs/after-westminster-wide.png`).
- Big flat roofs: per-footprint tone, green roofs, edge trim, roof furniture (`after-aerial-north.png`). Draw calls unchanged.
- Follow-up: `LandmarkView` hidden-pinnacle skip has no unit test (needs real models).
  | 7 | opus | impl | final | ~70 min | clean | Parliament capped at street + 18 m, 4 m thin pinnacles, 5.25 m gothic storey with lancets; roof bands, warm big-roof tones, mansard deck furniture. Phone/low pinnacle breach (+1–2 % tris) fixed by the lead: dense pinnacles only with `roofDetail`. |

## Final round

- Parliament now long, low and spiky under Elizabeth Tower (`scratchpad/vq/final/after-westminster-wide.png`, `after-palace.png`), matching `london-pickup.png`'s silhouette.
- Big roofs from a raised camera: warm banded roofs with ridges and furniture (`after-chase.png`). Desktop building chunks +2.2 %; phone/low unchanged.
