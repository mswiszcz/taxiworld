# Brief E — server: pick the day's events off the hot threads

## Workspace

- Worktree: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/dce-offthread`, branch `dce-offthread`, base SHA given in the dispatch message.
- Your workspace is that worktree. Stay there even if a system note names another directory; those notes belong to the lead.
- First confirm `git log -1` shows the base SHA.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run: its notification will not reach you.
- Report as soon as the done check passes. Commit BEFORE reporting.
- `git commit` in this worktree needs the sandbox off (index.lock). If a hook aborts the commit, re-add and commit again. Never amend, never set core.hooksPath, never `git reset --hard`.
- If a command is denied, stop and report; don't ask the lead to run it. Do not touch `.env.example` or any `.env` file.
- Stay in the fence. If you need a change outside it, stop and ask the lead in your report.
- Every search, loop and retry has an explicit bound.
- Your final reply is the report. Keep it under 2,500 characters (longer replies are cut off).
- Use your own session's Co-Authored-By line. Do not push.
- npm in the sandbox: prefix with `npm_config_cache=$TMPDIR/npm-cache`. Use `rg`, not `grep`; `trash` as its own Bash call, not `rm`. `tsx` needs the sandbox off.
- The machine is under heavy load from other sessions; timing-sensitive tests may flake. Re-run a failing file alone before concluding.
- Code style: no comments in code, self-explanatory names, no alias methods, no new dependencies. Zero lint or type warnings.

## The problem

Measured on this branch (CPU time, London): `pickCityEvents` takes 1,200–1,600 ms; `createCityRuntime` with events takes about 450 ms (the same as without events).

Today the pick runs synchronously in two places:

1. On the main thread, inside `CityStore.events` / `CityStore.runtime` (`server/src/cities/cityStore.ts`), reached from `GET /api/cities/:id/events` and from the in-process host. The main thread relays every player's socket; a 1.5 s block freezes everyone, once per city per day, right after midnight UTC.
2. In every world worker thread, inside its own `CityStore.runtime(city, day)` (`server/src/game/host/worker/runWorldWorker.ts`). A worker running yesterday's worlds stalls them for about 2 s when it builds the first world of the new day.

## What to build

The pick never runs on the main thread or on a world worker thread.

1. **Pick in a helper thread.** `CityStore`'s pick becomes asynchronous: it runs `pickCityEvents(city, day)` in a short-lived `node:worker_threads` Worker and resolves with the events. One helper per pick; it exits when done. Follow how the existing world worker entry is located and started (`server/src/game/host/workerPool.ts:57-65`, `server/src/game/host/worker/worldWorker.ts`) so it works under `tsx` in dev and in the production start the same way. The helper reads the city file itself from the city directory (send it the directory, city id and day; do not post the 1 MB city over the channel).
   - The existing memoisation stays: one pick per city and day per process, concurrent callers share it, a failed pick is not cached and is logged like today.
   - A helper that errors or exits without a result rejects that pick (resolve `null`, as a failed pick does today). Put a timeout on it: 30 s, then terminate the helper and fail the pick.
   - The injectable `pick` used by tests stays injectable, now as an async function.
2. **World workers receive events instead of picking.** The main-thread host resolves the day's events through its `CityStore` and sends them in the `create` message to the worker (`server/src/game/host/protocol.ts`, `remoteWorld.ts`, `workerPool.ts`). The worker builds the runtime from the events it was given, memoised per city and day as now, and never calls `pickCityEvents`. If the events cannot be resolved the world is lost as `unavailable`, as today when a city is missing.
   - Worker prewarm at startup: the main thread resolves today's events for the prewarm cities and passes them in the init message, or the prewarm is driven by a message after init. Choose the smaller change; a worker must not pick during prewarm either.
3. **Nothing else changes.** `GET /api/cities/:id/events`, the lobby, parties, the day rules and message shapes seen by clients stay exactly as they are.

## Edge cases

- Two worlds for the same city and day created at once: one pick, one runtime build per worker.
- The server is shutting down while a pick is in flight: the helper is terminated, no unhandled rejection, the process exits.
- `CITY_EVENTS_DAY` set: unchanged behaviour.
- In-process host (zero workers): it awaits the same asynchronous pick; the runtime build still happens on the main thread as it does today.

## Tests

- `CityStore`: the default pick does not call `pickCityEvents` on the calling thread (prove it with a real helper run on the fixture or a small shipped district, and assert the result deep-equals a direct `pickCityEvents` call); concurrent calls share one helper; a failing helper gives `null` and is retried on the next call; the timeout path terminates the helper (inject a short timeout).
- Worker host: a `create` carries the events and the worker builds from them without calling the picker (assert through an injected pick that throws if called, or the existing test seams); prewarm does not pick in the worker.
- Existing tests updated, not deleted.

After the tests pass, break each new rule once (helper result ignored, events not passed in `create`, timeout removed) and name in the report which test went red.

## Read first

`docs/architecture/Server.md`, `docs/superpowers/ledger/world-workers.md`, `server/src/cities/cityStore.ts`, `server/src/cities/cityStore.test.ts`, `server/src/game/host/*.ts`, `server/src/game/host/worker/*.ts`, `server/src/app.ts:85-165`, `shared/src/cityEvents.ts` (read only).

## Fence

`server/**`. Not `shared/**`, not `client/**`, not `.env.example`.

## Done check

```
timeout 600 npx tsc -p server --noEmit
timeout 600 npx eslint server
timeout 600 npx prettier --check server
timeout 600 npx vitest run --project server
```

Then measure and report: with a tiny script (not committed), time on the main thread how long the event loop is blocked while `store.events("london", day)` resolves for a fresh day (for example the largest gap between 10 ms `setInterval` ticks). Target: under 50 ms.

## Report

```
SHA: <full sha>
Scoped tests: <command> → <result>
Measured: main-thread block during a London pick (ms); helper wall time
Rule breaks: <rule → test that went red>
Choices: how the helper entry is resolved; how prewarm gets events
Open questions: <none | list>
```
