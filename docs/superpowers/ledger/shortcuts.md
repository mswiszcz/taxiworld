# Ledger — real shortcuts

Spec: `docs/superpowers/specs/2026-12-06-shortcuts-design.md`. Integration branch `feat/shortcuts`. Advisor trial: this run counts as advisor-on only if the user enabled it.

## Decisions

- User: named set pieces; no persistence; list approved.
- Lead: Barge Hop cut (geometry cannot work), Beadle Run added; Market Run deferred. Seven ship.
- Lead: all shortcuts two-way; tip £4, once per fare per shortcut; open decks via `Road.parapets: false`.
- Lead: no separate "regenerate London" commit; T2 regenerates once and reports the drift.

## Tasks

| Task | Tier  | What                                      | Depends      | Status                            | Next action |
| ---- | ----- | ----------------------------------------- | ------------ | --------------------------------- | ----------- |
| T0   | lead  | contract types, tip constant, event field | -            | done                              | none        |
| T2   | opus  | open decks, mapgen overlay, London data   | T0           | merged ec14fb9                    | none        |
| T3   | opus  | server tracker and tip                    | T0           | merged 9d397f9                    | none        |
| T4a  | haiku | minimap dashes, tip title                 | T0           | merged 1e5b825                    | none        |
| T4b  | opus  | entrance signs                            | T0           | merged c7679a9                    | none        |
| T5   | haiku | daily events keep-out                     | T0           | merged 6925ba3                    | none        |
| R    | opus  | review of the merged range                | T2–T5        | done                              | none        |
| V    | opus  | visual pass (signs, minimap, decks, cuts) | T2, T4a, T4b | merged 6986a9d; second look clean | none        |
| D    | haiku | docs from code                            | R, V         | merged 1c094cd                    | none        |
| G    | lead  | gate on the merge result with main        | D            | green 7e194aa                     | none        |

## Worker runs

| #   | Tier  | Kind   | Task                                                        | Wall time | Outcome       | Notes                                                                                                                                                                              |
| --- | ----- | ------ | ----------------------------------------------------------- | --------- | ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | haiku | recon  | data, physics, tips, pipeline map                           | 4 min     | accurate      |                                                                                                                                                                                    |
| 2   | opus  | recon  | feasibility with simulation and OSM cache                   | 35 min    | accurate      | found Barge Hop impossible, rails on all decks, smashable cap full, daily-events clash                                                                                             |
| 3   | haiku | impl   | T4a minimap dashes, tip title                               | 7 min     | clean         | 7 break checks                                                                                                                                                                     |
| 4   | haiku | impl   | T5 events keep-out                                          | 8 min     | clean         | said itself that the briefed "same picks without shortcuts" test guards nothing (brief gap)                                                                                        |
| 5   | opus  | impl   | T4b entrance signs                                          | 9 min     | clean         | wiring in `cityView.ts`; dev `shortcut` shot not yet seen in a browser                                                                                                             |
| 6   | opus  | impl   | T3 tracker and tip                                          | 11 min    | clean         | 11 break checks; both-pay rule for two shortcuts on one step                                                                                                                       |
| 7   | opus  | impl   | T2 open decks, overlay, London data                         | 28 min    | clean         | each shortcut driven both ways in tests; added a checkpoint per shortcut and a no-smash path clearing rule; Somerset Court saves only ~8 m over the pedestrian Strand              |
| 8   | opus  | review | merged range 85d06c4..f52276a                               | 5 min     | accurate      | S1 0, S2 0, S3 8 (poach loop repays the tip, dead dev staging, validator gaps, per-step allocation)                                                                                |
| 9   | opus  | visual | browser pass, 83 screenshots                                | 22 min    | clean         | fixed 1 px minimap dashes and posts floating on water; found the walled-looking truss, clutter in mouths, invisible Chinatown slalom                                               |
| 10  | haiku | impl   | FA review fixes part A                                      | 6 + 2 min | fixed         | brief gap: the lead's "key on customer id" fix was wrong (a poach issues a new id); the worker proved it with a probe and stopped at the fence; second round added a 60 s cooldown |
| 11  | opus  | impl   | FB framing, scatter keep-out, Chinatown barriers, validator | 10 min    | clean         | 9 break checks; did not view the result in a browser (said so)                                                                                                                     |
| 12  | opus  | merge  | main into the branch (minimap rework)                       | 4 min     | clean         | re-seated the dashes in main's structure, scaled by `markerScale`                                                                                                                  |
| 13  | haiku | docs   | D docs from code                                            | 8 min     | fixed by lead | wrong places/risks in 4 table rows and "any gate" for the keep-out (worker miss); flagged stale pinned counts elsewhere and a claim-clearing subtlety                              |
| 14  | opus  | visual | second look on the fixes, 38 screenshots                    | 10 min    | clean         | no changes; landmark glyphs overdraw the dashes on small minimaps (left)                                                                                                           |

## Gate

- `7e194aa` (includes main `85d06c4`+) on a clean detached checkout: `tsc` ×3, `eslint .`, `prettier --check .`, `vitest run` 314 files / 5,692 tests, intake tests: all pass.
- Not merged to `main`: waiting for the user.
