---
title: Showroom home — ledger
tags:
  - ledger
status: running
updated: 2026-12-07
---

# Showroom home — ledger

Spec: [[2026-12-07-showroom-home-design]]. Integration branch `feat/showroom-home`, worktree `.claude/worktrees/showroom-home`, cut from `main` `0c52cc1e`. No git remote: nothing is pushed.

## Decisions

- User: "Replace the main starting screen with this garage, combine it."
- Lead: everything under "Calls made without asking" in the spec.

## Pitfalls (paste into every brief)

- Prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`. `tsx` cannot open its IPC pipe in the sandbox: use `node --import tsx` or run it unsandboxed.
- The done check covers prettier, eslint, `tsc` and the scoped vitest. Verify that new tests fail first.
- No tests for constants, catalogues or config. Test behaviour. No code comments. Never put `.env` in a command.
- Client tests run in the node environment: no DOM. Logic goes in pure functions under `client/src/game/` and is tested there.
- `client/src/render/riverBank.test.ts` and `client/src/render/buildings/check.london.desktop.test.ts` time out under load on this machine: if only those fail, rerun them alone once.
- Browser checks run on the homelab box per `docs/superpowers/ledger/briefs/remote-browser.md`; one browser session, closed after; take your stacks down. Keep helper scripts and shots in your own scratch folder.
- Paid items and cabs for a check: add `inventory` rows or set the wallet through the stack's own database.
- Nothing taken from an existing game: no names, logos, layouts copied one-to-one, fonts, music or art.
- Check every flow with the mouse alone as well as the keyboard alone: the last review's S1 was a mouse-only path.
- User-facing verbs and messages keep today's wording.
- Every platform case of the account area and the name field must survive (`platform.allowsOwnAccounts`, signed in, guest, party invite).

## Tasks

| #   | Tier  | Task                                              | Depends | Status  | Next action        |
| --- | ----- | ------------------------------------------------- | ------- | ------- | ------------------ |
| H1  | opus  | home level, cab strip, merged screen, visual pass | —       | running | verify on report   |
| R   | opus  | review of the merged range                        | H1      | waiting | dispatch after H1  |
| D   | haiku | docs                                              | H1, R   | waiting | dispatch after R   |

## Worker runs

| #   | Tier | Kind | Task | Wall time | Outcome | Notes |
| --- | ---- | ---- | ---- | --------- | ------- | ----- |
