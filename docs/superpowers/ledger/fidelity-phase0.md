# Ledger: Low-Poly Fidelity Plan, Phase 0 (measure)

Spec: [[Low-Poly Fidelity Plan#Phase 0 · Measure (enabler, about 1 week, parallel)]], with detail in [[Fidelity Gap - Art Direction]] T2, [[Fidelity Gap - Rendering]] T1 and [[Fidelity Gap - VFX and Tech Art]] T1–T3. Branch `feat/fidelity-phase0`, worktree `.claude/worktrees/fidelity-phase0`.

## Decisions (2026-12-05, lead assumptions; the user can override)

- **D7 model budget:** these are the per-asset budgets from [[Art Direction#Assets pipeline]]:

  | Asset         | Max tris |
  | ------------- | -------- |
  | Player cab    | 6k       |
  | Other vehicle | 3k       |
  | Pedestrian    | 600      |
  | Landmark      | 15k      |

  The total cap is 3 MB, because the shipped models are already 1.9 MB. The 1.5 MB figure in [[Vehicles and Characters#Budgets]] becomes a per-family sub-budget only if it matches what it measures. Otherwise drop it and fix the doc. Any asset that is over budget today is recorded in the ledger. Raising a budget to hide an asset that is over it is not allowed.

- **D13 CI:** no CI workflow in this run. That needs the user's approval. `art:check` runs inside `npm test`.
- **D13 captures:** capture PNGs go to a gitignored output folder outside `docs/`. Only scorecard tables, metrics and costs are committed (to [[Improvement Loop]]).
- **0.6 decision lock (D1–D14):** stays with the user. In this run only the doc-drift fixes are in scope: [[Graphics Gap]] step 2 and [[UI and VFX#Lighting and post]] are brought in line with the code.
- **No new dependencies.** Use what is already installed: pngjs, three's GLTFLoader, vitest.

## Tasks

| ID   | Task                                                                                | Depends | Status | SHA     | Next action         |
| ---- | ----------------------------------------------------------------------------------- | ------- | ------ | ------- | ------------------- |
| 0.1  | `__camera.look()` look metrics + cab screen box                                     | —       | done   | 9e1a430 | —                   |
| 0.2  | probe boxes per preset + GPU pass timers in `__taxiworld.stats()`                   | —       | done   | 3ec46ae | —                   |
| 0.3  | `&fx=` effect staging, `air` preset, seeded RNG, `__camera.stats`                   | —       | done   | d2884c5 | —                   |
| 0.4  | `tools/art/budgets.json` + `check.ts` + failing export, in `npm test`               | —       | done   | 601b9ac | —                   |
| 0.5  | capture matrix script + diff/contact sheet + baseline scorecard in Improvement Loop | 0.1–0.3 | done   | 8fbe7d8 | —                   |
| 0.6d | doc drift fixes (Graphics Gap step 2, UI and VFX lighting)                          | —       | done   | fdae721 | —                   |
| G    | lead: full suite on clean detached checkout, review                                 | all     | passed | 7867a91 | user: merge to main |

## Measurements

- **0.4 asset audit (2026-12-05):** no asset is over budget. 37 GLBs, 1.81 MiB (1.9 MB) of the 3 MB total. Vehicles and characters (cabbie, roadster, hatch, traffic, driver, pedestrians) are 381 KiB of their 1.5 MB group. Heaviest roots against their family budget: `cabbie` 5406/6000, `roadster` 2124/3000, `blackcab` 1628/3000, `ped1` 508/600, `horse` 396/400, `elizabeth_tower` 3698/15000, `boat_tour` 630/800, `lamp_post` 204/250, `tree_tall` 192/200. All 18 KTX2 files are power of two with full mip chains; `textures/facade/maps-*` are 1×10 tile strips (`<tile> × 10·<tile>`), declared as such in `budgets.json`.

## Worker runs

| #   | Task     | Outcome | Notes                                                                                                                                                                                    |
| --- | -------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | 0.1–0.6d | clean   | ~70 min, one opus run. Gate on 7867a91: 246 files / 3616 tests, lint, typecheck green. Lead untracked `tools/art/__pycache__`. |

## Findings for Phase 1

- **Navy road comes from the post chain.** Low (no composer) renders asphalt `#615D63` L 0.37; desktop and phone (composer) render `#273047` L 0.19 on the same preset. Find the pass or render-target setting before retuning the light (task 1.1).
- **Desktop is already over the proposed budget.** 223–248 calls and 1.8–1.9 M tris, against ≤ 220 and ≤ 1.2 M in the plan. Phone draws 1.6 M against ≤ 600 k. Phase 5.2 (cullable ground) becomes urgent, or the budgets need revisiting with D14 devices.
- **Open from the worker:** seed `ChunkPool` (no fx stage emits chunks yet; do it with task 4.1); gate `citykit.py` exports at export time; air preset frames the cab at 10 % on purpose.
