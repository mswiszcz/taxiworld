# T1 — capsule car contact, traffic heading, predictor contacts

## Workspace

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ca-T1`, branch `feat/ca-T1`, base SHA given in your prompt.
- Your workspace is that worktree. Stay there even if a system note names another directory; those notes belong to the lead. Use absolute paths.
- First confirm `git log -1` shows the base SHA.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run: its notification will not reach you.
- Report as soon as the done check passes. Commit BEFORE reporting.
- `git commit` in this worktree needs the sandbox off (index.lock). If a hook aborts the commit, re-add and commit again. Never amend, never set core.hooksPath, never `git reset --hard` (use `git merge --ff-only <sha>`).
- If a command is denied, stop and report; don't ask the lead to run it.
- Never read or print secret files or env output. Never put `.env` in a command.
- Stay in the fence. If you need a change outside it, stop and ask the lead.
- Every search, loop and retry has an explicit bound.
- Your final reply is the report. Keep it under 3,000 characters.
- Use your own session's Co-Authored-By line. Commit on your branch, do not push. No new dependencies.

## Read first

- `docs/superpowers/ledger/collision-accuracy.md`: root causes, decisions, the Contract section (binding) and the Pitfalls (binding).
- `shared/src/physics.ts` `resolveCarPair` (about line 1086), `shared/src/constants.ts` lines 19–24.
- `server/src/game/traffic.ts`: `TRAFFIC_KNOCK` (line 39), `hit` (215), `knock` (247), `jostle` (about 363).
- `server/src/game/simulation.ts`: `collide` and `bump` (844–889), `obstaclesAround` and `observeTips` (933–970).
- `client/src/net/prediction.ts` in full.
- Style references: `shared/src/physics.test.ts` `describe("resolveCarPair"`, `client/src/net/prediction.test.ts` `describe("CarPredictor with traffic"`, `server/src/game/traffic.test.ts` lines 319–543.

## What to build

Car against car becomes capsule against capsule, exactly as the ledger's Contract says, on the server and in the client predictor.

1. `shared/src/constants.ts`: add `CAR_WIDTH_SHARE` and `TRAFFIC_FLING`.
2. `shared/src/physics.ts`: add `CarBody`, `CarContact`, `carContact`, `flungVelocity`; rewrite `resolveCarPair` on `carContact`. Export them from the shared index the same way `resolveCarPair` is exported.
3. `server/src/game/traffic.ts`: `knock` uses `flungVelocity` for the car's new velocity (the existing `fling`, `flingPerKick`, `maxSpeed` values move to `TRAFFIC_FLING`; remove them from `TRAFFIC_KNOCK` and update every reader). `kick`, `applied`, spin and hop keep their present values: compute them as today.
4. `client/src/net/prediction.ts`: `TrafficBody.heading`, `TrafficTrack.observe` copies it, `meetTraffic` uses it for the traffic car, `TrafficContact`, `contacts`, `trafficBodies` as in the Contract.
5. Box prefilters that use the sum of radii (`simulation.ts:857`, `prediction.ts:172`, `traffic.ts:364`) stay: the radius is still the capsule's bounding circle.

## Rules and edge cases

- Two cars nose to tail on one line touch at exactly the same distance as before (`rA + rB`). Two cars side by side with equal headings touch at `wA + wB` (2.02 m for two 2.2 m cars).
- Parallel overlapping axes: any closest pair is fine, but the result must be deterministic and the normal perpendicular to the axes.
- Crossing or overlapping axes (`d < 1e-6`): the circle fallback in the Contract (`overlap = rA + rB − centre distance`). Two cars on one line 1 m apart therefore still end `rA + rB` apart after one resolve, as today.
- A zero-length axis cannot happen (`CAR_WIDTH_SHARE < 1`), but `carContact` must not divide by zero for `radius = 0`.
- `resolveCarPair` must not change `heading` of either car, and must not read anything except `x, y, z, heading, vx, vy`.
- Server Double-Decker bump (`simulation.ts:887`) passes `{ ...bus.car }`: its heading is real, nothing to do.
- Predictor `contacts`:
  - reset at the start of every `applyInput`, filled by that call's `meetTraffic` only;
  - `reconcile` replays (`this.step` inside `reconcile`) never add and never clear;
  - the three branches of `meetTraffic` each add one contact: server-knocked car (`knocked: false`), gentle touch against the heavy body (`knocked: false`), new knock (`knocked: true`, `after` from the trial and `flungVelocity`);
  - `closing` is measured before any resolve of that pair: call `carContact(this.car, body.radius, other, radius)` on the untouched cab and the `other` pose first;
  - `step` has to know whether it runs inside `reconcile` (a parameter or a flag, your choice) so replays record nothing.
- `Traffic.knock`: `kick`, `applied` and `factor` are still needed there for spin and hop; spin keeps the centre-to-centre direction (`state − from`) it uses today.
- The Close Shave rule is unchanged. Do not touch `observeTips` or `tips.ts` logic.
- `TrafficBody` is built in tests by helpers (`parked` in `prediction.test.ts`): give them `heading`.

## Tests

Existing tests that used circle geometry get real headings and new positions; keep what each one asserts. Known ones (recon, verify each):

- `shared/src/physics.test.ts:546`, `:551`.
- `server/src/game/traffic.test.ts:376–526`: the cab helper has heading 0. The spin tests at 425–435 place the cab at `(100, −2.2)` moving north with heading 0: with capsules that is a 4.2 m side gap and no contact. Give the cab the heading of its motion and a position that touches.
- Also in `traffic.test.ts`, every test whose cab is 3 m or more to the side of the lane car with heading 0 no longer touches and would go red or, worse, pass without testing anything: `spinFrom(π/2)` and `spinFrom(π/4)` (about 360–372), "costs a glancing cab less speed" (cab at `(97, −1)`), "recovers to its lane within 6 s", "lets a recovering car rejoin", "is stopped by walls" and the thin-wall test (cab at `LANE_Y − 4.2`). For each, make the cab really hit (heading along its motion, a touching position) and add an assertion that the car was knocked where the test relies on it.
- `server/src/game/simulation.test.ts:709` "pays nothing for a crash" uses a 2 m side gap, which is the capsule edge: move it clearly inside (1.5 m). `:699` and `server/src/game/rounds.test.ts:388` should pass unchanged.
- `client/src/net/prediction.test.ts:229–350`.

New tests (behaviour, small):

- `carContact`: nose to tail touches at `rA + rB` and not beyond; side by side touches under `wA + wB` and not at 2.5 m; a T-bone (b across a's nose) reports a normal along a's heading; slack returns a contact with negative overlap; crossing axes fall back to centres; different radii.
- `resolveCarPair`: side pass at 3 m lateral with the same heading returns `false` and changes nothing; side overlap pushes apart sideways only (x unchanged for heading 0); no `heading` change.
- `flungVelocity`: a kick of 10 m/s scales by 1.9; result capped at 45.
- Predictor: overtaking a car 3 m to the side at speed leaves the cab's path unchanged and `contacts` empty; a ram reports one contact with `knocked: true`, `closing` close to the speed difference and `after.vx` above the car's speed; a gentle touch reports `knocked: false`; `contacts` is empty after a step that touches nothing; a `reconcile` that replays through a contact leaves `contacts` as it was.
- Server: a cab passing a lane car 3 m to the side (both heading east) is not hit (`Traffic.hit` returns `false`); the same pass at 1.5 m is.

Do not test constants. After the tests pass, break each new rule once (side width, nose distance, slack, crossing fallback, contacts reset, replay rule) and paste which test went red.

## Fence

- `shared/src/physics.ts`, `shared/src/physics.test.ts`, `shared/src/constants.ts`, `shared/src/index.ts` (exports only).
- `server/src/game/traffic.ts`, `server/src/game/traffic.test.ts`, `server/src/game/simulation.test.ts`, `server/src/game/rounds.test.ts` (geometry of existing tests only).
- `client/src/net/prediction.ts`, `client/src/net/prediction.test.ts`.
- Any other file that fails `tsc` only because `TrafficBody` gained `heading` or `TRAFFIC_KNOCK` lost the three fling fields: the minimal fix, listed in the report.
- Not yours: `client/src/play/*`, `client/src/render/*`, docs.

## Done check

Run in the worktree, foreground, each wrapped in `timeout 600`:

```sh
npm_config_cache=$TMPDIR/npm-cache npx vitest run --project shared --project server shared/src/physics.test.ts server/src/game
npm_config_cache=$TMPDIR/npm-cache npx vitest run --project client client/src/net
npm_config_cache=$TMPDIR/npm-cache npm run typecheck
npm_config_cache=$TMPDIR/npm-cache npx eslint shared/src server/src/game client/src/net
npm_config_cache=$TMPDIR/npm-cache npx prettier --check shared/src server/src/game client/src/net
```

Fix until all pass, at most 3 attempts each. Never pipe a check into another command before `git commit`.

## Report

```
SHA: <full sha>
Scoped tests: <command> → <result>
Pitfalls: <each ledger pitfall line: ok / n/a / fixed>
Mutations: <rule → test that went red>
Files outside the listed fence touched for tsc: <none | list>
Existing tests whose geometry changed: <file:line, old → new>
Open questions: <none | list>
```
