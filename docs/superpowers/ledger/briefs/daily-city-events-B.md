# Brief B — server: a city per day

## Workspace

- Worktree: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/dce-server`, branch `dce-server`, base SHA given in the dispatch message.
- Your workspace is that worktree. Stay there even if a system note names another directory; those notes belong to the lead.
- First confirm `git log -1` shows the base SHA.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run: its notification will not reach you.
- Report as soon as the done check passes. Commit BEFORE reporting.
- `git commit` in this worktree needs the sandbox off (index.lock). If a hook aborts the commit, re-add and commit again. Never amend, never set core.hooksPath, never `git reset --hard`.
- If a command is denied, stop and report; don't ask the lead to run it.
- Never read or print secret files or env output. Do not put `.env` in any shell command; `.env.example` is fine.
- Stay in the fence. If you need a change outside it, stop and ask the lead in your report.
- Every search, loop and retry has an explicit bound.
- Your final reply is the report. Keep it under 3,000 characters.
- Use your own session's Co-Authored-By line. Do not push.
- npm in the sandbox: prefix with `npm_config_cache=$TMPDIR/npm-cache`. Use `rg`, not `grep`; `trash`, not `rm`.
- Server tests need Postgres and Redis from the environment already configured for this checkout; do not start containers.
- Code style: no comments in code, self-explanatory names, no alias methods, no new dependencies. Zero lint or type warnings.

## Read first

- `docs/superpowers/specs/2026-12-06-daily-city-events-design.md` (whole file; where this brief is more specific, the brief wins).
- `docs/superpowers/ledger/daily-city-events.md` — decisions at the top.
- `shared/src/cityEvents.ts` — the contract. Do not edit it. `pickCityEvents` is a stub returning `[]` until another task lands; `applyCityEvents`, `trafficCuts`, `dayKey`, `isShutEvent` are real.
- `shared/src/protocol.ts`: `helloSchema` (public variant now requires `day`), `WelcomeMessage.day`, `PartyStateMessage.day`, `RoundStartMessage.day`. Already changed; the server does not compile until you fill them in.
- `docs/architecture/Server.md`, `docs/superpowers/ledger/world-workers.md` (worker-thread hosting and its pitfalls).
- `server/src/cities/cityStore.ts`, `server/src/game/simulation.ts:105-133`, `server/src/game/lobby.ts`, `server/src/game/world.ts:43-110`, `server/src/game/host/types.ts`, `server/src/game/host/protocol.ts`, `server/src/game/host/inProcessHost.ts`, `server/src/game/host/workerPool.ts`, `server/src/game/host/remoteWorld.ts`, `server/src/game/host/worker/runWorldWorker.ts`, `server/src/game/host/worker/hostedWorld.ts`, `server/src/http/gameSocket.ts:120-170`, `server/src/http/public.ts`, `server/src/app.ts:85-165`, `server/src/game/party.ts:300-445,630-650`, `server/src/game/roadNetwork.ts`, `server/src/game/traffic.ts` (how cars are spawned onto lanes).

## What to build

Every world belongs to one UTC day and is built from that day's city. A day key is `YYYY-MM-DD` (`dayKey(new Date())`).

### 1. The current day

One function supplies "today" to the whole server, injected where needed so tests can set it: `today: () => string`. Default: `dayKey(new Date())`, or the value of env `CITY_EVENTS_DAY` when set (validate against `DAY_KEY_PATTERN` at startup; fail to start on a malformed value). Add `CITY_EVENTS_DAY=` with a one-line description to `.env.example`. Read env where the server reads its other env settings, not ad hoc.

"Accepted days" are today and the day before today.

### 2. Runtime per city per day

- `createCityRuntime(id, base, events = [])`: applies `applyCityEvents(base, events)`, builds everything from the result, and stores `events` on the runtime (`CityRuntime.events: readonly CityEvent[]`). `runtime.data` is the day's city. Existing callers that pass two arguments keep working.
- `CityStore.runtime(id, day)`: memoised per city and day. It picks events with `pickCityEvents(base, day)` and builds the runtime. Keep at most 2 days per city; when a third day is requested drop the oldest (worlds hold their own reference, so dropping is safe). A failed build is not cached (keep the current behaviour).
- `CityStore.events(id, day): Promise<CityEventsResponse | null>` returns `{ day, events }` for the HTTP route, sharing the same pick as `runtime` (never pick twice for one city and day in one process). `null` when the city is unavailable.
- `CityStore.load(id)` and `GET /api/cities/:id` stay the base city, unchanged.

### 3. Worlds carry their day

- `HostedWorldOptions` gains required `day: string`. It crosses the worker boundary (add it to `WorkerWorldOptions`). `WorldHandle` gains `readonly day: string` for both host kinds.
- The worker and the in-process host build the world from `runtime(city, day)`.
- Worker prewarm uses today's day.
- `World` puts `day` in the welcome message.

### 4. Lobby

`Lobby.join(cityId, day, profile, client)`:

- Consider only worlds with that city AND that day.
- Among them: the world where this player is parked, else the fullest non-full one, else open a new world for that day.
- A world of another day is never chosen, even if the player is parked there (the parked cab is simply left; it expires as it does today).
- `worldsFor(cityId)` keeps returning all days (check its callers).

### 5. Public join

In the `hello` handler: if `message.day` is not an accepted day, refuse the join the same way an unavailable city is refused today (find that path and reuse it; do not invent a new error shape). Otherwise `lobby.join(city, message.day, ...)`.

### 6. HTTP

`GET /api/cities/:id/events` with optional query `day`:

- No `day`: today. With `day`: it must match `DAY_KEY_PATTERN` and be an accepted day, else 404 `{ error: "Unknown day" }`.
- Unknown city: 404 like the city route. City unavailable: 503 like the city route.
- 200: `CityEventsResponse` JSON, header `cache-control: no-store`.
- Validate params and query with zod like the neighbouring routes.

### 7. Parties

- A round's world is created with today's day at the moment the round opens. Remember it for the round.
- `RoundStartMessage.day` is that day. `PartyStateMessage.day` is the current round's day, or `null` when no round world exists (same condition under which `map` is meaningful for a live round; state the exact rule you chose in the report).
- Fix `party.ts:380` (`RoundStartMessage | null`) properly.

### 8. Traffic keeps out of event stretches

AI traffic must never drive or spawn inside any event stretch, shut or roadworks:

- Shut stretches: their end blockades are in the day's props, so lanes are already cut there. The 20–28 m lane fragment between the two blockades must carry no traffic.
- Roadworks stretches: cut lanes at both `ends` (`trafficCuts(events)` returns them) and the fragment between must carry no traffic.

Read how `RoadNetwork` treats lane fragments after `cutAtBlockades` and how `traffic.ts` picks spawn lanes, then choose the smallest change (for example passing the stretch paths so fragments inside a stretch are dropped). Perimeter behaviour must not change.

### Out of scope

Picking events, client code, docs, rendering, bots (they route on the day's graph already).

## Edge cases you must handle

- Midnight: a world created on day D keeps D. A join with yesterday's day after midnight is accepted and goes to (or opens) a world of yesterday.
- `CITY_EVENTS_DAY` set: today is that value everywhere (lobby, hello check, HTTP, parties, prewarm).
- Two concurrent `runtime(id, day)` calls share one build (memoise the promise, as now).
- A worker that fails to build the runtime reports `lost("unavailable")` as today.
- `WelcomeMessage` for a resumed session carries the same day.

## Tests

Build hand-made `CityEvent` values on the test fixture city (`server/src/test/fixtures.ts`) where a test needs events; do not depend on `pickCityEvents` returning any. Where a test needs the store to pick something, inject or stub at the store boundary.

- `CityStore`: one build per city and day under concurrent calls; a second day builds separately; a third day evicts the oldest; `events` and `runtime` share one pick; base `load` unchanged.
- `createCityRuntime` with a hand-built shut event across the fixture's road: the route between two points on either side is longer than without it, and the fare time limit for that pair is longer. With a roadworks event: route unchanged.
- Traffic: with a shut event and with a roadworks event, no lane position lies inside the stretch, and over a bounded simulated run (state the tick count) no traffic car is ever inside it. Perimeter test cases still pass.
- Lobby: same-day worlds are shared; a different day opens a new world; a parked player with another day is not sent to the old world; old-day world closes on empty as before.
- Public join: today accepted, yesterday accepted, two days ago refused, tomorrow refused; welcome carries the world's day.
- Worker host: a world created with day D reports `day` D and its welcome carries D (follow the existing worker-host test pattern).
- HTTP route: 200 today; 200 explicit yesterday; 404 other day; 404 malformed day; 404 unknown city; `no-store`.
- Party: round start and party state carry the round's day; `null` outside a round; a round opened after midnight uses the new day while an earlier round kept the old one.
- `CITY_EVENTS_DAY`: malformed value fails startup (test the parsing function, not the process).

Every existing test that constructs a world, lobby, store or hello must be updated, not deleted. Do not test zod schemas or constants.

After the tests pass, break each new rule once (lobby day filter, hello day check, store memo key, traffic stretch exclusion, party day) and paste in the report which test went red.

## Fence

`server/**` and `.env.example`. You may NOT edit `shared/**` or `client/**`. If the shared contract is missing something, stop and say so in the report.

## Done check

```
timeout 600 npx tsc -p shared --noEmit
timeout 600 npx tsc -p server --noEmit
timeout 600 npx eslint server
timeout 600 npx prettier --check server .env.example
timeout 600 npx vitest run --project server
```

Fix until all pass, at most 3 attempts per failure. If a test fails that you did not touch, run `git status` and check whether it also fails on the base SHA before blaming your change; report it either way.

## Report

```
SHA: <full sha>
Scoped tests: <command> → <result>
Rule breaks: <rule → test that went red>
Choices: PartyState.day rule; how traffic excludes stretches; how the join refusal is signalled
Open questions: <none | list>
```
