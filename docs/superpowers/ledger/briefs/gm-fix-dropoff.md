# gm-fix-dropoff — review fixes: drop-offs and fare timer

Read `docs/superpowers/ledger/briefs/gm-common.md` first and follow it. Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/gm-fix-dropoff` (branch `gm-fix-dropoff`, base SHA in your prompt). No browser needed.

Review: `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/gm/review.md` — read findings F1, F2, F3, F4, F6 (Game Rules parts), F8 (server parts), F9 (dropoff part), F10, F11.

## Fixes

1. **F1 Far drop-offs.** A landmark whose best drop-off is more than `MAX_DROPOFF_MOVE` = 60 m from the landmark, or whose straight line landmark→drop-off crosses deep water (`CollisionWorld` deep-water rule from `shared/src/physics.ts`), has **no drop-off**: `dropoffPoints` returns `null` for it, and that landmark is never chosen as a fare destination (`server/src/game/customers.ts` filters it out of every stop's destinations). Report per city how many landmarks are dropped and which. The real-city test asserts every non-null drop-off is ≤ 60 m from its landmark and does not cross deep water, and that every city keeps ≥ 30 destinations (stop and ask if not).
2. **F2 Blockades.** A drop-off point must also be clear of blockades and the perimeter hoarding by the same clearance (use the existing blockade/perimeter helpers physics uses). Test with a landmark beside a blockade.
3. **F3** `shared/src/dropoff.test.ts` must not import `node:fs` (shared has no node types). Move the real-city part into a server test (server has node types) or load the cities the way other shared tests do; `tsc -p shared --noEmit` must pass.
4. **F4 One world, one graph.** `dropoffPoints` takes the already-built `CollisionWorld` and `RoadGraph` instead of building its own: server passes the ones `createCityRuntime` already builds (no second graph); the client call in `client/src/play/match.ts` (only that call site and its imports; another worker edits other parts of `match.ts`) passes the world and graph the client already has; if the client has no `RoadGraph` with the same blocked-test, build one there once and say so. Measure first-load time before/after on London and Covent Garden (server and client paths) and report.
5. **F11** The snap fallback must pass the same clearance test, else the landmark has no drop-off (rule 1).
6. **F9 (dropoff part)** Reuse an existing segment-distance helper from shared instead of a private copy, if one exists with the same meaning.
7. **F10** Fare-time cache: key by `stopIndex × landmarks.length + destinationIndex` (numbers), not float strings; poached customers keep their carried limit as today. Keep `fareTimeLimit` behaviour identical.
8. **F8 (server)** `server/src/game/simulation.test.ts` helpers (`deliver()` and the case near line 195) deliver at the drop-off point. Make the bot fare-timer test fail if the timer were ~0.5× (e.g. assert the bot finishes with "speedy" on most fares, not just "not failed"); verify by mutation.
9. **F6 (Game Rules)** `docs/architecture/Game Rules.md` §Fare timer, §Customers, §Dropoff: describe the drop-off point, excluded landmarks and route-based timer exactly as the code now does.

## Fence

`shared/src/dropoff.ts`, `shared/src/dropoff.test.ts`, `shared/src/index.ts`, `server/src/game/**`, `server/src/test/**`, `server/src/**/*.test.ts` (new real-city test), the `dropoffPoints` call site + imports in `client/src/play/match.ts`, `docs/architecture/Game Rules.md`. Not `shared/data/**`, `tools/**` (another worker regenerates data), not other client files.

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/gm-fix-dropoff
timeout 600 ./node_modules/.bin/tsc -p shared --noEmit
timeout 600 ./node_modules/.bin/tsc -p server --noEmit
timeout 600 ./node_modules/.bin/tsc -p client --noEmit
timeout 600 ./node_modules/.bin/vitest run --project shared --project server
timeout 600 ./node_modules/.bin/eslint shared server client
timeout 600 ./node_modules/.bin/prettier --check shared server client docs
```

Report per gm-common, plus the excluded-landmark list and load timings.
