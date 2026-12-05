# Ledger: Low-Poly Fidelity Plan, Phase 0 (measure)

Spec: [[Low-Poly Fidelity Plan#Phase 0 · Measure (enabler, about 1 week, parallel)]], with detail in [[Fidelity Gap - Art Direction]] T2, [[Fidelity Gap - Rendering]] T1 and [[Fidelity Gap - VFX and Tech Art]] T1–T3. Branch `feat/fidelity-phase0`, worktree `.claude/worktrees/fidelity-phase0`.

## Decisions (2026-12-05, lead assumptions; the user can override)

- **D7 model budget:** these are the per-asset budgets from [[Art Direction#Assets pipeline]]:

  | Asset | Max tris |
  | --- | --- |
  | Player cab | 6k |
  | Other vehicle | 3k |
  | Pedestrian | 600 |
  | Landmark | 15k |

  The total cap is 3 MB, because the shipped models are already 1.9 MB. The 1.5 MB figure in [[Vehicles and Characters#Budgets]] becomes a per-family sub-budget only if it matches what it measures. Otherwise drop it and fix the doc. Any asset that is over budget today is recorded in the ledger. Raising a budget to hide an asset that is over it is not allowed.
- **D13 CI:** no CI workflow in this run. That needs the user's approval. `art:check` runs inside `npm test`.
- **D13 captures:** capture PNGs go to a gitignored output folder outside `docs/`. Only scorecard tables, metrics and costs are committed (to [[Improvement Loop]]).
- **0.6 decision lock (D1–D14):** stays with the user. In this run only the doc-drift fixes are in scope: [[Graphics Gap]] step 2 and [[UI and VFX#Lighting and post]] are brought in line with the code.
- **No new dependencies.** Use what is already installed: pngjs, three's GLTFLoader, vitest.

## Tasks

| ID  | Task | Depends | Status | SHA | Next action |
| --- | --- | --- | --- | --- | --- |
| 0.1 | `__camera.look()` look metrics + cab screen box | — | todo | | dispatch |
| 0.2 | probe boxes per preset + GPU pass timers in `__taxiworld.stats()` | — | todo | | dispatch |
| 0.3 | `&fx=` effect staging, `air` preset, seeded RNG, `__camera.stats` | — | todo | | dispatch |
| 0.4 | `tools/art/budgets.json` + `check.ts` + failing export, in `npm test` | — | todo | | dispatch |
| 0.5 | capture matrix script + diff/contact sheet + baseline scorecard in Improvement Loop | 0.1–0.3 | todo | | dispatch |
| 0.6d | doc drift fixes (Graphics Gap step 2, UI and VFX lighting) | — | todo | | dispatch |
| G | lead: full suite on clean detached checkout, review | all | todo | | — |

## Worker runs

| # | Task | Outcome | Notes |
| --- | --- | --- | --- |
