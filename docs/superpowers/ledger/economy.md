# Ledger — economy, measurement, nitro

Spec: [[2026-11-23-economy-design]]. Integration branch `feat/economy` (worktree `.claude/worktrees/economy`).

## Decisions

See spec "Calls". Workers never commit (sandbox blocks git in worktrees); orchestrator commits. Pitfalls:

- Copy, never symlink, `node_modules` into worktrees.
- Done checks include `./node_modules/.bin/prettier --check <files>` and `./node_modules/.bin/tsc -p <project> --noEmit`.
- `server/src/test/database.ts` `reset()` must TRUNCATE every new table.
- No tests for constants or catalogs; test functions and behaviour.

## Tasks

| #   | Task                                                                              | Tier  | Depends | Status                          | Next action          |
| --- | --------------------------------------------------------------------------------- | ----- | ------- | ------------------------------- | -------------------- |
| W1a | shared tuning.ts + cosmetics.ts                                                   | haiku | —       | merged 2eb40a8                  | none                 |
| W1b | shared challenges.ts + economy.ts                                                 | haiku | —       | merged 1d61ebc                  | none                 |
| W1c | shared physics nitro                                                              | haiku | —       | merged 8f5b569                  | none                 |
| W1d | server metrics report (`npm run metrics`)                                         | haiku | —       | merged 3a7297a                  | none                 |
| W2a | server persistence + HTTP (shop, challenges, metrics, guest merge)                | opus  | W1      | merged d3b8d29                  | none                 |
| W2b | server simulation + protocol (stats, missions, wallet, nitro, loadout, cosmetics) | opus  | W1      | merged 4cf3c9a + wiring 759c02d | none                 |
| W3a | client garage: shop, tuning, cosmetics, challenges                                | opus  | W2a     | merged 7b0bd5a                  | none                 |
| W3b | client in-game: HUD nitro/mission/coins, results, cosmetics render, first-drive   | opus  | W2      | merged + stub swap e828380      | none                 |
| W3c | guest rename keeps guest id                                                       | haiku | W3a     | merged df8297d                  | none                 |
| W4  | docs (rules, protocol, server, GDD, loop)                                         | haiku | W3      | merged 93ab017                  | none                 |
| W5a | Client.md docs                                                                    | haiku | W3b     | merged 8c7e5cd                  | none                 |
| W5b | garage preview shows cosmetics                                                    | haiku | W3b     | merged 929fe4b                  | none                 |
| R   | final review (opus)                                                               | opus  | all     | done: 0 high, 2 medium, 8 low   | none                 |
| F1  | tuning rebalance: never faster than stock                                         | haiku | R       | merged ffc6acb                  | none                 |
| F2  | guest handover, sink idempotency, payout, nitro precision                         | opus  | R       | merged 4d10591                  | none                 |
| G   | gate on clean checkout of 4d10591: typecheck, lint, 1264 tests, build             | —     | F       | green                           | squash-merge to main |

## Worker runs

| #   | Tier  | Kind   | Task                      | Wall time | Outcome  | Notes                                                                                                     |
| --- | ----- | ------ | ------------------------- | --------- | -------- | --------------------------------------------------------------------------------------------------------- |
| 1   | haiku | impl   | W1a tuning + cosmetics    | ~2 min    | clean    | balance within ±2.8 %                                                                                     |
| 2   | haiku | impl   | W1c nitro physics         | ~2 min    | clean    | exact to spec                                                                                             |
| 3   | haiku | impl   | W1b challenges + economy  | ~2 min    | clean    | ISO week correct; index.ts conflict (expected, resolved)                                                  |
| 4   | haiku | impl   | W1d metrics report        | ~2 min    | clean    | flagged env-file + npm arg forwarding (I fixed both)                                                      |
| 5   | opus  | impl   | W2a persistence + HTTP    | ~7 min    | clean    | 250 tests; atomic spend, idempotent ledger; flagged guest-after-register orphan coins                     |
| 6   | opus  | impl   | W2b simulation + protocol | ~8 min    | clean    | mutation-checked its own tests; app.ts wiring left to me as briefed                                       |
| 7   | opus  | impl   | W3a garage                | ~6 min    | clean    | flagged guest-rename orphan coins (→ W3c) and preview hook (→ W5b)                                        |
| 8   | opus  | impl   | W3b in-game               | ~9 min    | clean    | found + fixed dash-effect threshold bug; nothing verified in a browser                                    |
| 9   | haiku | impl   | W3c guest rename          | ~2 min    | clean    | id only from valid guest session                                                                          |
| 10  | haiku | docs   | W4 docs                   | ~4 min    | clean    | found dead COINS.value + £ label in coinRun                                                               |
| 11  | haiku | docs   | W5a Client.md             | ~3 min    | clean    | —                                                                                                         |
| 12  | haiku | impl   | W5b preview look          | ~2 min    | clean    | —                                                                                                         |
| 13  | opus  | review | final review              | ~4 min    | accurate | tuning not a sidegrade (2.8 % gain) and guest-handover window — both missed by every worker and my briefs |
| 14  | haiku | impl   | F1 tuning rebalance       | ~3 min    | clean    | 2 justified fence edits (import move)                                                                     |
| 15  | opus  | impl   | F2 server hardening       | ~6 min    | clean    | no concurrency test possible on single-connection PGlite (said so)                                        |
