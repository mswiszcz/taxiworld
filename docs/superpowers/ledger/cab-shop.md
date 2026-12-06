---
title: Cab shop — ledger
tags:
  - ledger
status: running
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

| #   | Tier  | Task                                                                 | Depends    | Status  | Next action        |
| --- | ----- | -------------------------------------------------------------------- | ---------- | ------- | ------------------ |
| B   | gp    | builder check of the spec                                            | —          | pending | dispatch           |
| T0  | haiku | shared contract (roster, shop items, kit ids, error code) + compile  | —          | pending | dispatch           |
| T1  | opus  | four cab models, wheels for three-wheelers, budgets, sidegrade test  | T0         | pending | dispatch after T0  |
| T1b | opus  | kit nodes (rims, spoiler, exhaust) on every cab                      | T1         | pending | resume T1 worker   |
| T2  | opus  | server: owner tables, guest shop, sliding sessions, handover, hello  | T0         | pending | dispatch after T0  |
| T3  | opus  | client: picker locks and buy, carLocked, results line, garage guests | T0         | pending | dispatch after T0  |
| T4  | haiku | client: guest copy and item gating (pure modules, persona, privacy)  | T0         | pending | dispatch after T0  |
| T5  | opus  | garage content: catalogue rows, decal designs, horn voices           | T0         | pending | dispatch after T0  |
| P   | haiku | browser preview with screenshots on the remote box                   | T1–T5      | pending |                    |
| V   | opus  | visual pass: picker, each cab from the chase camera, kit parts       | P          | pending |                    |
| R   | opus  | review of the merged range                                           | T1–T5      | pending |                    |
| D   | haiku | docs                                                                 | R fixes    | pending |                    |
| G   | lead  | gate on the merge result with main                                   | all        | pending |                    |

## Worker runs

| #   | Tier  | Kind  | Task                                  | Wall time | Outcome  | Notes |
| --- | ----- | ----- | ------------------------------------- | --------- | -------- | ----- |
| 1   | haiku | recon | guest identity and auth               | 1.5 min   | accurate |       |
| 2   | haiku | recon | cosmetics catalogue and garage        | 2 min     | accurate |       |
| 3   | haiku | recon | car id touch points                   | 1.5 min   | accurate | hit its own 300-line caps; said so |
| 4   | haiku | recon | car art pipeline                      | 1 min     | accurate |       |
| 5   | haiku | recon | results card, wallet client, docs map | 2 min     | accurate |       |
