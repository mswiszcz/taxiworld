# Ledger: Poki build

Spec: [[2026-12-03-poki-design]]. Integration branch `feat/crazygames` (worktree `.claude/worktrees/feat/crazygames`), base `2e70ca8`.

## Decisions

See the spec. The pitfalls are the same as [[crazygames#Pitfalls (paste into every brief)]].

## Tasks

| #   | Task                                                                                   | Tier   | Depends        | Status                           | Next action                   |
| --- | -------------------------------------------------------------------------------------- | ------ | -------------- | -------------------------------- | ----------------------------- |
| R   | Poki SDK digest                                                                        | opus   | —              | done                             | none                          |
| N1  | profanity filter on names (shared + server + web validation)                           | opus   | —              | merged daa1cfb                   | none                          |
| A1  | parody ad copy, HTML art, PNGs, `PARODY_CREATIVES`, serving                            | opus   | —              | merged f92f340                   | none                          |
| P1  | server: `poki` platform id + ad bonus for poki sockets (identity deferred: no API key) | opus   | R              | folded into P2                   | none                          |
| P2  | client: Poki adapter, build mode + zip, `billboards` enum, privacy dialog, invites     | opus   | R, A1          | running (pk-build, also does P1) | wait for report               |
| ART | Codex illustrations for the 12 parody ads (other session drains Codex first, ~08:15)   | —      | A1, Codex free | todo                             | wait for taxiworld-fb message |
| DOC | docs                                                                                   | sonnet | P1, P2         | todo                             | wait                          |
| QA  | review + smoke test of the Poki zip                                                    | opus   | all            | todo                             | wait                          |
