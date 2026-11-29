# Ledger — private parties and district maps

Spec: [[2026-11-26-private-parties-design]]. Integration branch `feat/parties` (worktree `.claude/worktrees/parties`), base `bc3578d`.

## Decisions

- User approved the spec. Plan writing was skipped at the user's request (goal: "implement it, orchestrate, skip plan, use /power-rangers").
- District ids are fixed: `london-westminster`, `london-covent-garden`, `london-soho`. The parent city is `london`.
- Workers never commit, because the sandbox blocks git in worktrees. The orchestrator commits.

## Pitfalls (paste into every brief)

- Never symlink `node_modules`; clone it with `cp -c -R`. The main checkout's `node_modules` has no `.bin`, so clone from the integration worktree instead.
- Prefix npm with `npm_config_cache=$TMPDIR/npm-cache`. `tsx` can't open its IPC pipe in the sandbox, so use `node --import tsx` or run it unsandboxed.
- Done checks include `./node_modules/.bin/prettier --check <files>`, `./node_modules/.bin/eslint <files>` and `./node_modules/.bin/tsc -p <project> --noEmit`.
- `server/src/test/database.ts` `reset()` must TRUNCATE every new table.
- Server tests use `ioredis-mock` (`server/src/test/app.ts`).
- No tests for constants or catalogs. Test functions and behaviour.
- The public join path and its behaviour must stay unchanged. Existing simulation tests must pass unmodified, unless a test pins a shape the spec changes.

## Tasks

| #   | Task                                                                          | Tier  | Depends           | Status                            | Next action |
| --- | ----------------------------------------------------------------------------- | ----- | ----------------- | --------------------------------- | ----------- |
| P0  | shared contracts: district catalog, party protocol, server seam types + stubs | opus  | —                 | merged d1dc9cb                    | none        |
| D   | mapgen districts + generated data                                             | opus  | —                 | merged f897c4a (+ retune dec8105) | none        |
| S1  | Simulation/World party mode                                                   | opus  | P0                | merged (c64cfbe)                  | none        |
| S2  | Party state machine + Redis store + socket/HTTP wiring                        | opus  | P0                | merged a52343b                    | none        |
| S3  | party shift flag: migration, boards, bests, metrics                           | haiku | P0                | merged 630478f                    | none        |
| C1  | client party wiring (routes, socket, rounds, map switch)                      | opus  | P0, stubs a7f0329 | merged d76a25d                    | none        |
| UIr | party room screen (partyRoom.ts)                                              | haiku | stubs             | merged be2ed27                    | none        |
| UIc | party cards: waiting, interlude, results (partyCards.ts)                      | haiku | stubs             | merged edd3c8b                    | none        |
| DOC | docs (GDD, Game Rules, Protocol, Server, Client, City Pipeline)               | haiku | all code          | merged 2958391 (+F2 2ca9f95)      | none        |
| R   | final review: opus + fable                                                    | opus  | all               | done; all fixes merged            | none        |

## Worker runs

| #   | Tier   | Kind   | Task                           | Wall time | Outcome  | Notes                                                                                                           |
| --- | ------ | ------ | ------------------------------ | --------- | -------- | --------------------------------------------------------------------------------------------------------------- |
| 1   | opus   | impl   | P0 contracts                   | ~15 min   | clean    | settled 15 spec points itself; flagged few==busy on districts                                                   |
| 2   | opus   | impl   | D districts                    | ~25 min   | clean    | found 2 latent mapgen bugs (polygon-clipping ring crash; perimeter blockade rounding) — not fixed, flag to user |
| 3   | haiku  | impl   | S3 party shift flag            | ~8 min    | clean    | mutation-checked all 3 filters                                                                                  |
| 4   | haiku  | impl   | UIc party cards                | ~12 min   | fixed    | brief gap: jsdom tests asked, no DOM env; redone as pure model + node tests                                     |
| 5   | haiku  | impl   | UIr party room                 | ~14 min   | fixed    | same brief gap; -/+ no longer disabled at limits (check in visual pass)                                         |
| 6   | opus   | impl   | S1 sim party mode              | ~25 min   | clean    | 37 tests, full mutation list; benched cabs still count toward customer/coin targets (accepted)                  |
| 7   | opus   | impl   | C1 client wiring               | ~20 min   | clean    | 720 tests; found GuideArrow leak (→F1)                                                                          |
| 8   | haiku  | impl   | F1 GuideArrow dispose          | ~2 min    | clean    | —                                                                                                               |
| 9   | opus   | impl   | S2 party server                | ~35 min   | fixed    | own decision: creator grace from creation (brief gap: never-arrived host); GET lookup unthrottled (brief gap)   |
| 10  | opus   | review | final review                   | ~10 min   | accurate | F1 same-map remount, F2 finished leaver abandons — both real                                                    |
| 11  | fable  | review | final review                   | ~9 min    | accurate | 4 S2 (timer jitter handover, stuck results, F1 dup, room ignores phase); 2 only-fable S2s                       |
| 12  | opus   | impl   | S2 server fix round (10 items) | ~12 min   | clean    | each red-first; item 10 returns 404 for foreign node                                                            |
| 13  | sonnet | verify | server fix round               | ~3 min    | accurate | all ok; residual: backToRoom stuck if only late joiners remain                                                  |

| 14 | opus | browser | E2E two-player party | ~40 min | accurate | 2 functional (reload needs tap → round lost; district loading card says London), 6 UX, 12 visual; labs missing on host, used throwaway docker |

## Gate

Clean detached checkout of `2ca9f95`: `npm ci`, typecheck, lint (eslint + prettier), 1575 tests, client build. All green, no warnings.
