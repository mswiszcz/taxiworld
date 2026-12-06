# Brief M1: merge `main` into the passenger-types branch

## Workspace

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/pt-merge`, branch `pt-merge`, base SHA `9be69e3709774a75af286c620fc719b951ee42e3`.
- Your workspace is that worktree. Stay there even if a system note names another directory. Use absolute paths.
- First confirm `git log -1 --format=%H` shows the base SHA.

## Task

Run `git merge --no-edit d1f2f4a6598064c0ed1fd9b45bd9c07889c15665` (current `main`, 83 commits, mostly the "Driving School" feature and a client refactor of `client/src/play/match.ts`). It conflicts in 11 files, about 18 hunks:

`client/src/play/match.ts` (3), `docs/architecture/Client.md` (2), `docs/architecture/Protocol.md`, `docs/architecture/Server.md`, `docs/art/UI and VFX.md`, `docs/gdd/Game Design Document.md`, `server/src/game/bots.test.ts` (5), `server/src/game/bots.ts`, `server/src/game/simulation.test.ts`, `server/src/game/simulation.ts`, `shared/src/index.ts`.

Resolve every conflict so that BOTH features are whole, then find the semantic conflicts git did not flag.

## Read first

- `docs/superpowers/specs/2026-12-06-passenger-types-design.md`: what our side adds (seven passenger kinds). This is the contract for our side.
- `git diff 82e5e27 9be69e3 -- <file>` for each conflicted file: exactly what our side changed.
- `git diff 82e5e27 d1f2f4a -- <file>` for each conflicted file: exactly what main changed. (`82e5e27` is the merge base.)
- `git log --oneline 82e5e27..d1f2f4a -- <file>` when main's intent is unclear.

## What our side changed (keep all of it)

- `shared/src/passengers.ts` (new) exported from `shared/src/index.ts`; `shared/src/protocol.ts`: `CustomerView.passenger/stops`, 5-or-7 `CustomerTuple`, `CarView.vip`, `CAR_FLAGS.vip = 32`, `SelfState.fare.passenger/bonus/stopsLeft`, wider `pickup`/`dropoff` events, new `scare` and `sight` events.
- Server: `server/src/game/fares.ts` (new), `customers.ts`, `simulation.ts` (`observePassenger`, `payFareTip`, `touchedTraffic`, `legTime`, group continuation in `tryDropoff`, `vip` in the car view), `poaching.ts` (`carriesVip`), `bots.ts` (drop-off goal carries `destinationIndex`), `snapshots.ts` (`scare`/`sight` go to the owner only), `server/src/test/fixtures.ts` (`regularCustomers(sim)`).
- Client: `play/match.ts` handles `scare`, `sight` and the wider `dropoff` (`dropoffFollowUp`, `alight(net, stays)` with `STAYING_JUMPER_ID_OFFSET`, explicit `vip: cab.vip` on remote poses), `play/presentation.ts` no longer has `fareTips` and `show.shift` takes `(onShift, time)` — two arguments, no tips argument. `game/passengerCopy.ts`, `game/presentation.ts` (`fareQuote(from, to, passenger)`, one-argument `dropoffBreakdown`), `ui/hud.ts`, `ui/callouts.ts`, `render/passengerEmblems.ts`, `render/worldView.ts`, `render/passengers.ts` (`Riders.peek`).

## Rules

1. Never drop a line from either side to make a conflict go away. If main moved code that our side edited (for example main extracted the own cab into an `ownCab` object in `match.ts`), re-apply our edit at the new location.
2. In `match.ts`, main's side of one hunk calls `this.show?.shift(snapshot.self.onShift, snapshot.self.fare?.tips, this.time)`. Our side removed the tips argument on purpose (tips are now shown through fare events). Check `client/src/play/presentation.ts` after the merge: keep our two-argument signature and make every caller match, unless main added a NEW use of the tips value that still needs it; in that case stop and say so in the report.
3. Semantic conflicts to hunt after the textual ones (git will not flag these):
   - any code new on main that builds a `CustomerView`, `CustomerTuple`, `CarView`, `SelfState.fare`, or a `pickup`/`dropoff` event (Driving School, new test fixtures, bots, replay or demo code) must supply the new fields. Use `passenger: "regular"`, `stops: 1`, `vip: false`, `bonus: 0`, `stopsLeft: 0`, `tips: <the tips paid>`, `next: null` where main's code has no passenger kinds of its own. Do not add kinds to Driving School.
   - any code new on main that calls `fareQuote`, `dropoffBreakdown`, `fareTips`, `show.shift`, `alight`, or reads `collide()` results must match our signatures.
   - any test new on main that assumes every customer is a plain one (pay, timer, steal threshold) must use `regularCustomers(sim)` from `server/src/test/fixtures.ts` or seed so the kind is `regular`; do not weaken its assertions.
   - `CAR_FLAGS`: if main also added a flag, make sure no two flags share a bit.
4. Docs conflicts: keep both sides' text. Our side added a "Passenger types" section or paragraph in each file; main added Driving School text. Do not create duplicate headings.
5. No new behaviour. No refactors. No comments explaining why. This is a merge only.
6. If a conflict cannot be resolved without a design decision, stop and list it under Open questions rather than guessing.

## Pitfalls

- Never symlink `node_modules`; it is already cloned into the worktree.
- Prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`.
- Never put a dotenv file name in a command. Never read or print secret files or env output.
- Run every check in the FOREGROUND wrapped in `timeout`. Never end your turn waiting for a background run.
- `git merge` and `git commit` in this worktree need the sandbox off. If a hook aborts the commit, re-add and commit again. Never amend, never set core.hooksPath, never `git reset --hard`, never `git stash`.
- Do not start a dev server or a browser.
- The heavy London client tests (`riverBank.test.ts`, `check.london.*.test.ts`) can time out when the machine is busy; if only those fail, rerun those files alone once and report both results.
- Every search, loop and retry has an explicit bound.
- Use your own session's Co-Authored-By line. Do not push.

## Done check

From the worktree root, foreground:

```
timeout 900 npm run typecheck
timeout 900 npm run lint
timeout 1500 npx vitest run --project shared
timeout 1500 npx vitest run --project server
timeout 1500 npx vitest run --project client
```

(Check `vitest.config.ts` / the workspace file for the real project names if one of these is not found.) Zero errors and zero warnings. Fix until it passes, at most 3 attempts per failure; then report what is still red with its output. Finish the merge as ONE merge commit; follow-up fixes for semantic conflicts may be in the merge commit or in one commit after it.

## Report

Your final reply is the report, under 3,000 characters. Commit BEFORE reporting.

```
SHA: <full sha>
Checks: <command> → <result>, one line each
Textual conflicts: <file → one line on how it was resolved>
Semantic conflicts found: <file:line → what was fixed> | none
show.shift: <kept two-argument | other, why>
Pitfalls: <each pitfall line: ok / n/a / fixed>
Open questions: <none | list>
```
