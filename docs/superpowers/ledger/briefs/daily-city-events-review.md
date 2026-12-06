# Review — daily city events, `d292307..70e6b41`

Reviewer: R (read-only). Verified by reading unless marked. One throwaway run: `$TMPDIR/dcer/sealed.ts` (tsx, sandbox off) picked 25 London days and 20 days of each district (sampled weekly from 2027-01-01) and counted day-city spawn points inside a sealed shut stretch (between the two ends, within the blockade half-width of the stretch's centre line). Result: 0 of 98 London and 109 district shut events.

## Findings

### S2-1 Minimap end bars are drawn on the wrong canvas

`client/src/ui/minimap.ts:155-164` (`strokeEnds`), called from `paintCity` at `:150`.
`paintCity` paints onto a local off-screen `context` (`:115`). `strokeEnds` uses `this.context`, which is the visible minimap canvas. The bars land on the visible canvas once, in the constructor, and the first `draw()` covers them (`:74` fill, `:77` drawImage of `this.roads`). Result: for any shut event the red line shows, but the red bars at each end never show. No test covers the minimap.
Fix: pass the paint context (or `project` and `context`) into `strokeEnds`, or inline it in `paintCity`. Add a test that the cached roads canvas gets the end strokes (a stub 2D context that records calls).

### S2-2 A parked cab from yesterday is not resumed after a reload past midnight

`server/src/game/lobby.ts:21-23`, client `client/src/play/match.ts:313` (fetches events with no day, so it gets today), `server/src/game/world.test.ts:154` (codifies it).
Steps: a player is in a day-D world and reloads the page at 00:00:30 (crash, refresh, tab restore). The client fetches today's events (D+1) and says hello with D+1. The lobby only looks for parked cabs in D+1 worlds, so it opens or picks a D+1 world and starts a fresh cab. Meanwhile the D cab stays parked with its fare ticking until grace expires, and the same profile id is live in two worlds. The spec (§The day) says "a player returning to their parked cab still goes back to their own world". The ledger decision narrowed the lobby to the hello's day without dealing with this case. A socket reconnect without a reload is fine: the connector reuses the loaded day (`match.ts:458-464`).
Fix (recommended): in `Lobby.join`, look for a parked cab across all accepted days first. If it is in a world of another day, refuse with a reason that carries that day. The client then remounts the match with `setup.day` set to it, using the same path a party round already uses. Replace the test at `world.test.ts:154` with one that checks this.

### S3-1 After midnight, runtimes are built on live worker threads

`server/src/game/host/workerPool.ts:224-233` prewarms only when a worker starts. `runWorldWorker.ts:86-88` builds on `create`.
After UTC midnight, the first world of each city on each worker builds that day's runtime synchronously on the worker thread. Every world already on that worker stalls for the build (the ledger measured about 450 ms for London on the main thread; not measured on a worker). The in-process host has the same cost on the main thread (`cityStore.ts:63-68`). Before this change, builds happened only at boot. Each worker pays this once per city per day. Prewarming the new day when the day rolls over would keep it off the first joiner's path, but the stall itself comes with having per-day runtimes.
Fix: on rollover, send `prewarm` for the new day to every live worker (one timer to the next UTC midnight), so the stall lands at a known moment and not inside a join. Record the cost in the ledger.

### S3-2 Yesterday's runtime stays cached all day even when no world uses it

`server/src/cities/cityStore.ts:14,23-39`. `DayCache` keeps 2 days per city and drops the old one only when a third day arrives. Each world worker (and the in-process host) therefore holds a full runtime for yesterday for every prewarmed city, for the whole day. That doubles resident runtime memory. The spec says past-day runtimes are "dropped once no world uses them".
Fix: count references to each runtime held by worlds (release on world destroy), or evict a past day when its last world closes.

### S3-3 The renderer finds event ends by object identity

`client/src/render/cityView.ts:501-509`. `eventEnds` is a `Set` of the event's `ends` objects, matched against `city.props`. This works today only because `match.ts:332,372` and `dev/camera.ts:135,154` pass the same `events` array to both `applyCityEvents` and `CityView`. If anything ever gives `CityView` a deserialised copy of the events, each event end renders twice (once normally, once flipped by `outwardEnds`), and nothing would flag it.
Fix: render city blockades only from `city.props.slice(0, baseCount)`, or have `CityView` take the base props count, or skip props past the base length that are blockades. Then the result no longer depends on identity.

### S3-4 Three different definitions of "inside a shut stretch"

`shared/src/cityEvents.ts:386-388` (within 14 m of the path, for spawn removal), `server/src/game/roadNetwork.ts:115-121` (between the ends and within `roadWidth/2`, for traffic), and `client/src/render/eventLayout.ts:334-373` (`ShutZones`: seal width plus 2 m, for street life). They agree on shipped data (the sampled run above found no spawn inside a sealed stretch), but each one will drift independently.
Fix: move one `insideStretch(point, event, margin)` into `shared/src/cityEvents.ts` and use it in all three places.

### S3-5 Roadworks fence sits on the centre line that bots drive

`shared/src/cityEvents.ts:67,345-347`. Barriers sit 0.4 m off the centre line and have a 1 m radius (`physics.ts:187`), so they cover the centre line. Bot routes follow road centre lines (`roadGraph.ts:99-108`; the graph ignores smashables, `physics.ts:517-531`). Every bot routed down a roadworks street therefore ploughs through the fence, and in a busy world the roadworks will mostly be broken. The spec allows ploughing, so this is intended as a possibility, but probably not as the norm. Not checked in play.
Fix: offset the fence by at least the barrier radius (≥ 1.1 m), or check it in the visual pass.

### S3-6 Dead and test-only exports

- `client/src/render/eventLayout.ts:157` `stretchPolygon` and `:191` `bandPolygon` are used only by tests.
- `shared/src/cityEvents.ts:14,17`: `CITY_EVENT_KINDS` and `SHUT_EVENT_KINDS` are exported but used only inside the file.
- `eventLayout.ts:75-80` exports constants used only in that file or its test (`SQUARE_METRES_PER_FIGURE`, `PLACARD_SLOTS`, `PLACARD_COLOURS`, `LOOKS`, `SHUT_KEEPOUT_BEYOND`), as do `protestCapacity` and `roadworksSide`.
- `server/src/cities/cityStore.ts:14` `DAYS_PER_CITY`, `eventsHelper.ts:7,23` `PICK_TIMEOUT_MS` and `spawnEventsHelper`, and `smashables.ts:14` `SmashablePaint` are exported with no outside user.

Fix: delete the two polygon functions and their tests, and un-export the rest.

### S3-7 The client re-implements the server's day validation

`client/src/dev/cameraParams.ts:140-145` (`dayParam`) duplicates `server/src/cities/days.ts:26-30` (`isDayKey`).
Fix: move `isDayKey` to `shared/src/cityEvents.ts` next to `DAY_KEY_PATTERN`, and use it in both.

### S3-8 A failed pick is retried on every request, with no backoff

`server/src/cities/cityStore.ts:74-85` together with `memoised` (`:117-125`). If the pick fails for good (a bad city file, or a helper that always crashes), each HTTP request and each join spawns a new helper thread for about 1.5 s. Concurrency is bounded (one per city and day, at most 8), but an anonymous client can keep those threads busy indefinitely.
Fix: cache the failure for a short time (for example 30 s) before retrying.

### S3-9 Tests of constants and config

`client/src/render/smashables.test.ts` ("SMASHABLE_MODELS gives every smashable kind a loaded model"), the `protestCap` tests in `eventLayout.test.ts` (they assert the `FIGURE_CAPS` numbers), and `server/src/config.test.ts` (the `CITY_EVENTS_DAY` zod schema) test configuration, which the project rules say not to test.
Fix: drop them, or keep one `protestCap` test of the sharing logic (`perCity / protests`) with caps defined inside the test.

### S3-10 The dev page picks in the browser

`client/src/dev/camera.ts:135`. `pickCityEvents` uses `Math.sin`, `cos`, `atan2` and `hypot`, whose last bit the spec does not fix, and then rounds to 0.1 m and 0.001 rad. V8 in Node and V8 in Chrome agree. Firefox and Safari can land on the other side of a rounding step, a junction cut-off or a seal probe, and then the dev page shows a different city than the server for the same day. Not verified on those browsers. The game client never picks, so this affects dev only.
Fix: note that the dev page is Chrome-only, or have it fetch `/api/cities/:id/events?day=` from a server started with `CITY_EVENTS_DAY` set.

## Answers

### 1. Midnight

- **Load at 23:59:50 UTC, hello at 00:00:05.** `fetchCityEvents` with no day returns the server's D (`public.ts:63-64`). The hello carries D (`main.ts:372`, `match.ts:463`). `isAcceptedDay(D, D+1)` is true (`days.ts:22`), and the lobby places the player in, or opens, a D world (`lobby.ts:21-26`). The runtime and events come from the same D cache entry. Fine.
- **Parked in yesterday's world, then reconnects.** Fine for a socket reconnect, because the connector closure keeps day D (`match.ts:458-464`). After a page reload the player is not resumed: see S2-2.
- **Party round opens before midnight and ends after.** The day is fixed at round open (`party.ts:342`) and carried in `roundStart` (`:378-386`) and in `partyState.day` (`:663`). The client fetches `?day=D` (`main.ts:295`, `match.ts:313`), which is accepted as yesterday. The next round takes the new day, and `PartyFlow.mount` remounts when the day changes (`partyFlow.ts:168`). Fine.
- **Worker prewarmed for yesterday gets a `create` for today.** The worker builds a separate cache key from the events in the `create` (`runWorldWorker.ts:86-88`, `cityStore.ts:63-68`). It is correct but stalls the worker (S3-1).
- **Can a client end up in a world whose props differ from its city?** No. `onWelcome` exits when `welcome.day` differs from the loaded day (`match.ts:585-589`). The same day gives the same events from one main-thread cache (`cityStore.ts:74-85`), which both the HTTP route and the worlds use (`workerPool.ts:166`, `app.ts:121`).

### 2. Prop indices

The index space is identical everywhere. Every path applies `applyCityEvents` (`cityEvents.ts:376-390`) to the base JSON with the same events in the same order: base props, then shut ends, then all obstacles.

- Client: `match.ts:332`.
- In-process host: `simulation.ts:125` via `cityStore.ts:65`.
- Worker: events in `create`/`prewarm` (`workerPool.ts:166,229`, `runWorldWorker.ts:34,87`).
- Party: same `createWorld` path (`app.ts:133`).
- Resumed session: same world and the same `brokenProps` (`world.ts:107`).

Events cross by structured clone (to workers) and by JSON (to clients). Both are exact for these number and string fields. If the pick fails on either side, both sides fail: the route returns 503 (`public.ts:69`), and the world is lost as unavailable (`remoteWorld.ts:215-222`) or the join is refused (`inProcessHost.ts:25`). There is no path where one side succeeds with different events. Eviction cannot split them inside the accepted two days, because `DAYS_PER_CITY` is 2 and only today and yesterday are accepted.

### 3. Pick failure

- **Helper crash, timeout or exit.** The promise rejects (`eventsHelper.ts:44-64`) and `dayEvents` catches it and returns null (`cityStore.ts:78-83`). Nothing is cached, because `memoised` drops null (`:123`).
- **Public join.** In-process: `hasCity` is false and the join is refused. Worker pool: `hasCity` only loads the file (`workerPool.ts:147`), then `RemoteWorld` is lost as unavailable and the lobby drops it via `onLost`.
- **Party.** `createWorld` returns null when the world is not ready (`app.ts:134-135`), and the existing round-failure path handles it.
- **HTTP route.** Returns 503.
- **Missing city file.** `load` returns null before any helper starts (`cityStore.ts:76-77`).
- **Shutdown.** `cities.close()` aborts, which terminates in-flight helpers (`app.ts:144`, `eventsHelper.ts:44-60`). Worker-side `CityStore`s never spawn helpers (`runWorldWorker.ts:151-157`).
- **Unhandled rejections.** None found: the `prewarm` `.then` and the `RemoteWorld` `.then` both handle the cases they can receive (`events()` never rejects).
- **Retries.** A failure that keeps happening is retried on every request: S3-8.

### 4. Trust boundary

- `hello.day` is checked against the regex (`protocol.ts:87`) and then `isAcceptedDay` (`gameSocket.ts:169`).
- The HTTP `day` is checked with `isDayKey` and `isAcceptedDay` (`public.ts:62-67`).
- Only two days per city can be picked or cached, for 4 cities, so at most 8 cache entries and at most 8 concurrent helpers (one per key, shared promise). Memory is bounded.
- The only unbounded thing is repeated helper spawns while a pick keeps failing (S3-8).
- Party hellos cannot carry a day (`protocol.ts:94`).

### 5. Sealing

- **Spawns, customers, parcels, shift starts and resets** all read `data.spawnPoints` of the day city:
  - `customers.ts:139`
  - `simulation.ts:268,273` (parcels, shift spawns)
  - `simulation.ts:765,1182-1193` (`nearestSpawnPoint` reset)
- **Spawn points.** Points within 14 m of a shut path are removed. The sampled run found no remaining spawn point inside a sealed stretch.
- **Coins and drop-offs** avoid points within 15 m of a blockade (`coins.ts:101`, `dropoff.ts:86`). Every point inside a stretch of at most 28 m is within 14 m of an end, so they stay out.
- **Bots.** The graph drops edges that cross the ends (`roadGraph.ts:104`), and `keepLargestComponent` drops the isolated inside, so bot routes cannot enter.
- **Traffic.** Lanes are cut at shut ends (as props) and at roadworks ends (`simulation.ts:137-139`), and lanes with a point inside any stretch are dropped (`roadNetwork.ts:210-213`).
- **Customers spawned before the stretch existed** cannot happen: the world is built with its day.
- **Roadworks.** Smashables do not block the graph (`physics.ts:517-531`, walls only), so bots and fare routes still pass (test `cityRuntime.test.ts` "keeps the route"). They plough the fence, though: S3-5.

### 6. Determinism

- **Inputs.** Seeded `mulberry32` from an FNV hash of `id:day` (`cityEvents.ts:113,392-398`). No locale use, no `Date` inside the picker, and Map, Set and Array iteration is in insertion order. Numeric sorts use a comparator (`:441`).
- **Node.** The main thread, helper and worker are all Node V8 with the same code, so they give identical results.
- **Browser.** Chrome matches. Other engines are at risk: S3-10.
- **Round trip.** JSON keeps every field `applyCityEvents` and the renderer read (`street: null` survives, and there are no optional fields).
- **Object identity.** It holds today, because the match passes the same fetched `events` to `applyCityEvents` and to `CityView` (`match.ts:332,372`). It is fragile: S3-3.

### 7. Client lifetime

No leak found. Everything that needs disposing is disposed:

- The two new materials (`painted`, `atlased`) are pushed to `owned` (`cityView.ts:436-442`).
- The ground decal material and the dressing geometries go through `add`, which also pushes to `owned` (`:516-545`).
- `Smashables.dispose` frees its geometries (`smashables.ts:94-97`). `SolidKit` cache geometries are freed by `kit.dispose()` (`eventDressing.ts:90`), and merged parts are disposed (`:97`).
- `ShutZones` and the minimap hold no GPU resources.
- A party's next round disposes the whole `Match`.

### 8. Dead code and leftovers

- Unused and test-only exports: S3-6.
- Duplicated validation: S3-7.
- No code comments were added in the range.
- No stubs, aliases or uncalled options were found. `CityStore`'s `pick` parameter is used by the worker (`refusePick`) and by tests.

### 9. Tests

Spec behaviour with no test:

- The client builds navigation from the day city (no test that `Match` applies the events, or exits on a mismatched welcome day, `match.ts:584-589`).
- The minimap end marks (S2-1 would have been caught).
- A parked cab resumed across midnight. The current test asserts the opposite (S2-2).
- The worker pool sends `prewarm` for a new day after rollover (the feature does not exist yet, S3-1).

Tests that would still pass with the feature removed, or that only test constants: S3-9. Also `cityEvents.test.ts` "dayKey uses the UTC date", which tests `Date#toISOString`.
