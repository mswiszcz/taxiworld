---
title: Showroom home — ledger
tags:
  - ledger
status: done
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

| #   | Tier  | Task                                              | Status                       |
| --- | ----- | ------------------------------------------------- | ---------------------------- |
| H1  | opus  | home level, cab strip, merged screen, visual pass | merged                       |
| C1  | opus  | cartoon workshop room, Codex texture pack         | merged (squash dcd9197b)     |
| R   | opus  | review of 764c7bcc..af608cf6                      | done: 1 S2, 12 S3, all fixed |
| D   | haiku | docs                                              | merged                       |

Gate green on `7726d03a` (install, test, typecheck, lint).

## Worker runs

| #   | Tier  | Kind   | Task                                      | Outcome  | Notes                                                                                                       |
| --- | ----- | ------ | ----------------------------------------- | -------- | ----------------------------------------------------------------------------------------------------------- |
| 1   | opus  | impl   | H1                                        | fixed    | stalled 40 min waiting on a background done check; review S2: Enter on Back acted on the item (worker miss) |
| 2   | opus  | impl   | C1                                        | clean    | 4 Codex requests, first roll each; three WIP commits, squashed at merge                                     |
| 3   | opus  | impl   | H1 round 2: merge room, contrast, framing | clean    |                                                                                                             |
| 4   | opus  | review | R                                         | accurate | read-only, no browser                                                                                       |
| 5   | opus  | impl   | H1 round 3: 15 fixes                      | clean    |                                                                                                             |
| 6   | haiku | docs   | D                                         | clean    | found the dim-room fallback and dead sky helpers; one wrong claim (Drive width on phone)                    |
| 7   | opus  | impl   | H1 round 4: fallback, dead code           | clean    | docs still named the deleted module: lead fixed                                                             |
