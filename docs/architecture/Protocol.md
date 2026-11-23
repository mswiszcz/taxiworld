---
tags:
  - architecture
  - protocol
  - server
  - client
aliases:
  - Snapshot format
  - Wire protocol
---

# Protocol

WebSocket messages between the client and the [[Server]]. Everything is JSON text frames. Types, the zod schema for client messages and the snapshot encoder/decoder live in `shared/src/protocol.ts`; both sides use those helpers, never hand-written parsing.

## Client → server

Validated with `clientMessageSchema`. Max 1 KiB per message, 90 messages per second.

| `t`          | Fields                                                 | Effect                                                                        |
| ------------ | ------------------------------------------------------ | ----------------------------------------------------------------------------- |
| `hello`      | `token`, `city`, `car`, `driver`                       | First message. Token from `/api/auth/register`, `/login` or `/guest`.         |
| `input`      | `seq`, `throttle`, `steer`, `handbrake`, `hop`, `dash` | Newest input wins; `seq` restarts at 0 on each connection, including resumes. |
| `startShift` | –                                                      | Starts the next shift from the results card (ignored while on shift).         |
| `useItem`    | –                                                      | Uses the held item on the next tick (ignored without one).                    |

## Server → client

| `t`        | Shape                                                                                                   | When                                                                                                                                |
| ---------- | ------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `welcome`  | `{ selfId, net, city, tickRate, resumed, roster: RosterEntry[], brokenProps: number[], spec: CarSpec }` | After a valid `hello`. `resumed` is true after reconnect. `spec` is your car with your tuning parts applied (server-authoritative). |
| `snapshot` | compact `SnapshotMessage`, see below                                                                    | Every 2nd tick (15 Hz), filtered to the client's interest.                                                                          |
| `events`   | `{ events: GameEvent[] }`                                                                               | Any tick with visible events.                                                                                                       |
| `error`    | `{ code: "unauthorized" \| "badMessage", message }`                                                     | See [[Server#WebSocket flow]].                                                                                                      |

### Net ids and the roster

Every cab in a world (human or bot) has a small integer **net id**, unique for the world's lifetime and never reused. Snapshots and events refer to cabs only by net id. Names and looks come from the roster:

```ts
interface RosterEntry {
  net: number;
  name: string;
  car: CarId;
  driver: DriverId;
  bot: boolean;
  cosmetics: CosmeticLoadout; // equipped paint, roof sign, trail, horn, outfit
}
```

- `welcome.roster` lists every cab in the world at join time.
- `joined { net, player: RosterEntry }` and `left { net }` events keep it current. They are delivered to every client regardless of distance.

## Snapshot

Decode with `decodeSnapshot(message)` into a readable `Snapshot`; the server builds them with `encodeCar`, `encodeCustomer`, … and `encodeSelf`.

```ts
interface SnapshotMessage {
  t: "snapshot";
  k: number; // tick
  c: CarTuple[]; // cabs (players + bots) within range, always including your own
  r: TrafficTuple[]; // traffic within range
  u: CustomerTuple[]; // waiting customers within range
  p: ParcelTuple[]; // collectable parcels within range
  o: SlickTuple[]; // oil slicks within range
  g: PigeonTuple[]; // pigeon flocks in flight within range
  m: CoinTuple[]; // coin trails and rings with at least one coin present, within range
  b: BoardTuple[]; // live board: top 5 by current-shift money, whole world
  w: CrownTuple | null; // crown holder, whole world
  s: SelfState; // your own state, plain object
}
```

**Removals are implicit**: an entity missing from a snapshot is out of range (or gone). Clients drop or fade it; there is no remove message besides `left` for roster bookkeeping.

### Interest

Entities whose centre is within `INTEREST_RADIUS` (**250 m**) of the receiving cab are included (coin groups by their site anchor: ring centre or trail middle). Always included regardless of distance: your own cab, `s` (with your fare's destination landmark index), `b` and `w` (the crown holder's position, for the HUD pointer).

### Tuples

Positions and velocities are rounded to centimetres, headings to milliradians.

| Tuple           | Layout                                                  |
| --------------- | ------------------------------------------------------- |
| `CarTuple`      | `[net, x, y, z, heading, vx, vy, flags, effects, tier]` |
| `TrafficTuple`  | `[id, x, y, heading]`                                   |
| `CustomerTuple` | `[id, x, y, color, destination, reservedFor]`           |
| `ParcelTuple`   | `[id, x, y]`                                            |
| `SlickTuple`    | `[id, x, y, remainingSeconds]`                          |
| `PigeonTuple`   | `[id, x, y, targetNet]`                                 |
| `CoinTuple`     | `[site, mask]`                                          |
| `BoardTuple`    | `[net, money]`                                          |
| `CrownTuple`    | `[net, x, y]`                                           |

- `flags` bits: `1` drifting, `2` has a fare, `4` on shift, `8` parked (driver disconnected, reconnect grace), `16` airborne. `z` is absolute height.
- `effects` bits, by index in `EFFECT_KINDS`: `1` turbo, `2` spin, `4` slick, `8` shield, `16` horn, `32` fog, `64` doubleDecker. Use `effectsFromBits`.
- `tier`: index in `CAB_TIERS` — 0 plain, 1 chrome, 2 gold, 3 royal.
- `color`: index in `CUSTOMER_COLORS` (red, orange, yellow, lime, green).
- `destination`: index into the city's `landmarks` array.
- `site`: index into `coinSites(city, world)` from `shared/src/coins.ts`; both sides build the same list from the city data, so coin positions never travel. `mask` bit `i` set = coin `i` of that site is present. Groups with every coin collected are left out. See [[Game Rules#Coins]].
- `reservedFor`: net id that has [[Game Rules#Poaching|poach priority]] on this customer, `0` for none.

### Self

```ts
interface SelfState {
  net: number;
  timeLeft: number; // shift clock
  money: number; // current shift
  fares: number;
  poaches: number;
  onShift: boolean; // false = results card
  fare: null | { customerId; destination; timeLeft; timeLimit; tips };
  item: ItemId | null;
  effects: { kind: EffectKind; remaining: number }[];
  streak: number;
  tier: CabTier;
  rank: number; // "#rank of ranked" among cabs on shift
  ranked: number;
  lastInputSeq: number;
  nitro: number; // dash fuel, 0–1, 4 decimals; see Game Rules#Nitro
  wallet: number; // Cab Coins collected this shift, not yet banked
  mission: null | { id; text; progress; target; reward; done }; // this shift's mission
}
```

### Measured size

London, 100 humans driving randomly + 20 bots + 40 traffic, 84 customers, 68 parcels, 110 coin groups (`npm run bench -w server`): **≈ 1.25 KB per snapshot on average, ≈ 2.2 KB at most** (before coins: ≈ 0.9–1.1 KB and 1.6–1.9 KB; a coin group costs ~10 bytes because positions never travel). Tick time 1.8 ms mean, 2.6 ms p95. The previous uncompressed format sent every entity in the room at ≈ 7 KB for 8 players.

## Events

All events carry `net`, the cab they are about. Clients receive their own events, `joined`/`left`/`propBroken`/`propRestored` for everyone, and other events only when that cab (or the poach victim) is within 250 m.

| `kind`         | Extra fields                                                                                                                 |
| -------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `pickup`       | `customerId`                                                                                                                 |
| `dropoff`      | `rating`, `earned`, `timeBonus`                                                                                              |
| `fareFailed`   | –                                                                                                                            |
| `tip`          | `tip` (`drift` \| `nearMiss` \| `hop` \| `air` \| `smash`), `amount`, `combo` — the Poach tip arrives in `poach.tip` instead |
| `splash`       | –                                                                                                                            |
| `poach`        | `victim`, `customerId`, `tip`, `bounty`, `cause` (`ram` \| `pigeon`)                                                         |
| `parcel`       | `item` — collected                                                                                                           |
| `itemUsed`     | `item`                                                                                                                       |
| `coin`         | `site`, `coin` (index in the site), `amount` (Cab Coins) — collected                                                         |
| `coinTrail`    | `site`, `amount` (Cab Coins) — trail bonus for collecting the whole group                                                    |
| `missionDone`  | `mission` (goal id), `reward` (Cab Coins) — added to the shift wallet                                                        |
| `spun`         | `cause` (`slick` \| `pigeon`)                                                                                                |
| `shiftOver`    | `money`, `fares`, `poaches`, `rank`, `ranked`, `grade`, `payout`, `walletEarned` (Cab Coins: payout and shift wallet)        |
| `propBroken`   | `prop` (index into `city.props`), one event per prop, sent to everyone                                                       |
| `propRestored` | `prop`, no `net`, sent to everyone                                                                                           |
| `joined`       | `player: RosterEntry`                                                                                                        |
| `left`         | –                                                                                                                            |

## Related

- [[Server]]
- [[Game Rules]]
- [[Client]]
