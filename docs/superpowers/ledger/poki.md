# Ledger: Poki build

Spec: [[2026-12-03-poki-design]]. Integration branch `feat/crazygames` (worktree `.claude/worktrees/feat/crazygames`), base `2e70ca8`.

## Decisions

See the spec. The pitfalls are the same as [[crazygames#Pitfalls (paste into every brief)]].

## Tasks

| #   | Task                                                                                   | Tier   | Depends        | Status  | Next action                   |
| --- | -------------------------------------------------------------------------------------- | ------ | -------------- | ------- | ----------------------------- |
| R   | Poki SDK digest                                                                        | opus   | —              | done    | none                          |
| N1  | profanity filter on names (shared + server + web validation)                           | opus   | —              | running | wait for report               |
| A1  | parody ad copy, HTML art, PNGs, `PARODY_CREATIVES`, serving                            | opus   | —              | running | wait for report               |
| P1  | server: `poki` platform id + ad bonus for poki sockets (identity deferred: no API key) | opus   | R              | todo    | folded into P2 worker         |
| P2  | client: Poki adapter, build mode + zip, `billboards` enum, privacy dialog, invites     | opus   | R, A1          | todo    | wait                          |
| ART | Codex illustrations for the 12 parody ads (other session drains Codex first, ~08:15)   | —      | A1, Codex free | todo    | wait for taxiworld-fb message |
| DOC | docs                                                                                   | sonnet | P1, P2         | todo    | wait                          |
| QA  | review + smoke test of the Poki zip                                                    | opus   | all            | todo    | wait                          |
