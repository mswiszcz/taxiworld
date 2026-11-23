# Ledger — GDD merge

Spec: [[2026-11-23-gdd-merge-design]]. Integration branch: `docs/gdd-merge` (worktree `.claude/worktrees/gdd-merge`).

## Decisions

All settled in the brainstorm (see spec "Decided with the user" and "My calls"). Image paths: `docs/gdd/reference/` is canonical; duplicates in `docs/art/reference/` are removed and art docs repointed.

## Tasks

| #   | Task                                                            | Tier  | Files (fence)                                                                                                                                     | Depends | Status | Branch            | SHA      | Next action |
| --- | --------------------------------------------------------------- | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------- | ------ | ----------------- | -------- | ----------- |
| T1  | Rewrite GDD                                                     | opus  | `docs/gdd/Game Design Document.md`                                                                                                                | —       | merged | docs/gdd-merge-t1 | (copied) | none        |
| T2  | New Improvement Loop note                                       | haiku | `docs/gdd/Improvement Loop.md`                                                                                                                    | —       | merged | docs/gdd-merge-t2 | (copied) | none        |
| T3  | Delete IO v2, repoint links, fix tip names, dedup images, index | haiku | `docs/gdd/IO Design v2.md`, `docs/index.md`, `docs/architecture/*.md`, `docs/art/*.md`, `docs/gdd/Crazy Taxi Analysis.md`, `docs/art/reference/*` | —       | merged | docs/gdd-merge-t3 | c0e1adc  | none        |

## Worker runs

| #   | Tier   | Kind   | Task                             | Wall time | Outcome  | Notes                                                                                                                                                                     |
| --- | ------ | ------ | -------------------------------- | --------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | haiku  | docs   | T2 Improvement Loop note         | ~2 min    | clean    | flagged my brief error (said 7 sections, list had 6) instead of padding; good                                                                                             |
| 2   | haiku  | docs   | T3 links, tip names, image dedup | ~3 min    | clean    | verified duplicates visually; flagged "four images" count (I fixed) and dangling link timing                                                                              |
| 3   | opus   | docs   | T1 GDD rewrite                   | ~6 min    | clean    | all spot-checked claims true (hotspots, hop cooldown, tie rule, crown pointer, reduced motion); flagged "Crazy Dash" in Game Feel (I fixed)                               |
| 4   | sonnet | review | Final review of merged range     | ~2 min    | accurate | 6 real findings (fare length, dangling anchor, 5 s start point, clock wording, baseline before instrumentation, nitro context) + 3 pre-existing dangling links; all fixed |
