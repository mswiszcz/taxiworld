---
tags:
  - spec
  - server
  - performance
---

# Worlds on worker threads: design

Run each game world on its own CPU core, so the production server (an Intel Xeon E5-1620 v2: 4 cores, 8 threads, roughly 2.5–3× slower per core than the M3 Pro benchmark machine) can host 4–6 full worlds instead of about one. Traffic stays at 300 cars.

## Decisions

- **User, 2026-12-03**
  - Use one core per world, and don't reduce traffic.
  - Bank in-progress shifts on graceful shutdown.
  - Keep admitting players when the cores are saturated: no "server full", only a warning in the logs.
- **Orchestrator**
  - **Worker count:** `WORLD_WORKERS` defaults to `clamp(availableParallelism() - 1, 1, 8)`, which is 7 on the Xeon. The benchmark on the box (T9) confirms or overrides it.
  - **Kill switch:** `WORLD_WORKERS=0` (in-process host) stays supported in production. It is the default in `buildApp` for tests.
  - **Mechanism:** `node:worker_threads`, not `cluster` or child processes:
    - `cluster` hands out connections before `hello`, so it cannot route a player to their world. It would also duplicate the Lobby, parties and background jobs in every process.
    - Child processes would be heavier and their IPC slower.

## Boundary

- **Main thread keeps:**
  - Fastify, every WebSocket, `GameConnection`, auth and sessions
  - `Lobby` placement and `PartyRegistry`/`Party`
  - Postgres and Redis, `DatabaseShiftSink`, `ImpressionStore`, the `AdBonusStore` Redis write and `CampaignCatalog`
  - rate limiting, binary rejection and the 1 KiB payload cap
  - the 256 KiB backpressure check and `socket.send`
- **Each worker hosts any number of worlds.** `World` and `Simulation` run **unchanged**, together with event and snapshot filtering and the per-client `JSON.stringify`. Main writes the finished strings, so nothing is encoded twice.
- **`WorldHost` / `WorldHandle` on main.** `open()` is **synchronous**: the handle is registered at once and `ready` settles later. This keeps `Lobby.join`'s synchronous placement race-free. There are two hosts:
  - `InProcessWorldHost`, which wraps `World` directly (tests and `WORLD_WORKERS=0`);
  - `WorkerPool` + `RemoteWorld`, the threaded host.
- **`HostClient extends WorldClient`** with `sendEncoded(json, droppable)`, `badMessage(text)` and `lost("unavailable" | "crashed")`.
- **Shared raw routing.** `routeRawGameplay(raw)` holds the playing-phase rules from `gameSocket.ts:94-109`. For lobby worlds, main forwards the raw text and the worker parses and validates it. That takes `JSON.parse` and zod for about 90% of inbound traffic off main. Party messages stay parsed on main.

## Protocol (one ordered port per worker)

- **Main → worker:** `batch` of items, flushed by `setImmediate` per worker:
  - `create`, `add`, `disconnect`, `raw`, `msg`, `startRound`, `start`, `stop`, `destroy`
  - `catalog`, broadcast to every worker
  - `shutdown`

  `init` (city directory, prewarm list, catalog state) travels as `workerData`.

- **Worker → main:** one `Outbox`, flushed by `queueMicrotask`, sends `{ t: "batch", sentAt, items }` with:
  - `ready`, `lost`
  - `frame { cid, json, drop }`, `bad`
  - `shift`, `adBonus`, `impression`
  - `cabLeft`, `empty`
  - `roundStarted`, `roundEnd`, `cabs` (party standings mirror, every 15 ticks)
  - `stats` (heartbeat every 1 s), `log`, `drained`
- **Connection ids (`cid`).** Main allocates one per `add` and keeps `cid → HostClient`. Frames for an unregistered cid are dropped, which makes replace (4409) and resume safe.
- **Backpressure:** the 256 KiB rule stays on main and applies to droppable frames (snapshots) only.
- **Stale frames:** droppable frames in a batch older than `STALE_FRAME_MS` = 100 ms are dropped. Everything else in the batch is still delivered.

## Side effects

| Today                                 | Threaded                                                                                                                                                                                         |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `ShiftSink.record` (fire and forget)  | `RelayShiftSink` sends a `shift` item. Main calls `DatabaseShiftSink.record`. `playedAt` survives structured clone.                                                                              |
| Ad bonus token returned synchronously | `AdBonusStore` is split into `newAdBonusToken()`, `adBonusClaim(outcome)` and `save()`. The worker makes the token and sends `adBonus` **before** the `shiftOver` frame. Main saves it in Redis. |
| Impressions                           | `ImpressionRelay` sends `impression`. Main records it and logs failures.                                                                                                                         |
| Ad catalog read every tick            | `CampaignCatalog.onChange` → broadcast `catalog`. The worker keeps a `CatalogMirror`.                                                                                                            |
| `onRoundEnd` from `step()`            | The worker sends `roundEnd` and stops party worlds itself.                                                                                                                                       |
| `startRound → startTick`              | Async request and reply (`rid`). `Party.openRound` sets the world and participants before awaiting, then checks it was not closed meanwhile.                                                     |
| Party `find(id)` for standings        | A mirror on `RemoteWorld`, filled by `cabs` and cleared on `cabLeft`.                                                                                                                            |
| `isParked` / `humans` / `isFull`      | Membership mirror on `RemoteWorld`. `cabLeft` deletes an entry only when its cid matches.                                                                                                        |
| `onEmpty`                             | The worker sends `empty` once (reset when humans come back). Main closes the world only if its own mirror is empty too.                                                                          |
| Logging                               | A port logger sends `log`. Main writes `app.log.child({ worker })`. Errors are serialised explicitly.                                                                                            |

## City runtime

- Each worker builds its own `CityRuntime` through a per-worker `CityStore` and **prewarms every city** at start. That is about 22 MB per worker and about 1 s on the Xeon, in parallel.
- No `SharedArrayBuffer`: the runtime is an object graph.
- On main, `CityStore` builds the runtime **lazily**. `/api/cities/:id` then never blocks main on a London build.

## Lifecycle and failure

- **Spawn:** `new Worker(worldWorker.ts, { execArgv: ["--import", <absolute tsx loader URL>], workerData, resourceLimits: { maxOldGenerationSizeMb: 512 } })`. Plain Node cannot load this repo's TypeScript in a worker because of parameter properties, so tsx is required.
- **Worker crash or hang** (no heartbeat for 5 s → `terminate`):
  - Every world on that worker is lost. Its clients get `lost("crashed")` and are closed with **1011**; the client reconnects and gets a fresh cab.
  - Lobby drops the world; Party calls `endEarly`.
  - The slot respawns with backoff: at most 3 restarts per slot per 60 s.
- **Per-world isolation:** `HostedWorld.step` wraps `super.step()` in try/catch. An exception stops only that world.
- **Graceful shutdown:**
  1. Fastify `preClose` closes the sockets.
  2. One sequenced `onClose`: `worldHost.close()` sends `shutdown`. Each worker makes every human **leave**, which banks partial shifts (user decision), flushes, and replies `drained` (3 s timeout).
  3. Then `parties.close()`, `shiftSink.flush()`, `catalog.stop()` and `impressions.stop()`.
- **Synchronous hot paths:** the tick, `record`, the bonus token, impressions, `add`/welcome, and the main-side enqueue and dispatch. Only `create`, `startRound` and `shutdown` await a round trip.

## Config and observability

- **`WORLD_WORKERS`:** default as above. Note in `.env.example` that a Coolify CPU limit (CFS quota) is not reflected by `availableParallelism()`.
- **Placement:** the least-loaded live worker by the sum of its worlds' tick means from the last stats. Worlds never migrate. Saturation only logs a warning (user decision).
- **Per-world stats:** tick mean, p50, p95, max, overruns and achieved ticks per second, from a ring of 300.
- **Per-worker:** event-loop utilisation.
- **Main:** event-loop utilisation, `monitorEventLoopDelay` p99, stale drops.
- **Logs:** a summary every 60 s, and a warning when a world's p95 > 25 ms, its rate < 29, or main's p99 > 20 ms.
- **`/health`:** answers 503 when no worker is alive.

## Tasks

Ledger: [[world-workers]].

| #   | Task                                                                                                                                                                   | Depends          |
| --- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| T1  | Host abstraction: `game/host/{types,protocol,rawMessages,inProcessHost}.ts`, Lobby takes `WorldHost`, app wiring, Lobby test update                                    | —                |
| T4  | Side-effect seams: `AdBonusStore` split, `CampaignCatalog.onChange`, lazy `CityStore` runtime and a narrower logger type                                               | —                |
| T2  | Party async round API (`startRound` promise, top-level `find`, `onLost`, races), `HeldClient` and the resume client become `HostClient`                                | T1               |
| T3  | `GameConnection` as `HostClient`: `sendEncoded` (256 KiB + stale), `badMessage`, `lost` (1011/1013), raw forwarding                                                    | T1               |
| T5a | Worker core: `runWorldWorker`, `HostedWorld`, `PortClient`, `Outbox`, relays, `CatalogMirror`, city prewarm, `cabLeft`/`empty`/`roundEnd`/`cabs`; MessageChannel tests | T1, T4           |
| T6a | `RemoteWorld`: mirrors, cid registry, `startRound` rids, dispatch; fake-port tests                                                                                     | T1               |
| T5b | Worker robustness: per-world try/catch, heartbeat and stats, shutdown with banking + `drained`, `worldWorker.ts` entry                                                 | T5a              |
| T6b | `WorkerPool`: spawn (tsx, `resourceLimits`), queues, placement, catalog broadcast, crash and hang handling, respawn, drain on close; real-thread tests                 | T5a, T6a         |
| T7  | Wiring + config: `WORLD_WORKERS`, `AppOptions.worldWorkers`, sequenced `onClose`, `.env.example` note, socket tests run on both hosts                                  | T2, T3, T5b, T6b |
| T8  | Observability                                                                                                                                                          | T6b              |
| T9  | `scripts/benchmarkWorkers.ts` + `bench:workers`; run on the Xeon                                                                                                       | T6b              |
| T10 | Docs: Server, Protocol (1011), Advertising, Local Setup                                                                                                                | T7               |

## Risks

- **Hyperthreads:** worlds 5 and 6 share cores, so p95 may approach the 33 ms budget. T9 on the box decides.
- **Main as the next bottleneck:** about 28k socket operations per second at 600 players. Mitigated by raw forwarding, batching and stale dropping, and watched through main's ELU and delay.
- **Two hosts drifting apart:** both run the same `World`, and the socket tests run on both.
- **Async races** (replace, resume, empty, grace, party start): handled by FIFO ports, cids, mirror guards and targeted tests.
- **Memory:** about 60 MB per idle worker plus about 11 MB per world, so 0.4–0.5 GB for 7 workers. The box has 32 GB.
