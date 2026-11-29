# R — final review of private parties

Review the merged range `bc3578d..633b36028a2e9cf94f1f2c1ea7f6eb2951ad8740` on branch `feat/parties`, in the read-only checkout `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/parties`. Do not edit, commit or run anything that writes in the repo. Tests may be run (`npm_config_cache=$TMPDIR/npm-cache npx vitest run ...`).

## What it is

Private party games for Taxiworld (an arcade taxi .io game). A host creates a party, friends join by code or link, and they play synchronised rounds on district maps; the winner is decided by total £. Spec: `docs/superpowers/specs/2026-11-26-private-parties-design.md`. Contract: `docs/superpowers/ledger/contract-parties.md`. Project rules: `CLAUDE.md`. The game design anti-goals are in `docs/gdd/Game Design Document.md`.

Known and out of scope: a pending fix round on the party server for the host's reconnect grace starting at creation, a missing rate limit on `GET /api/parties/:code`, and a duplicated socket test helper. Two latent mapgen bugs are already noted.

## What to look for, in order

1. Architecture: does the design hold, server-authoritative, with the public .io path unchanged?
2. Correctness: state-machine holes in `server/src/game/party.ts`; async races between socket events, timers, round end and Redis writes; disconnect/reconnect mid-countdown, mid-round, during the interlude; the host leaving at each phase; kicked or locked edge cases; double `startParty`; resource leaks (worlds, timers, intervals, client scenes per round).
3. Security and abuse: anything that lets a client act as host, join a locked party, avoid a kick, spoof another player, farm Cab Coins (spec "anti-goals": parties must not be a farm), or pollute public boards; trust of client input at every new entry point; Redis key or record injection.
4. Client: the round switch dispose/load order, never sending `startShift` in a party, fatal errors stopping reconnects, and logic leaking into view files.
5. Tests: do they test behaviour through real entry points? Anything important untested?

## Output

Write the report to the file named in your prompt. For each finding give severity (S1 = broken or exploitable, S2 = a real bug in a reachable case, S3 = minor), `path:line`, the concrete failure scenario, and a suggested fix. Reply with the file path and one line per finding.
