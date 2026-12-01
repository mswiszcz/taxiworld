# gm-faretime — a fare timer that gives enough time, plus 10 %

Read `docs/superpowers/ledger/briefs/gm-common.md` (in your worktree) first and follow it. Your worktree: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/gm-faretime` (branch `gm-faretime`, base `14c4d81c983c8628e704af6c189e78918bd0c52d`). No browser needed unless you want it (ports 3135/5235, session `gm-faretime`).

## Problem (user)

"Fix the calculation of time/distance so it properly gives enough time to player (with a little extra +10%)."

## Today

- `fareTimeLimit(distance) = distance / FARE_SPEED + FARE_GRACE_SECONDS` (`server/src/game/simulation.ts:184`, 8 m/s, 12 s), called at pickup (`simulation.ts:951`) with `customer.distance`.
- `customer.distance` is the **straight line** from stop to destination landmark (`server/src/game/customers.ts:~97`, `Math.hypot`). Cabs drive streets, so routes are longer and the timer runs short.
- Rules doc: `docs/architecture/Game Rules.md` §Fare timer; ratings use the fraction of time left (`rateFare`, speedy > 50 %, normal > 20 %).

## Decisions (lead)

1. The timer uses the **driving route length** from the pickup stop to the destination's drop-off point, from the server's road graph (find what bots use: `server/src/game/roadNetwork.ts`, `shared/src/roadGraph.ts` `route`/`path`). If no route exists, fall back to straight line × a detour factor you measure (median route/straight ratio over the city).
2. `fareTime = 1.10 × expectedDriveSeconds(route)`, where `expectedDriveSeconds` is what a competent driver in the **slowest cab** (`shared/src/roster.ts`, lowest `maxSpeed`) needs: route length / a calibrated average speed + a fixed overhead for pulling away, stopping at the destination and corners if your data shows it matters. Calibrate from evidence: run bots (same physics as players, `server/src/game/bots.ts`) on the slowest car over ≥ 200 seeded fares across all four city files (`shared/data/*.json`), record actual drive times vs route length, and fit so that `expectedDriveSeconds` ≥ the bot's actual time on ≥ 90 % of fares; then the 10 % is on top. Print the sample, fit and percentiles in your report. If bots are notably worse than a human (stuck, wall bumping), say so and use only clean runs.
3. Money (`FARE_BASE + distance × FARE_PER_METER`) and the customer tier colour keep using the straight-line `distance` (out of scope; report what changes if they moved to route length, don't change them).
4. Poached passengers keep their limit and remaining time as today.
5. Route lengths: compute per stop×destination once (lazily cached is fine); measure the cost on London and keep server tick time unaffected (report the numbers).

## Tests (behaviour)

- a destination whose road route is much longer than the straight line gets proportionally more time than the old formula;
- the limit is 10 % above the expected drive time (test through behaviour, e.g. a straight route of known length, not by pinning constants);
- no-route fallback uses the detour factor;
- a bot (slowest car) on a sample of seeded fares finishes inside the limit on ≥ 90 % (simulation-level test; keep it fast, a handful of fares on one city).
  After they pass, break each rule once and note which test went red.

## Fence

`server/src/game/customers.ts`, `customers.test.ts`, the `fareTimeLimit` function and its pickup call site in `server/src/game/simulation.ts` (nothing else in that file), `simulation.test.ts`, a new `server/src/game/fareTime.ts` (+ test), `server/src/test/**` helpers, `docs/architecture/Game Rules.md` §Fare timer only, `docs/gdd/Game Design Document.md` only where it states the fare timer formula. A parallel worker edits the splash/water code in `simulation.ts`, `shared/src/physics.ts`, `shared/src/constants.ts` and Game Rules elsewhere: stay out of those parts. Calibration scripts live in the scratchpad, not the repo.

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/gm-faretime
timeout 600 ./node_modules/.bin/tsc -p server --noEmit
timeout 600 ./node_modules/.bin/vitest run --project server
timeout 600 ./node_modules/.bin/eslint server
timeout 600 ./node_modules/.bin/prettier --check server docs
```

Report per gm-common, plus the calibration table (sample size, route/straight ratio, actual time percentiles, fitted formula, old vs new limit for 5 example fares).
