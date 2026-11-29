---
title: Private parties — shared contract (P0)
tags:
  - ledger
  - multiplayer
created: 2026-11-26
---

# Private parties — shared contract (P0)

> [!note] Superseded
> These rules changed after P0. The code is the authority, and the body below is left as written.
>
> - **Abandoned round.** Goes to results, not back to the room. Its money counts toward totals, and the client shows the "game ended early" notice.
> - **Back to room.** Accepted only from a member on the podium, or from any member when no connected podium member is left.
> - **Lock.** Anyone who has ever been a member of the party may rejoin a locked party, not only current members. Back to room clears the lock.
> - **Node.** A party whose record names another node is not found: `GET /api/parties/:code` returns `404` and `hello` gets `notFound`. There is no cross-node routing yet.
> - **Suggested cabs.** Retuned after D: districts `[2, 8]`, London `[4, 12]`.
> - **Never-arrived host.** A host who never connects is removed after 600 s, and the party hands over. The contract did not cover this.
> - **Lookup rate limit.** `GET /api/parties/:code` is limited to 30 per minute per IP. The contract did not limit it.

Spec: [[2026-11-26-private-parties-design]]. Ledger: [[parties]]. Base `6e74f6d`.

Everything S1, S2, S3 and C1 share is decided here, in code. If you need a name that isn't listed, ask the lead. Don't invent one.

## Exports

### `shared/src/constants.ts`

| Export                          | Rule                                                                                                                                                                                                      |
| ------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PUBLIC_CITIES`, `PublicCityId` | Parent cities only (`london`). The public `hello`, the `Lobby` and `/api/leaderboard` accept only these.                                                                                                  |
| `CITIES`, `CityId`              | Parents plus districts `london-westminster`, `london-covent-garden`, `london-soho`. `/api/cities/:id` and parties accept any of these.                                                                    |
| `CITY_HOTSPOTS`                 | Has an entry per district (landmark ids from the spec's list for that district). Ids that aren't in a district's data are ignored by the customer pool. The lead adjusts them after D generates the data. |

### `shared/src/party.ts`

| Export                                              | Rule                                                                                                                                                                                                                                                                                   |
| --------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PARTY`                                             | `maxHumans` 8, `minHumans` 2, `minRounds` 1, `maxRounds` 5, `defaultRounds` 3, `roundSeconds` 90, `hardCapSeconds` 180, `interludeSeconds` 10, `countdownSeconds` 3, `expirySeconds` 600, `standingsRefreshSeconds` 1, `fewBotsCabs` 6, `codeLength` 4, `codeAlphabet` (no 0/O/1/I/L). |
| `PartyPhase`                                        | `room \| countdown \| round \| interlude \| results`.                                                                                                                                                                                                                                  |
| `PARTY_BOT_LEVELS`, `PartyBotLevel`                 | `off \| few \| busy`.                                                                                                                                                                                                                                                                  |
| `RANDOM_MAP`, `PARTY_MAP_CHOICES`, `PartyMapChoice` | A per-round choice is a `CityId` or `"random"`.                                                                                                                                                                                                                                        |
| `RoundEndReason`                                    | `clock \| hardCap \| abandoned`.                                                                                                                                                                                                                                                       |
| `PartyMap`, `PARTY_MAPS`                            | Catalog keyed by `CityId`: `id`, `name`, `blurb`, `parent` (`null` for London), `suggestedCabs: [min, max]`. Districts `[2, 8]`, London `[4, 12]` (retuned by lead after D).                                                                                                           |
| `PARTY_ERRORS`, `PartyErrorCode`                    | The one table of user-facing party strings: `full`, `locked`, `notFound`, `kicked`, `onlyHost`, `needPlayers`, `alreadyStarted`. Each has `message` and `fatal`. The server sends `message` verbatim. The client and docs quote it and never write their own copy.                     |
| `PartySettings`, `DEFAULT_PARTY_SETTINGS`           | `{ rounds, maps, bots, locked }`. The default is 3 rounds, all `random`, bots `few`, unlocked.                                                                                                                                                                                         |
| `generatePartyCode(random)`                         | 4 characters from `codeAlphabet`, using an injected random source. Rolls outside `[0, 1)` are clamped. Uniqueness is S2's job (see Redis).                                                                                                                                             |
| `parsePartyCode(raw)`                               | Trims and uppercases. Returns the canonical code, or `null` if it doesn't match. Use it for `/p/:code`, `GET /api/parties/:code` and `hello.party`.                                                                                                                                    |
| `partyBotTarget(level, map)`                        | The **total cab** target, the same meaning as `SimulationOptions.botTarget`: off 0, few 6, busy `suggestedCabs[1]`. With 6 or more humans, `few` adds no bots.                                                                                                                         |
| `resolveRoundMap(choice, random)`                   | A fixed choice is returned as is. `random` picks uniformly from `CITIES`, London included.                                                                                                                                                                                             |

### `shared/src/partyApi.ts`

| Export                                                                                | Route                                                                                                                               |
| ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `CreatePartyResponse` `{ code, ws }`                                                  | `POST /api/parties`. Needs a Bearer session (guest or account), takes no body, and is rate-limited per IP. The caller becomes host. |
| `PartySummary`, `PartyLookupResponse` `{ code, phase, humans, locked, hostName, ws }` | `GET /api/parties/:code`. No auth needed.                                                                                           |
| `PartyNotFoundResponse` `{ error }`                                                   | 404 from the GET, or for a malformed code. `error` is `PARTY_ERRORS.notFound.message`.                                              |

`ws` is the WebSocket URL of the instance that owns the party. Today it's always `"/ws"`. The client resolves it with `new URL(ws, gameSocketUrl(location))`, so a later absolute `wss://node-b/ws` works without client changes.

### `shared/src/protocol.ts`

Client → server (all zod):

| Schema / type                              | Shape                                                                                                                                                                                                                  |
| ------------------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `helloSchema`, `HelloMessage`              | `{ t: "hello", token, car, driver }` plus **exactly one** of `city: PublicCityId` or `party: <code>`. `party` goes through `parsePartyCode`, so `" k7qx"` becomes `"K7QX"`. Narrow with `message.party !== undefined`. |
| `gameplayMessageSchema`, `GameplayMessage` | `startShift`, `useItem`, `input`. `World.handle` takes only these.                                                                                                                                                     |
| `partyMessageSchema`, `PartyClientMessage` | `partySettings { settings }` (host only, full settings every time, `maps.length === rounds`), `startParty`, `kick { id }`, `backToRoom`.                                                                               |
| `clientMessageSchema`, `ClientMessage`     | The union of the three above.                                                                                                                                                                                          |
| `partyCodeSchema`, `partySettingsSchema`   | Reusable for HTTP params.                                                                                                                                                                                              |
| `isPartyMessage(message)`                  | Type guard for routing party messages.                                                                                                                                                                                 |

There is **no `createParty` socket message**. Creation happens over HTTP.

Server → client (types only):

| Type                        | When and what                                                                                                                                                                                                                                                                                                                                                         |
| --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PartyStateMessage`         | Sent to every member on every change, and every `standingsRefreshSeconds` during `round`. Fields: `code`, `hostId`, `phase`, `settings`, `members`, `round`, `map`, `nextMap`, `endsInMs`.                                                                                                                                                                            |
| `PartyMemberView`           | `id` (the player id, the same as `welcome.selfId`), `name`, `car`, `driver`, `connected`, `isHost`, `inRound` (has a cab in the current round), `driving` (on shift right now), `roundMoney` (live £ this round, `null` if not in the round), `rounds` (£ per finished round of this game, `null` where not played), `total` (sum of `rounds`). Listed in join order. |
| `round` / `map` / `nextMap` | `room`: `null` / `null` / `null`. `countdown`, `round`: the index of the round being played (0-based) and its map / `null`. `interlude`: the round just played and its map / the next round's map. `results`: the last round and its map / `null`.                                                                                                                    |
| `endsInMs`                  | Milliseconds from sending to the end of the phase: countdown → GO, round → hard cap, interlude → next countdown. `null` in `room` and `results`. Clients add it to their receive time and never compare clocks.                                                                                                                                                       |
| `RoundStartMessage`         | `{ round, map, startTick, roundSeconds }`. Sent at the start of countdown, **before** the round world's `welcome`. `startTick` is the World tick of GO (compare it with snapshot `k`).                                                                                                                                                                                |
| `RoundEndMessage`           | `{ round, map, reason, standings: RoundStandingView[] }`, where each standing is `{ id, name, money, fares, grade, total }`, sorted the same way as `RoundResult`. `total` already includes this round. A `partyState` follows straight after.                                                                                                                        |
| `PartyResultsMessage`       | `{ standings: PartyResultEntry[] }`, where each entry is `{ id, name, car, driver, place, total, rounds }`, sorted by total desc. Tied totals share a place (1, 1, 3). The podium is `place <= 3`. Sent when the phase becomes `results`.                                                                                                                             |
| `PartyErrorMessage`         | `{ code: PartyErrorCode, message }`.                                                                                                                                                                                                                                                                                                                                  |

## Server seam (S1 implements, S2 calls)

Each contract block sits above its export. In short:

- `server/src/game/simulation.ts`: `PartyMode { roundSeconds, hardCapSeconds, countdownSeconds }` as `SimulationOptions.party`. `startRound(humans): number` returns the GO tick (stub throws). `takeRoundEnd(): RoundResult | null` (stub returns `null`, because `World.step` calls it in public play). `RoundStanding { id, money, fares, grade }`, `RoundResult { reason, standings }`.
- `server/src/game/world.ts`: `WorldOptions` gains `party` and `onRoundEnd(world, result)`. `World.step` already dispatches `onRoundEnd` and skips `onEmpty` on that tick. `GameplayMessage` now comes from shared.
- `server/src/game/progress.ts`: `ShiftOutcome.party: boolean`. The public path sets `false`. S1 sets it to `options.party !== undefined`.
- `server/src/db/shifts.ts`: `ShiftRecord.party: boolean`. `DatabaseShiftSink` already passes it through. S3 adds the column and the filters.
- `server/src/http/gameSocket.ts`: a party `hello` throws `party mode: not implemented` (the socket closes with 1011), and party messages on a public connection get `badMessage "Not in a party"`. S2 replaces both.
- `server/src/game/lobby.ts`: `join` takes a `PublicCityId`. Party worlds never go through `Lobby`.

## Rules per worker

### S1 (Simulation/World)

Follow the `// contract` blocks. Also:

- Spread spawns: humans get the most spread-out points from `shiftSpawns` (for example, farthest-point picking). They must never share a point.
- Before GO, bots are held as well, and `pilotBots` must not start their shift.
- Hard cap: the end tick is `GO + hardCapSeconds * TICK_RATE`.
- Public behaviour is byte-for-byte unchanged when `party` is absent. Existing simulation tests pass unmodified.

### S2 (Party, Redis, socket, HTTP)

- **Create** is `POST /api/parties` → `CreatePartyResponse`. Rate limit `{ max: 5, timeWindow: "1 minute" }`, the same as guests. The node becomes the owner.
- **Join** is `hello` with `party`. Order of checks: unknown code → `notFound`; id in `kicked` → `kicked`; `locked` and not already a member → `locked`; 8 members and not already a member → `full`. A returning member (same id) is always let back in. After a **fatal** `partyError`, close with code `4404` (add `partyRejected: 4404` to `CLOSE_CODES`).
- **Host only**: `partySettings`, `startParty` and `kick` from anyone else → `onlyHost`. The same three outside `room` → `alreadyStarted`. `startParty` with fewer than 2 connected members → `needPlayers`.
- **Countdown**: resolve round 0's map at `startParty`. Resolve round _i_'s map when the interlude before it begins. Create the round `World` with `party: { roundSeconds: PARTY.roundSeconds, hardCapSeconds: PARTY.hardCapSeconds, countdownSeconds: PARTY.countdownSeconds }` and `botTarget: partyBotTarget(...)`. `world.add` each connected member, call `world.simulation.startRound(ids)`, `start()` the world, and send `roundStart` to each member before their `welcome`. Disconnected members and late joiners sit the round out (`inRound: false`).
- **Round end**: when `onRoundEnd` fires, stop the world, add the money to `rounds[i]`, and send `roundEnd`. Then:
  - `abandoned` → back to `room` (no results);
  - more rounds left → `interlude`;
  - otherwise → `results` plus `partyResults`.
- **Back to room**: the first `backToRoom` from any member during `results` moves the party to `room` and sets `locked = false`. It's ignored in other phases.
- **Host leaves**: once the host has been disconnected for `RECONNECT_GRACE_SECONDS`, the earliest-joined connected member becomes host.
- **Members**: in `room`, a disconnected member is removed after the grace. During a game they stay, with `connected: false`, so their totals reach the results. On return to `room`, members who are still disconnected are removed.
- **Kick** works in `room` only. It adds the id to `kicked`, removes the member and sends them a fatal `kicked`.
- **Redis**:
  - `party:{code}` holds the JSON record: `code`, `hostId`, `node`, `phase`, `settings`, `round`, `members[] { id, name, car, driver, connected, rounds, total }`, `kicked[]`, `createdAt`.
  - Write it through on every phase or member change with `EX PARTY.expirySeconds`. Refresh the TTL every 60 s while anyone is connected.
  - Allocate codes with `SET party:{code} … NX`, retrying with a fresh code up to 10 times.
  - There are no other keys.
- The `startParty` message is the only way to start. The client never sends `startShift` in a party.

### S3 (Postgres)

- Add a migration with `shifts.party boolean NOT NULL DEFAULT false`. `ShiftRepository.record` writes `shift.party`.
- `leaderboard` and `bestByUser` exclude `party = true`. So does the public live board, which is per World and so already unaffected.
- Metrics report party shifts separately. `MetricsRepository.recordShift` gets `outcome.party`.
- Add every new table to `reset()` in `server/src/test/database.ts`.

### C1 (client)

- Landing: **Play with friends** → `POST /api/parties` → go to `/p/{code}`. On `/p/:code`, run `parsePartyCode`, then `GET /api/parties/:code` (show `notFound` on 404), then the usual name/car/driver step, then the socket with `hello { party }`.
- Show party errors only via `PARTY_ERRORS[code].message`. On a `fatal` error, stop reconnecting (`GameSocket.close()`).
- Each round: `roundStart` → load `map` with `fetchCity`, then expect `welcome`. Unload the previous map. Prefetch `nextMap` during `interlude`.
- Draw "waiting for others" and live standings from `partyState.members`, not from the snapshot board, which is capped at 5 and includes bots. A cab with `parked && !onShift` is benched, so draw it ghosted or hide it.
- Keep the results podium on screen until the local player presses **Back to room**, even if someone else has already moved the party to `room`.
- Never send `startShift` in a party.

## Settled spec points (all mine)

- Creation happens over HTTP, not the socket (rate limiting per IP, as with guests). `createParty` is removed.
- `hello` with both `city` and `party` (or neither) is rejected. The public `city` accepts parents only.
- Settings are sent whole. `maps.length` must equal `rounds`.
- `few` = 6 total cabs on every map, which equals `busy` on districts until the lead retunes `suggestedCabs`.
- `random` includes All of Central London. Repeats are allowed.
- Bots restart their shift after it ends, as in public, so a round stays busy for the last driver. Bots are never in the standings.
- Benched (clocked-out) cabs show as `onShift: false, parked: true` in snapshots.
- A round is `abandoned` when a leave drops the round's humans below 2. The party goes back to `room` with no results and no totals carried over. That round's shifts are still recorded.
- Standings sort by money desc, then fares desc, then id. Results ties share a place.
- `partyState` refreshes once a second during `round`, so late joiners and benched players get live £ without snapshots.
- Any member's `backToRoom` returns the whole party to the room. Clients hide this by keeping their own podium on screen.
- Host handover waits for the reconnect grace, so a page refresh doesn't lose host.
- The fatal close code is `4404`.
- `/api/leaderboard` now accepts `PUBLIC_CITIES` only.
- District hotspots are my picks from the spec's landmark list.

## Existing tests changed

These only gained `party: false` because `ShiftOutcome`/`ShiftRecord` gained a required field:

- `server/src/db/shiftSink.test.ts`: `outcome()`.
- `server/src/http/api.test.ts`: `parkedGuestShift()` and `shift()`.
