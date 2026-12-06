# Ledger: passenger types

Spec: [[2026-12-06-passenger-types-design]]. Integration branch `feat/passenger-types` (worktree `.claude/worktrees/feat/passenger-types`), base `82e5e27`.

## Decisions

Made by the lead under a "do not pause to ask" goal on 2026-12-06; the user can overturn any of them.

- Seven kinds: regular, impatient, thrill, nervous, group (asked for) plus tourist and VIP (the "more variety" ask).
- Colour keeps meaning distance. The kind is a second signal (emblem over the customer, chip on the HUD).
- The wire field is `passenger`, because `kind` is the `GameEvent` discriminator.
- Nervous passengers pay no style tips at all; rivals bumping you scares them too.
- A group's legs are paid one by one; only the last counts as a fare for stats.
- No persistence, leaderboard or challenge changes.
- Advisor trial: this session is advisor-off.

## Pitfalls (paste into every brief)

- Never symlink `node_modules`. It is cloned into each worktree with `cp -c -R`.
- Prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`. `tsx` cannot open its IPC pipe in the sandbox.
- The done check covers prettier, eslint, `tsc` for the touched workspaces and the scoped vitest. Verify that new tests fail first.
- No tests for constants, zod schemas or config. Test behaviour. Seed every random test (`seededRandom` in `server/src/test/fixtures.ts`).
- No code comments explaining why. Never put `.env` in a command.
- `GameEvent` is discriminated by `kind`; the passenger kind field is always `passenger`.
- Money stored or sent is rounded with `roundCents`.

## Tasks

| #   | Tier  | Task                                   | Depends    | Status                      | Next action     |
| --- | ----- | -------------------------------------- | ---------- | --------------------------- | --------------- |
| B   | gp    | builder check of the spec              | —          | done                        | none            |
| T1  | haiku | shared contract + compile-through      | B          | merged 639b0f2              | none            |
| T2  | opus  | server rules (spawn, fare, poach, bot) | T1         | merged 2511aa0              | none            |
| T3  | haiku | client world emblems                   | T1         | merged cdc0c4e              | none            |
| T4  | haiku | client HUD and presentation            | T1         | merged 362bef4              | none            |
| P   | haiku | browser preview with screenshots       | T2, T3, T4 | folded into V               | none            |
| V   | opus  | visual pass                            | P          | running on 2511aa0 (pt-v)   | verify report   |
| R   | opus  | review of the merged range             | T2, T3, T4 | running on 82e5e27..2511aa0 | triage findings |
| T5  | haiku | docs                                   | R fixes    | pending                     | wait            |
| G   | lead  | gate on merge result with main         | all        | pending                     | wait            |

## Worker runs

| #   | Tier   | Kind  | Task                        | Wall time | Outcome  | Notes                                                                                                                                                                                               |
| --- | ------ | ----- | --------------------------- | --------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | haiku  | recon | passenger/fare touch points | 2.5 min   | accurate |                                                                                                                                                                                                     |
| 2   | sonnet | check | builder check of the spec   | 2 min     | accurate | 16 findings; fixed: pool keeps dropoffs, tipFactor 0 path, VIP via victim, owner-only events, dropoff tips/next, tourist seen-at-pickup, VIP ×2 and impatient ×2.5 balance, group time bonus halved |
| 3   | haiku  | impl  | T1 shared contract          | 9 min     | clean    | flagged the roll guard as an equivalent mutant (kept, harmless)                                                                                                                                     |
| 4   | haiku  | impl  | T3 world emblems            | 6 min     | clean    | added a `drawnEmblems` test seam; glyph art unverified until V                                                                                                                                      |
| 5   | haiku  | impl  | T4 HUD and presentation     | 6 min     | clean    | flagged the 360 px width risk itself (brief gap: width budget not checked against the 135 px touch meter)                                                                                           |
| 6   | opus   | impl  | T2 server rules             | 45 min    | clean    | 16 break checks pasted; added `regularCustomers` fixture for 15 seed-shifted tests                                                                                                                  |
