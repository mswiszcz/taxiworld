---
title: Garage showroom — ledger
tags:
  - ledger
status: running
updated: 2026-12-07
---

# Garage showroom — ledger

Spec: [[2026-12-07-garage-showroom-design]]. Integration branch `feat/garage-showroom`, worktree `.claude/worktrees/garage-showroom`, cut from `main` `cfd013e4`. No git remote: nothing is pushed.

## Decisions

- User: rework the garage to feel and flow like the garages of early-2000s street-racing games; inspired, not copied.
- Lead: everything under "Lead's calls" in the spec. The reading was shown to the user before the build.

## Pitfalls (paste into every brief)

- Prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`. `tsx` cannot open its IPC pipe in the sandbox: use `node --import tsx` or run it unsandboxed.
- The done check covers prettier, eslint, `tsc` and the scoped vitest. Verify that new tests fail first.
- No tests for constants, catalogues or config. Test behaviour. No code comments. Never put `.env` in a command.
- Client tests run in the node environment: no DOM. Logic goes in pure functions under `client/src/game/` or pure modules under `client/src/render/` and is tested there.
- `client/src/render/riverBank.test.ts` and `client/src/render/buildings/check.london.desktop.test.ts` time out under load on this machine: if only those fail, rerun them alone once.
- Browser checks run on the homelab box per `docs/superpowers/ledger/briefs/remote-browser.md`; one browser session, closed after; take your stacks down. Driving keys reach the game only as window-dispatched events.
- Paid items and cabs for a check: add `inventory` rows or set the wallet through the stack's own database.
- Nothing taken from an existing game: no names, logos, layouts copied one-to-one, fonts, music or art.
- The landing screen's preview (sky, grey disc, turntable) must look exactly as it does today when the garage is closed.
- User-facing verbs and messages in the garage keep today's wording (`client/src/game/garage.ts`, `client/src/ui/garage.ts`).

## Tasks

| #   | Tier  | Task                                                       | Depends | Status | Next action |
| --- | ----- | ---------------------------------------------------------- | ------- | ------ | ----------- |
| G1  | opus  | showroom stage: room, lights, shots, orbit                 | —       | ready  | dispatch    |
| G2  | opus  | garage screen: menu model, rail, strip, card, input, sound | —       | ready  | dispatch    |
| W   | lead  | wire `onShowroom` and `onFocus` in the landing screen      | G1, G2  | wait   |             |
| V   | opus  | visual pass on the box, desktop and phone, fixes           | W       | wait   |             |
| R   | opus  | review of the merged range                                 | W       | wait   |             |
| D   | haiku | docs                                                       | V, R    | wait   |             |
| G   | lead  | gate on the merge result with main                         | all     | wait   |             |

## Worker runs

| #   | Tier  | Kind  | Task                          | Wall time | Outcome  | Notes |
| --- | ----- | ----- | ----------------------------- | --------- | -------- | ----- |
| 1   | haiku | recon | current garage UI and preview | 2 min     | accurate |       |
