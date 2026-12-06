---
title: Cab shop — ledger
tags:
  - ledger
status: done
updated: 2026-12-06
---

# Cab shop — ledger

Spec: [[2026-12-06-cab-shop-design]]. Integration branch `feat/cab-shop`, worktree `.claude/worktrees/cab-shop`, cut from `main` `77f2e969`. The repo has no git remote: nothing is pushed.

## Decisions

- User: no career track. New cabs and more customisations, bought with Cab Coins.
- User: durable guest identity (guests keep and spend).
- User: "more of what we have today" for customisations; everything in one go, with workers.
- Lead: cab list, names, stats and prices as in the spec. Three current cabs stay free.
- Lead: guests are `owner_id text` in the inventory tables, not `users` rows.
- Lead: guest sessions last 400 days and slide on use. No purge of abandoned guests.
- Lead: a locked cab at `hello` is rejected with `carLocked`, not silently swapped (client prediction uses the client's cab).
- Lead: bots drive all seven cabs.
- Lead: bumpers, skirts, hoods and decals stay Hackney Classic only.
- Lead, after the builder check: no guest session on landing load; `carLocked` closes with 4403 (terminal); a guest is handed over on login too; `buy` locks the owner; results-line balance is start balance plus the card's coin lines.
- Lead, after the review: migration renumbered to 012 behind main's 011; a guest's `buy` ledger rows always move on handover and a negative moved sum is floored at zero; guest sessions count as shop owners in the persona sync.
- Lead, after the browser pass: chase camera and preview fit tall cabs; the picker gets its own phone-landscape layout.
- Open for the user: the CrazyGames 300×250 banner does not fit the phone-landscape landing screen; production Redis must persist session keys; a dev database that ran the migration as 011 needs its `schema_migrations` row renamed.
- Lead, after T0: a paid cab must be able to earn every school star and clear every jump (T6 retunes stats; the spec's roster table is updated from T6's result).

## Pitfalls (paste into every brief)

- Prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`. `tsx` cannot open its IPC pipe in the sandbox: use `node --import tsx` or run it unsandboxed.
- The done check covers prettier, eslint, `tsc` for the touched workspaces and the scoped vitest. Verify that new tests fail first.
- No tests for constants, catalogues, zod schemas or config. Test behaviour. Seed every random test (`seededRandom` in `server/src/test/fixtures.ts`).
- No code comments explaining why. Never put `.env` in a command.
- Client tests run in the node environment: no DOM. Put logic in pure functions under `client/src/game/` and test those.
- `COSMETIC_IDS` and `COSMETIC_KINDS` are append-only (`encodeBuild` stores an index per kind). `CAR_IDS` is append-only too.
- Until the cab art (T1) merges, `client/src/render/models/car.test.ts` and `cabin.test.ts` are red for the four new cabs (no GLB yet), and `npm run art:check` may complain. Do not "fix" that outside T1.
- Server DB tests: read `server/vitest.config.ts` and `server/src/test/` for how the database and Redis are provided before running them. They must pass on a dev database that already holds rows: scope assertions to rows you seeded.
- User-facing strings come from the spec's Contract section, character for character.

## Tasks

| #   | Tier  | Task                                                                 | Depends | Status                                       | Next action     |
| --- | ----- | -------------------------------------------------------------------- | ------- | -------------------------------------------- | --------------- |
| B   | gp    | builder check of the spec                                            | —       | done                                         | none            |
| T0  | haiku | shared contract (roster, shop items, kit ids, error code) + compile  | —       | merged 171a052d                              | none            |
| T1  | opus  | four cab models, wheels for three-wheelers, budgets, sidegrade test  | T0      | merged 8bc20424                              | none            |
| T1b | opus  | kit nodes (rims, spoiler, exhaust) on every cab                      | T1      | merged 2f01ff70                              | none            |
| T2  | opus  | server: owner tables, guest shop, sliding sessions, handover, hello  | T0      | merged 49208336                              | none            |
| T3  | opus  | client: picker locks and buy, carLocked, results line, garage guests | T0      | merged ac45d61d                              | none            |
| T4  | haiku | client: guest copy and item gating (pure modules, persona, privacy)  | T0      | merged 158a1c7b                              | none            |
| T5  | opus  | garage content: catalogue rows, decal designs, horn voices           | T0      | merged e65447bd                              | none            |
| T6  | opus  | tune new cab stats: every lesson and jump works in every cab         | T0      | merged 75677a27                              | none            |
| P   | haiku | browser preview with screenshots on the remote box                   | T1–T5   | folded into V                                | none            |
| V   | opus  | visual pass: picker, each cab from the chase camera, kit parts       | P       | merged 14e9fc1a                              | none            |
| R   | opus  | review of the merged range                                           | T1–T5   | done                                         | none            |
| D   | haiku | docs                                                                 | R fixes | merged ffa07289                              | none            |
| G   | lead  | gate on the merge result with main                                   | all     | gate green f14815fb (6220 tests, on the box) | merge into main |

## Worker runs

| #   | Tier   | Kind   | Task                                  | Wall time | Outcome  | Notes                                                                                                                                    |
| --- | ------ | ------ | ------------------------------------- | --------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | haiku  | recon  | guest identity and auth               | 1.5 min   | accurate |                                                                                                                                          |
| 2   | haiku  | recon  | cosmetics catalogue and garage        | 2 min     | accurate |                                                                                                                                          |
| 3   | haiku  | recon  | car id touch points                   | 1.5 min   | accurate | hit its own 300-line caps; said so                                                                                                       |
| 4   | haiku  | recon  | car art pipeline                      | 1 min     | accurate |                                                                                                                                          |
| 5   | haiku  | recon  | results card, wallet client, docs map | 2 min     | accurate |                                                                                                                                          |
| 6   | sonnet | check  | builder check of the spec             | 3 min     | accurate | 16 findings, 12 changed the spec or a brief                                                                                              |
| 7   | haiku  | impl   | T0 shared contract + compile-through  | 12 min    | clean    | brief gap ×2 (lead): stats never run through the school lessons (3 red tests, became T6); tab-level kit lock went stale (folded into T3) |
| 8   | haiku  | impl   | T4 guest copy and gating              | 4 min     | fixed    | brief gap: fence kept two callers out, left unused params; CrazyGames copy not specified. Fixed in F1                                    |
| 9   | opus   | impl   | T6 stat tuning                        | 8 min     | clean    | 31 candidate sets; found one London ramp, all cabs clear it                                                                              |
| 10  | opus   | impl   | T5 garage content                     | 9 min     | clean    | livery drawings have no node test seam; left to the visual pass                                                                          |
| 11  | opus   | impl   | T2 server guest ownership             | 11 min    | clean    | ran 011 on a dump copy; dev DB migration history is already off (pre-existing)                                                           |
| 12  | opus   | impl   | T3 client picker, buy, results        | 14 min    | clean    | dropped shopSettled from the view signature with a reason                                                                                |
| 13  | haiku  | impl   | F1 cleanup of guest params and copy   | 3 min     | clean    | flagged two duplicate tests; lead removed them                                                                                           |
| 14  | opus   | impl   | T1 four cab models                    | 21 min    | clean    | flagged tag and bubble heights outside its fence (brief gap), moved into T1b                                                             |
| 15  | opus   | impl   | T1b kit nodes, tag and bubble heights | 14 min    | clean    | its fence question crossed with the lead's answer; second commit after                                                                   |
| 16  | opus   | visual | V browser pass on the box             | 22 min    | accurate | 7 of 7 targets; 3 CSS fixes; found the bus camera, preview framing and (in its notes) the phone-landscape picker                         |
| 17  | opus   | review | R merged range                        | 9 min     | accurate | S1/S2/S3 1/3/6, all confirmed; S1 was a migration number clash with a moved main                                                         |
| 18  | opus   | impl   | M merge of main + 9 review fixes      | 11 min    | fixed    | lead found a negative moved sum in its wallet rule (login 500); fixed in one round, worker confirmed it red first                        |
| 19  | haiku  | docs   | D docs                                | 6 min     | clean    | spot-checked; its looks-wrong list found one dead lock entry                                                                             |
| 20  | opus   | impl   | L phone-landscape picker              | 9 min     | clean    | CSS only; flagged the CrazyGames banner case                                                                                             |
| 21  | opus   | impl   | T1c camera and preview for tall cabs  | 32 min    | clean    | found the real cause (unscaled boom rise near a wall)                                                                                    |
