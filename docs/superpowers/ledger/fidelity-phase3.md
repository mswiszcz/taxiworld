# Ledger: Low-Poly Fidelity Plan, Phase 3 (a street worth driving)

Spec: [[Low-Poly Fidelity Plan#Phase 3 · A street worth driving (about 5–7 weeks; London reference route first)]], with detail in [[Fidelity Gap - Environment]] T2–T10. Integration branch `feat/fidelity-phase3` (worktree `.claude/worktrees/p3-int`), base `d292307`.

## Decisions (user, 2026-12-06)

- **D5 storey height:** stays 3.5 m. No toy-scale compression.
- **D11 new street furniture:** all smashable, on the existing local scatter path (break on hit, regrow after 45 s, no slowdown). No solid and no visual-only class.
- **Façades work (3.2–3.4):** take `feat/mobile-london-facades` over if it is worth it, otherwise redo it. The lead decides after an assessment. **Outcome: redo** (see worker run 1).
- **Budgets:** fidelity first, desktop is the focus. Phone and low may grow; optimisation comes later (Phase 5).

## Lead calls (2026-12-06)

- **No new draw call per kind** still holds (plan rule): building additions merge into the 256 m chunks, props go into the two scatter `BatchedMesh`es.
- **Tree budget:** `tools/art/budgets.json` tree roots rise from 200 to 420 tris with 3.7, as the plan implies. The far LOD is ≤ 90.
- **Building-code tasks (3.1, 3.9, 3.11) start after the façades assessment**, because that branch rewrites the same files.
- **Browser:** one named headless agent-browser session per worker, closed with its dev server before reporting.
- **Gate:** the lead runs the full gate once per merge, on the merge result with current `main`.
- **Scorecard rows 8 and 9** have never been scored, and no P0-21 trace tool exists. Task M scores the baseline and records calls and triangles per preset.

## Inventory (main at `d292307`)

- Façades plan Phases 2–4 (detail cells, slots, rhythm rules) exist only on `feat/mobile-london-facades` (6 commits, 110 behind `main`; its Phase 4 was reverted).
- No ledge, plot or pilaster code. Storey 3.5 m, bay 4 m (`facadeAtlas.ts`).
- `render/roofKit/{dormers,louvres,pots}.ts` are imported only by tests.
- Scatter: 9 kinds in two `BatchedMesh`es, one prop atlas page (1024/512/256). Trees 176–192 tris. Lined share 0.35 major, 0.2 minor.
- Markings: centre 0.3 m, double yellow 2 × 0.18 m, dashes 3 m on 6 m, zebra chance 0.42 on roads ≥ 14 m. No decal atlas.
- Crowd: radius 100, limit 160, density 0.7, the same on every profile.
- Cost today (calls / tris): desktop 211–222 / 0.90–1.18 M, phone 189–205 / 0.76–0.87 M, low 132–134 / 0.51–0.60 M.

## Tasks

| ID  | Model  | Task                                                                                                                     | Fence                                                                                                 | Depends | Branch            | Status  | SHA     | Next |
| --- | ------ | ------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- | ------- | ----------------- | ------- | ------- | ---- |
| F0  | opus   | Assess `feat/mobile-london-facades`: take over or redo                                                                   | read-only                                                                                             | —       | —                 | done    |         |      |
| M   | sonnet | Phase 3 baseline: captures (corner, pickup, traffic, air; desktop), rows 5/8/9, calls and tris                           | `docs/gdd/Improvement Loop.md`, `tools/art/capture.ts` defaults only if needed                        | —       | `p3-baseline`     | running |         |      |
| K   | sonnet | 3.5 street markings and ground-decal atlas                                                                               | `client/src/render/streetMarkings*`, new decal atlas files, its art script                            | —       | `p3-markings`     | merged  | acbde82 |      |
| T   | sonnet | 3.7 vegetation: tree rebuild, far LOD, new plant props, lined share, per-instance scale/hue                              | `tools/art/city_props.py` (plants), tree GLBs, `budgets.json` trees, `render/scatter*`, `streetLife*` | —       | `p3-vegetation`   | running |         |      |
| F   | opus   | Façades base: cherry-pick `6b4a7b1` (per-stretch whole-bay walls) and `ffaca6f` (gable coping from exposure), re-ratchet | `cityGeometry.ts`, `render/buildings/*`, `decor/*`                                                    | F0      | `p3-facades-base` | running |         |      |
| L   | —      | 3.1 storey ledges and stepped cornices                                                                                   | `render/buildings/*`, `cityGeometry.ts` (buildings)                                                   | F       |                   | pending |         |      |
| R   | —      | 3.9 roof clutter + 3.11 open-sky value balance                                                                           | `render/roofKit/*`, roof code in `cityGeometry.ts`                                                    | F, L    |                   | pending |         |      |
| P   | —      | 3.2 plot subdivision                                                                                                     | building code                                                                                         | F, L    |                   | pending |         |      |
| U   | —      | 3.4 upper-floor depth kit                                                                                                | building code                                                                                         | F, P    |                   | pending |         |      |
| S   | —      | 3.3 bold storefront signs (3 samples for approval first)                                                                 | storefront art, sign page                                                                             | F       |                   | pending |         |      |
| J   | —      | 3.6 junction and kerbside furniture                                                                                      | prop atlas, `scatter*`, `city_props.py`                                                               | T       |                   | pending |         |      |
| D   | —      | 3.8 block dressing clusters                                                                                              | prop atlas, `scatter*`                                                                                | J       |                   | pending |         |      |
| N   | —      | 3.10 pedestrian and street density per frame                                                                             | `crowd*`, `worldView.ts` crowd constants                                                              | T, J, D |                   | pending |         |      |
| RV  | opus   | Halfway review, then final review                                                                                        | —                                                                                                     |         |                   | pending |         |      |
| V   | opus   | Review pack and scorecard for sign-off                                                                                   | —                                                                                                     | all     |                   | pending |         |      |

## Worker runs

| #   | Task     | Model  | Outcome                          | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| --- | -------- | ------ | -------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | F0       | opus   | verdict: redo                    | The branch is a dev-only pilot: 4 hard-coded London bays, one near and one far mesh per 24 m cell (breaks the no-new-draw-call rule), runtime canvas bake, Phase 4 reverted, so no rhythm rules or locked slots exist. Trial merge was clean and typechecked. Keep by hand: `splitShopWalls`, the `insetFront`/`addReturns` recess geometry, the corner-return fit check, the ray tests. Lesson kept for 3.2: vary per building or real joint, never per shop bay. Take `6b4a7b1` (bld-t4) and `ffaca6f` (squash/t6) first; skip bld-t5, bld-t6, facade-kit. |
| 2   | K        | sonnet | clean                            | Centre 0.3 → 0.4 m, double yellow 0.18 → 0.25 m, dashes 4.5 m on 9 m, zebras 0.42 → 0.8 (measured 72–88 %), spacing 28 → 20 m. 512² decal atlas (10 KB) drawn by `tools/art/decal_atlas.ts`; 9,488 decals in London inside the existing markings `BatchedMesh` (uv + map + alphaTest), 0 new calls, about +4–9k tris per view. Partial: box hatching on 8 junctions only; no studs or chevrons.                                                                                                                                                              |
| 3   | K review | sonnet | 0 critical, 1 important, 8 minor | Fixed in `f44bda7`: atlas edge dilation, wider thin strokes, manhole clearance (783 → 728), hatch clipped to skewed junctions, decals cut to 2 m pieces for crests, config-only test removed, zebra-spacing test added. Lead calls: no load fallback for the decal atlas (same as the prop atlas); LOOK RIGHT fading past 30 m accepted.                                                                                                                                                                                                                     |
| —   | lead     | —      | gate                             | `acbde82`: typecheck, lint, art:check green. Tests 3,985 of 3,990; the 5 failures were London building checks timing out at 60 s under machine load (average 45–86). The 14 London check files pass when run one at a time (316 s).                                                                                                                                                                                                                                                                                                                          |

## Status

Wave 1 running: M, K, T, F. **Façades: redo** (lead call from F0), not a merge of `feat/mobile-london-facades`. Building tasks run in series after F: L (3.1), P (3.2), then a rule-based shop-opening allocator with the ported recess geometry (new task O, before S and U), R (3.9 + 3.11). Next action: act on each report as it arrives (gate and merge K, T, F into `feat/fidelity-phase3`; dispatch L when F is merged).
