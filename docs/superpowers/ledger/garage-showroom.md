---
title: Garage showroom — ledger
tags:
  - ledger
status: done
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

| #   | Tier  | Task                                                       | Depends | Status                                                          | Next action     |
| --- | ----- | ---------------------------------------------------------- | ------- | --------------------------------------------------------------- | --------------- |
| G1  | opus  | showroom stage: room, lights, shots, orbit                 | —       | merged                                                          | none            |
| G2  | opus  | garage screen: menu model, rail, strip, card, input, sound | —       | merged                                                          | none            |
| W   | lead  | wire `onShowroom` and `onFocus` in the landing screen      | G1, G2  | done 5dc69886                                                   | none            |
| V   | opus  | visual pass on the box, desktop and phone, fixes           | W       | merged, plus one review fix round (1 S1, 2 S2, 13 S3; 15 fixed) | none            |
| R   | opus  | review of the merged range                                 | W       | done                                                            | none            |
| D   | haiku | docs                                                       | V, R    | merged                                                          | none            |
| G   | lead  | gate on the merge result with main                         | all     | gate green 0220d504 (on the box)                                | merge into main |

## Worker runs

| #   | Tier  | Kind   | Task                              | Wall time | Outcome  | Notes                                                                                                      |
| --- | ----- | ------ | --------------------------------- | --------- | -------- | ---------------------------------------------------------------------------------------------------------- |
| 1   | haiku | recon  | current garage UI and preview     | 2 min     | accurate |                                                                                                            |
| 2   | opus  | impl   | G1 showroom stage                 | 33 min    | clean    | chose a view offset over moving the target; added `safeArea`                                               |
| 3   | opus  | impl   | G2 garage screen and menu model   | 35 min    | fixed    | review: Save plate by mouse sent the old plate; focus lost after a request (worker miss, caught by review) |
| 4   | opus  | visual | V visual pass on the wired result | 24 min    | accurate | reframed close shots, contrast, buy stamp, room atmosphere; found its own canvas-home bug                  |
| 5   | opus  | review | R merged range                    | 9 min     | accurate | 1/2/13, all confirmed                                                                                      |
| 6   | opus  | impl   | review fix round, 15 items        | 14 min    | clean    | three fixes shown by live mutation only                                                                    |
| 7   | haiku | docs   | D docs                            | 4 min     | clean    | 4 looks-wrong lines, none blocking                                                                         |
