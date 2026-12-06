---
title: Cab swap — ledger
tags:
  - ledger
status: running
updated: 2026-12-06
---

# Cab swap — ledger

Spec: [[2026-12-06-cab-swap-design]]. Integration branch `feat/cab-swap`, worktree `.claude/worktrees/cab-swap`, cut from `main` `3aab71a5`. No git remote: nothing is pushed.

## Decisions

- User: remove the Double Decker; add an electric car (not a bike: corrected by the user before any build), a cabriolet, a limousine and an American pickup.
- Lead: everything under "Lead's calls" in the spec. No questions asked: the user said earlier to do such work in one go.
- Lead: no migration for stored `bus` rows.

## Pitfalls (paste into every brief)

- Prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`. `tsx` cannot open its IPC pipe in the sandbox: use `node --import tsx` or run it unsandboxed.
- The done check covers prettier, eslint, `tsc` for the touched workspaces and the scoped vitest. Verify that new tests fail first.
- No tests for constants, catalogues, zod schemas or config. Test behaviour.
- No code comments. Never put `.env` in a command.
- Client tests run in the node environment: no DOM.
- `COSMETIC_IDS` and `COSMETIC_KINDS` are append-only. `CAR_IDS` is not: cars travel and are stored as names.
- Until the art tasks merge, tests that load the real GLBs are red for `ecar`, `cabrio`, `limo`, `pickup`, and `npm run art:check` complains. Do not "fix" that outside the art tasks.
- `vehicles.py` has a traffic `bus()` and `traffic.glb` has a root named `bus`. The `bus` horn voice and the Double-Decker pickup effect also stay. Only the playable cab goes.
- `client/src/render/riverBank.test.ts` and `client/src/render/buildings/check.london.desktop.test.ts` time out under load on this machine: if only those fail, rerun them alone once.
- Browser checks run on the homelab box per `docs/superpowers/ledger/briefs/remote-browser.md`; take your stacks down. Driving keys reach the game only as window-dispatched events.
- No real maker's name, logo or badge on any model or in any text.

## Tasks

| #   | Tier   | Task                                                          | Depends | Status | Next action |
| --- | ------ | ------------------------------------------------------------- | ------- | ------ | ----------- |
| T0  | haiku  | roster swap, per-cab tables, tests that used the bus          | —       | merged | none        |
| T6  | opus   | tune the four new cabs, character tests                       | T0      | merged | none        |
| T1  | opus   | ecar, cabrio, limo, pickup models with kit; bus model removed | T0      | wait   |             |
| V   | opus   | browser pass on the box: picker, each new cab driving         | T1      | wait   |             |
| R   | sonnet | review of the merged range                                    | T1      | wait   |             |
| D   | haiku  | docs                                                          | V, R    | wait   |             |
| G   | lead   | gate on the merge result with main                            | all     | wait   |             |

## Worker runs

| #   | Tier  | Kind  | Task                                | Wall time | Outcome  | Notes                                                                                       |
| --- | ----- | ----- | ----------------------------------- | --------- | -------- | ------------------------------------------------------------------------------------------- |
| 1   | haiku | recon | art pipeline, budgets, nodes, docs  | 1 min     | accurate |                                                                                             |
| 2   | haiku | recon | bus references, two wheels, seating | 2 min     | accurate | spot-checked on merge                                                                       |
| 3   | haiku | impl  | T0 roster swap                      | 9 min     | clean    | lead renamed the bike to a car after the user's correction; not a worker fix                |
| 4   | opus  | impl  | T6 tuning                           | 5 min     | clean    | two drift-grip numbers; flagged that the drift-slalom smash test flips on tiny stat changes |
