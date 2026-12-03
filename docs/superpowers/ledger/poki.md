# Ledger: Poki build

Spec: [[2026-12-03-poki-design]]. Integration branch `feat/crazygames` (worktree `.claude/worktrees/feat/crazygames`), base `2e70ca8`.

## Decisions

See the spec. The pitfalls are the same as [[crazygames#Pitfalls (paste into every brief)]].

## Tasks

| #   | Task                                                                                   | Tier   | Depends        | Status                                                                          | Next action                   |
| --- | -------------------------------------------------------------------------------------- | ------ | -------------- | ------------------------------------------------------------------------------- | ----------------------------- |
| R   | Poki SDK digest                                                                        | opus   | —              | done                                                                            | none                          |
| N1  | profanity filter on names (shared + server + web validation)                           | opus   | —              | merged daa1cfb                                                                  | none                          |
| A1  | parody ad copy, HTML art, PNGs, `PARODY_CREATIVES`, serving                            | opus   | —              | merged f92f340                                                                  | none                          |
| P1  | server: `poki` platform id + ad bonus for poki sockets (identity deferred: no API key) | opus   | R              | merged 184ed12 (in P2)                                                          | none                          |
| P2  | client: Poki adapter, build mode + zip, `billboards` enum, privacy dialog, invites     | opus   | R, A1          | merged 184ed12                                                                  | none                          |
| ART | Codex illustrations for the 12 parody ads (other session drains Codex first, ~08:15)   | —      | A1, Codex free | todo                                                                            | wait for taxiworld-fb message |
| DOC | docs                                                                                   | sonnet | P1, P2         | done by P2 worker (Poki.md, Client, Advertising, Protocol, Server, Local Setup) | none                          |
| QA  | review + smoke test of the Poki zip                                                    | opus   | all            | smoke test passed at 184ed12                                                    | none                          |

## Verification

- Gate at `184ed12`: 186 test files / 2990 tests pass; lint and typecheck clean.
- Smoke test of `taxiworld-poki.zip` (served at :5297, server :3297, Poki debug mode on localhost):
  - garage: no login, no banner, Privacy dialog works
  - SDK sequence: `init` → `gameLoadingFinished` → `gameplayStart`
  - only the 12 parody PNGs were requested, and no `adsLoaded` was sent
  - shift end: `gameplayStop`, results shown at once with no ad
  - Next shift: `commercialBreak` → `gameplayStart`
  - no payload errors
- Debug-only warning: `GDPC - No __tcfapi callback`. Poki's page provides the consent API in production.

## Open for the user

- Privacy notice: legal review, data controller contact, retention period, and a hosted policy URL for Poki.
- `.env.example`: `CORS_ORIGINS` (CrazyGames + Poki wildcards), `CRAZYGAMES_GAME_ID`, `TRUST_PROXY`.
