---
title: Landmark passport — ledger
tags:
  - ledger
status: merged
updated: 2026-12-07
---

# Landmark passport — ledger

Spec: [[2026-12-06-passport-design]]. Integration branch `feat/passport`, cut from `feat/passenger-types` (`3803023`). Advisor: off.

## Status

- The passport is on `main` in `705e9b93` (Add the landmark passport). It holds the coin payment at save (`payStamps` in `server/src/db/shiftSink.ts`) and the passport in the garage (`client/src/game/garageMenu.ts`, `client/src/game/passport.ts`).
- The tips `3fdb525`, `0e8d101`, `4022c11` and `33cece3` are on no branch and are not ancestors of `main`. Treat them as superseded by `705e9b93`.
- The visual pass (`5da8e6e`) is not on `main`. Whether `705e9b93` contains its changes is unverified.

## Decisions

- User: stamp per landmark delivered to, gold for Speedy; marked customers (street badge and minimap ring).
- User: implement with haiku/sonnet/opus workers, no separate plan document.
- Lead: public worlds only; `passport` is `null` (not empty) wherever a cab does not stamp (party, bot), on the profile, the cab and the welcome message.
- Lead: `/api/passport?city=<public city id>`; the client passes the city it shows.
- Lead, after review: stamp coins are paid at save, not at the drop-off (review S1: double payment through a guest registering inside the reconnect grace).
- Lead: the branch is not merged into `main` before passenger types land there. The gate runs on the merge result with `main`.

## Pitfalls (paste into every brief)

- Prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`. `tsx` cannot open its IPC pipe in the sandbox.
- The done check covers prettier, eslint, `tsc` for the touched workspaces and the scoped vitest. Verify that new tests fail first.
- No tests for constants, zod schemas or config. Test behaviour. Seed every random test (`seededRandom` in `server/src/test/fixtures.ts`).
- No code comments explaining why. Never put `.env` in a command.
- `GameEvent` is discriminated by `kind`.
- Passport coins are credited by the shift sink at save through unique wallet-ledger references; the simulation never adds them to `cab.wallet`, `stats.coins` or `cab.money`.
- A stamp is keyed by landmark id (string), never by landmark index.
- Client tests run in the node environment: no DOM. Put logic in pure functions under `client/src/game/` and test those.

## Tasks

| #   | Tier  | Task                                                        | Depends | Status                 | Next action |
| --- | ----- | ----------------------------------------------------------- | ------- | ---------------------- | ----------- |
| B   | gp    | builder check of the spec                                   | —       | done                   | none        |
| T1  | haiku | shared rule + contracts + compile-through                   | B       | merged 016425e         | none        |
| T2  | opus  | server game: load at hello, cab, drop-off, outcome, welcome | T1      | merged ffe5da4         | none        |
| T3  | haiku | database, sink, handover, `/api/passport`                   | T1      | merged e17a510         | none        |
| T4  | haiku | client store wiring, street badge, minimap ring             | T1      | merged 50b4746         | none        |
| T5  | haiku | client drop-off callout, results line, how to play          | T1      | merged 852f5db         | none        |
| T6  | haiku | client garage tab                                           | T1      | merged 33cece3         | none        |
| P   | haiku | browser preview with screenshots                            | T2–T6   | merged 5da8e6e         | none        |
| V   | opus  | visual pass                                                 | P       | merged 5da8e6e         | none        |
| R   | opus  | review of the merged range                                  | T2–T6   | done                   | none        |
| F   | opus  | pay stamp coins at save + review S3 fixes                   | R       | merged 3fdb525         | none        |
| D   | haiku | docs                                                        | R fixes | merged 4022c11         | none        |
| G   | lead  | gate on the merge result with main                          | all     | tip gate green 0e8d101 | none        |

## Worker runs

| #   | Tier  | Kind   | Task                                        | Wall time  | Outcome  | Notes                                                                                                                                                                             |
| --- | ----- | ------ | ------------------------------------------- | ---------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | gp    | check  | builder check of the spec                   | 2 min      | accurate | found the party stale-passport exploit; spec narrowed to public worlds                                                                                                            |
| 2   | haiku | recon  | server and shared touch map                 | 1 min      | accurate |                                                                                                                                                                                   |
| 3   | haiku | recon  | client touch map                            | 1 min      | accurate |                                                                                                                                                                                   |
| 4   | haiku | impl   | T1 contracts + compile-through              | 12 min     | fixed    | brief gap: the dropoff event carried no landmark index; one extra round added it                                                                                                  |
| 5   | haiku | impl   | T6 garage tab                               | 13 min     | clean    | named the view `passportView`; city is the literal `london`, as the landing screen's leaderboard                                                                                  |
| 6   | haiku | impl   | T5 drop-off line, results line, how to play | 14 min     | clean    | full client suite timed out under five parallel workers; scoped tests green                                                                                                       |
| 7   | opus  | impl   | T2 server game                              | 17 min     | clean    | 11 break checks; noted a world crash drops stamps with the wallet coins (unchanged); DB-backed vitest needs the sandbox off                                                       |
| 8   | haiku | impl   | T4 store wiring, badge, minimap ring        | 13 + 4 min | fixed    | brief gap: `passengerEmblems.test.ts` pins `EMBLEM_KINDS` and was outside the fence; the worker flagged it instead of breaching                                                   |
| 9   | haiku | impl   | T3 database, sink, handover, route          | 24 min     | clean    | 8 break checks; said itself that the empty-save test does not guard the early return                                                                                              |
| 10  | opus  | review | merged range 3803023..ac3d5b9               | 9 min      | accurate | S1 1 (stamp paid twice via register inside grace), S2 0, S3 7; fix routed to opus (F)                                                                                             |
| 11  | opus  | impl   | F pay at save + review S3 fixes             | 7 min      | clean    | 6 break checks; one page function (`CityStore.page`); confirmed the sink runs on the main thread with the worker pool                                                             |
| 12  | haiku | docs   | D docs from code                            | 6 min      | clean    | listed 5 code notes: hard-coded `London` heading, signed-out copy on the tab, redundant party guard in the sink                                                                   |
| 13  | opus  | visual | P/V browser preview and visual pass         | 55 min     | clean    | 4 layout fixes (blank postmark, sub-pixel minimap ring, 18 px garage panel on phones, results line); no real drop-off driven: headless Chrome at 0.6 fps missed the hello timeout |

## Gate

- `0e8d101` on a clean detached checkout: `tsc` (shared, server, client), `eslint .`, `prettier --check .`, `vitest run` 263 files / 3,967 tests: all pass.
- Merge with `main` (`d1f2f4a`) NOT gated: 23 conflicted files, 11 of them between `feat/passenger-types` and `main`. Next action: after passenger types land on `main`, merge `main` here (12 passport files conflict: garage tab, `guestHandover`, `auth`, `crazyGamesAuth`, `app.ts`, `cityStore`, test database list, Game Rules), then gate that SHA. Migration `009` already follows `007`/`008` on `main`.
