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

WebSocket messages between the client and the [[Server]]. Control messages and events are JSON text frames; when `hello.binary` is `true`, server `snapshot` messages travel as binary `ArrayBuffer` frames (`shared/src/binarySnapshot.ts`, falling back to JSON otherwise). Types, the zod schema for client messages, and the snapshot encoders/decoders live in `shared/src/protocol.ts` and `shared/src/binarySnapshot.ts`; both sides use those helpers, never hand-written parsing.

## Client → server

Validated with `clientMessageSchema`. Max 1 KiB per message, 90 messages per second.

| `t`          | Fields                                                                                | Effect                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| ------------ | ------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hello`      | `token`, `city` + `day` or `party`, `car`, `persona`, `body?`, `platform?`, `binary?` | First message. `day` (`YYYY-MM-DD`, UTC) is the day whose events the client loaded; a day that is neither today nor yesterday (UTC) gets `lost("unavailable")`. The lobby then places the player in a world of that day. Token from `/api/auth/register`, `/login` or `/guest`. `body` is `hackney` (default) or `london`, honoured on the cab only ([[Cab Customisation#London black cab]]). `platform` is `web` or `poki` (default `web`), see [[#Platform]]. When `binary` is `true`, `snapshot` messages are sent as compact binary `ArrayBuffer` frames (`0x53`, v1). A `car` the owner has not bought is refused with `carLocked` ([[Game Rules#Shop]]). |
| `input`      | `seq`, `throttle`, `steer`, `handbrake`, `nitro`, `viewTick?`                         | One input per client tick. Queued and simulated in `seq` order, one step each ([[Server#Input queue]]); a `seq` at or below the newest one received is dropped. `seq` restarts at 0 on each connection, including resumes. Optional `viewTick` reports the remote-cab interpolation tick displayed on screen so server boost-ram lag compensation can match client aim within `POACH.maxLagCompSeconds`.                                                                                                                                                                                                                                                       |
| `startShift` | –                                                                                     | Starts the next shift from the results card (re-queues public players into a fresh wave; ignored while on shift).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `useItem`    | –                                                                                     | Uses the held item on the next tick (ignored without one).                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| `bash`       | `viewTick?`                                                                           | Triggers a Bash / Yoink lunge on the next tick (0.15 Nitro cost, 3 s cooldown); optional `viewTick` lets server aim-assist lag-compensate against moving targets.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| `emote`      | `emote: QuickChatId` (`QUICK_CHAT_IDS`)                                               | Broadcasts a player quick-chat glyph above the cab (`QUICK_CHAT_COOLDOWN_SECONDS` 1.2 s cooldown on shift; `PODIUM_EMOTE_COOLDOWN_SECONDS` 0.25 s spam cooldown for top-3 public podium winners, broadcast to all off-shift podium viewers regardless of cab distance; off-shift non-top-3 players are ignored and server enforces ownership of paid emotes).                                                                                                                                                                                                                                                                                                  |
| `adsLoaded`  | `ads: [slotId, creativeId][]`, up to `AD_LOADED_MAX` (124) per message                | Sent by the client once it has drawn a creative. The client packs entries with `adsLoadedMessages()` so each message stays under `MAX_MESSAGE_BYTES` (1,024 bytes, `shared/src/constants.ts`); 124 is the most entries that fit with the shortest possible entry, so the cap never refuses a message within the byte limit. The server records the pair as loaded and samples impressions only for loaded creatives that match the current assignment. Portal-build clients never send it. See [[Advertising#Impression methodology]].                                                                                                                         |

## Server → client

| `t`        | Shape                                                                                                                                                                             | When                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `welcome`  | `{ selfId, net, city, day, tickRate, resumed, hotDrop?, chargedStart?, mood?, roster: RosterEntry[], plate?: string, brokenProps: number[], spec: CarSpec, ads: AdAssignment[] }` | After a valid `hello`. `resumed` is true after reconnect. `hotDrop` is true when joining a live public wave ≥ 3 s after launch (cab starts with full Nitro). `chargedStart` (`ItemId`) is set on public joins when a Podium Boost starting superpower was armed and issued to the cab. `mood` (`CityMood`: `"sunny" \| "sunset" \| "wet"`) sets the world's lighting/sky/wetness preset (`"sunny"` fallback when omitted). `spec` is your car's stock `CarSpec` (server-authoritative). `ads` is the full ad assignment for the city. `plate` is your own number plate, which no roster entry carries. |
| `snapshot` | compact `SnapshotMessage`, see below                                                                                                                                              | Every 2nd tick (15 Hz), filtered to the client's interest.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| `events`   | `{ events: GameEvent[] }`                                                                                                                                                         | Any tick with visible events.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| `ads`      | `{ ads: AdAssignment[] }`                                                                                                                                                         | When an ad rotation changes some slots. Only the changed slots go out, to every client in the world, not filtered by distance.                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| `error`    | `{ code: "unauthorized" \| "badMessage" \| "carLocked", message }`                                                                                                                | See [[Server#WebSocket flow]].                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |

`AdAssignment` is a tuple `[slotId, creativeId]`, where `creativeId` matches `AD_CREATIVE_ID` (`shared/src/ads.ts`). Creative images are fetched over HTTP from `adCreativeUrl(creativeId)`, see [[Server#HTTP API]]. The rotation itself is described in [[Advertising]].

### Net ids and the roster

Every cab in a world (human or bot) has a small integer **net id**, unique for the world's lifetime and never reused. Snapshots and events refer to cabs only by net id. Names and looks come from the roster:

```ts
interface RosterEntry {
  net: number;
  name: string;
  car: CarId;
  persona: string; // encodePersona(...): sent once per player, never in snapshots
  bot: boolean;
  build: string; // encodeBuild(cabBuild(...)): the effective look
}
```

`build` packs the look into about 25 bytes: the version `1`, the body letter (`h` hackney, `l` london), then one base-36 character per `COSMETIC_KINDS` entry (`0` = stock, else the item's index in its kind plus one). Extra trailing slots from a newer server are ignored and missing ones are stock (see [[Cab Customisation#Data model]] for the append-only rule). The server builds it once at join with `cabBuild`, which already drops parts that don't fit the car and everything the London body can't wear. Clients decode it with `cabBuildSchema` (zod); a malformed build shows the stock look. Snapshots never carry it. The plate never travels in the roster; `welcome.plate` returns your own plate to you alone.

- `welcome.roster` lists every cab in the world at join time.
- `joined { net, player: RosterEntry }` and `left { net }` events keep it current. They are delivered to every client regardless of distance.

## Snapshot

Decode with `decodeSnapshot(message)` into a readable `Snapshot`; the server builds them with `encodeCar`, `encodeCustomer`, … and `encodeSelf`. When `hello.binary` is enabled, `encodeBinarySnapshot` (`shared/src/binarySnapshot.ts`, tag `0x53`, version `1`) packs `SnapshotMessage` into a compact little-endian `Uint8Array` transferred zero-copy from worker threads, and `GameSocket` decodes incoming `ArrayBuffer` frames with `decodeBinarySnapshot`. Non-snapshot messages remain JSON text frames.

```ts
interface SnapshotMessage {
  t: "snapshot";
  k: number; // tick
  c: CarTuple[]; // cabs (players + bots) within range, always including your own
  r: TrafficTuple[]; // traffic within range
  u: CustomerTuple[]; // waiting customers within range
  p: ParcelTuple[]; // collectable parcels within range
  m: CoinTuple[]; // coin trails and rings with at least one coin present, within range
  b: BoardTuple[]; // live board: top 5 by current-shift money, whole world
  w: CrownTuple | null; // crown holder, whole world
  e?: LiveEventTuple | null; // active London Live Event: [kind, phase, landmark, remaining, sirens?, fugitives?, hotPotatoes?, sites?, busPortals?, tourHubs?, tourBuses?]
  o?: ChaosOrbTuple | null; // active Chaos Orb
  h?: TrapTuple[]; // active street traps within range: [id, x, y, kindIndex]
  s: SelfState; // your own state, plain object
}
```

**Removals are implicit**: an entity missing from a snapshot is out of range (or gone). Clients drop or fade it; there is no remove message besides `left` for roster bookkeeping.

### Interest

Entities whose centre is within `INTEREST_RADIUS` (**250 m**) of the receiving cab are included (coin groups by their site anchor: ring centre or trail middle). Always included regardless of distance: your own cab, `s` (with your fare's destination landmark index), `b` and `w` (the crown holder, for name tags and the live board).

### Tuples

Positions and velocities are rounded to centimetres, headings to milliradians.

| Tuple            | Layout                                                                                                                                                                                                                                                                                                                                                                       |
| ---------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `CarTuple`       | `[net, x, y, z, heading, vx, vy, flags, effects, tier]`                                                                                                                                                                                                                                                                                                                      |
| `TrafficTuple`   | `[id, x, y, heading]`, or `[id, x, y, heading, lift, flags]` when a flag is set: bit 1 knocked (sliding, in the air or recovering), bit 2 on a bridge lane (the server keeps it on the deck). Lift is metres above the ground in centimetres, 0 on the ground. A missing lift or flags reads as 0                                                                            |
| `CustomerTuple`  | `[id, x, y, destination]`, `[id, x, y, destination, passenger, stops]`, or `[id, x, y, destination, passenger, stops, flags]`                                                                                                                                                                                                                                                |
| `ParcelTuple`    | `[id, x, y]`                                                                                                                                                                                                                                                                                                                                                                 |
| `TrapTuple`      | `[id, kind, x, y]` (`kind`: `0` `oilSlick`, `1` `rocketSpring`)                                                                                                                                                                                                                                                                                                              |
| `SlickTuple`     | `[id, x, y, remainingSeconds]`                                                                                                                                                                                                                                                                                                                                               |
| `PigeonTuple`    | `[id, x, y, targetNet]`                                                                                                                                                                                                                                                                                                                                                      |
| `CoinTuple`      | `[site, mask]`                                                                                                                                                                                                                                                                                                                                                               |
| `LiveEventTuple` | `[kind, phase, landmark, remaining, sirens?, fugitives?, hotPotatoes?, sites?, busPortals?, tourHubs?, tourBuses?]` (trailing empty arrays omitted; `sirens`: `[id, x, y][]`, `fugitives`: `[net, x, y][]`, `hotPotatoes`: `[net, x, y, passes, jackpot, item][]`, `sites`: `number[]`, `busPortals`: `[id, x, y][]`, `tourHubs`: `number[]`, `tourBuses`: `[net, count][]`) |
| `BoardTuple`     | `[net, money]`                                                                                                                                                                                                                                                                                                                                                               |
| `CrownTuple`     | `[net, x, y]`                                                                                                                                                                                                                                                                                                                                                                |

- `flags` bits (`CAR_FLAGS` in `shared/src/protocol.ts`): `1` drifting, `2` has a fare, `4` on shift, `8` parked (driver disconnected, reconnect grace), `16` airborne, `32` vip (carrying a VIP fare), `64` immune (the cab cannot be poached or shaken down right now — the client draws rotating glowing blue 3D shields around it), `128` boosting (the cab is boost-attacking: nitro burning, inside the post-boost grace window, Juggernaut active, or Overdrive active). `z` is absolute height.
- `effects` bits, by index in `EFFECT_KINDS`: `juggernaut`, `magnet`, `overdrive`, `spin`, `pinball`, `midas`, `royalEscort`, `tubeExpress`, `driftStorm`, `kaiju`, `rc`, `soapy`, `sirenPlow`, `hyper`, `hyperGrip`, `lowGrav`, `superBumper`, `oily`, `policeSiren`, `tourBus`. Use `effectsFromBits`.
- `tier`: index in `CAB_TIERS` — 0 plain (+0 %), 1 chrome (+15 %), 2 gold (+35 %), 3 royal (+60 %).
- `passenger`: index in `PASSENGER_KINDS`. `stops`: drop-offs the customer still wants, 1 for every kind but `group`. `flags` on 7-element `CustomerTuple`: `1` `eventVip`, `2` `robber`, `4` `hotPotato`, `8` `tourist`, `16` `hotPotatoItem: "briefcase"` (combined with `4` → `20`). The 4-tuple is sent when the customer is `regular` with one stop and no flags. `decodeSnapshot` reads a missing `passenger` as `regular` and a missing `stops` as 1.
- `destination`: index into the city's `landmarks` array. Holds on a customer ([[Game Rules#Poaching|poach priority]]) stay on the server and never travel.
- `site`: index into `coinSites(city, world)` from `shared/src/coins.ts`; both sides build the same list from the city data, so coin positions never travel. `mask` bit `i` set = coin `i` of that site is present. Groups with every coin collected are left out. See [[Game Rules#Coins]].

### Self

```ts
interface SelfState {
  net: number;
  timeLeft: number; // shift clock
  money: number; // current shift
  fares: number;
  poaches: number;
  onShift: boolean; // false = results card
  fare: null | {
    customerId;
    destination;
    timeLeft;
    timeLimit;
    tips;
    passenger; // PassengerKind
    bonus; // Wrecking Crew bonus, Drift Sensei stack bonus, Hot Potato jackpot (hotPotato), else 0
    stopsLeft; // drop-offs after this one (group only)
    role?; // FareRole ("eventVip" | "robber" | "arrested" | "hotPotato")
    hotPotatoItem?; // HotPotatoItem ("minister" | "briefcase")
  };
  queued?: {
    destination: number;
    passenger: PassengerKind;
    stops: number;
    role?: FareRole;
    hotPotatoItem?: HotPotatoItem;
  }[]; // back-seat queue (omitted when empty)
  item: ItemId | null;
  effects: { kind: EffectKind; remaining: number }[];
  streak: number;
  tier: CabTier;
  rank: number; // "#rank of ranked" among cabs on shift
  ranked: number;
  lastInputSeq: number; // seq of the last input the server simulated
  nitro: number; // nitro meter, 0–1, 4 decimals; see Game Rules#Nitro
  boosting: boolean; // a nitro burn is lit (also in the air, with no thrust)
  wallet: number; // Cab Coins collected this shift, not yet banked
  combo?: number;
  revengeTarget?: number | null;
  coinBoost?: number;
  bashCooldown?: number; // seconds remaining on Bash cooldown (bit 1024 in binary snapshot)
  tourists?: number; // top-deck Tourist Flood riders (0..8, bit 2048 in binary snapshot)
  tourStops?: { landmark: number; count: number }[]; // onboard Hop-Off stop breakdown for own Tour Bus (bit 4096 in binary snapshot)
  mission: null | { id; text; progress; target; reward; done }; // this shift's mission
}
```

### Measured size

London, 100 humans driving randomly + 20 bots + 40 traffic, 84 customers, 68 parcels, 110 coin groups (`npm run bench -w server`): **≈ 1.25 KB per snapshot on average, ≈ 2.2 KB at most** (before coins: ≈ 0.9–1.1 KB and 1.6–1.9 KB; a coin group costs ~10 bytes because positions never travel). Tick time 1.8 ms mean, 2.6 ms p95. The previous uncompressed format sent every entity in the room at ≈ 7 KB for 8 players.

## Platform

`hello.platform` tells the server which build the client is. The schema accepts `web` or `poki` (`PLATFORMS` in `shared/src/protocol.ts`) and the field is optional, so older clients are `web`.

- The server does not trust the field alone. A cab plays as `poki` only when the hello says so **and** the socket is a portal embed: `CORS_ORIGINS` is set, the upgrade carried an `Origin` that matches it and that is not the server's own origin ([[Server#WebSocket origins]]). Anything else plays as `web`.
- Only a portal cab (`poki`) gets `shiftOver.bonus`: an opaque one-time token for the rewarded "double coins" claim, present when a public shift banked more than 0 Cab Coins. The client trades it at `POST /api/wallet/ad-bonus` ([[Server#Ad bonus]], [[Poki#Rewarded placements]]). Party shifts never carry one.

## Events

All events carry `net`, the cab they are about. Clients receive their own events, `joined`/`left`/`propBroken`/`propRestored` for everyone, and other events only when that cab (or the poach victim) is within 250 m. `shiftOver`, `wreck` and `driftStack` are the exceptions: they go only to the cab they are about, never to others (`eventVisible` in `server/src/game/snapshots.ts`). `shiftOver` can carry an ad-bonus token, so it must not reach rivals.

| `kind`             | Extra fields                                                                                                                                                                                                                                                                     |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `pickup`           | `customerId`, `destination`, `passenger`, `stops`                                                                                                                                                                                                                                |
| `dropoff`          | `rating`, `earned`, `timeBonus`, `passenger`, `tips`, `bonus`, `stopsLeft`, `next` (landmark index of the next drop-off, or null), `landmark` (index of the landmark delivered to), `comboMult?`, `streakBonus?`, `speedBonus?`, `rushHour?`, `event?`, `role?`, `reunionBonus?` |
| `fareFailed`       | –                                                                                                                                                                                                                                                                                |
| `tip`              | `tip` (`drift` \| `nearMiss` \| `air` \| `smash` \| `shortcut` \| `pinball`), `amount`, `combo`, `shortcut?` (the `Shortcut.id` of the run, set only on `shortcut` tips; the client looks up its name in the city data) — the Poach tip arrives in `poach.tip` instead           |
| `wreck`            | `amount` (`£3`), `bonus` (wreck bonus so far), `combo`                                                                                                                                                                                                                           |
| `driftStack`       | `stacks` (`1..5`), `bonus` (drift stack bonus so far)                                                                                                                                                                                                                            |
| `splash`           | –                                                                                                                                                                                                                                                                                |
| `poach`            | `victim`, `customerId`, `tip`, `bounty`, `cause` (`ram`), `instant?`, `queued?`, `revenge?`                                                                                                                                                                                      |
| `arrest`           | `victim`, `customerId`, `precinct` (precinct landmark index), `tip` — Police Cab arrests a Getaway Driver's robber into active seat #1 (`role: "arrested"`, locked in)                                                                                                           |
| `liveEventStarted` | `event` (`LiveEventKind`), `landmark`, `sites?` (landmark indices when multi-site) — broadcast globally when a London Live Event goes live                                                                                                                                       |
| `hotPotatoPassed`  | `victim`, `passes`, `jackpot`, `item` (`HotPotatoItem`) — broadcast globally whenever either Hot Potato fare is stolen/ejected (`net` is the new carrier or thief)                                                                                                               |
| `sirenPicked`      | `sirenId` — cab drove through a street Police Siren pickup (`policeSiren` 35 s)                                                                                                                                                                                                  |
| `getawayGadget`    | `item` (`ItemId`) — own-only notice when boarding/hijacking a robber grants a free getaway gadget                                                                                                                                                                                |
| `busPortalEntered` | `portalId` — cab drove through a Tourist Flood Red Bus Portal (`tourBus` 30 s)                                                                                                                                                                                                   |
| `tourScoop`        | `count`, `capacity`, `destination`, `x?`, `y?` — emitted within `INTEREST_RADIUS` when a Tour Bus scoops a kerb Tourist onto its top deck (triggers leaping Hop-On jumper)                                                                                                       |
| `tourSight`        | `landmark`, `riders`, `amount` — own-only landmark photo burst payout while cruising with Tourists                                                                                                                                                                               |
| `tourUnload`       | `landmark?`, `riders`, `earned`, `remaining?`, `crowdMult?`, `auto?` — Tour Bus hopped off matching riders at a Tour Stop (or auto-cashed out on timer end; triggers leaping Hop-Off jumpers)                                                                                    |
| `tourSteal`        | `victim`, `stolen`, `total`, `tip` — Tour Bus boost-rammed a rival Tour Bus and stole up to 2 Tourists directly                                                                                                                                                                  |
| `shakedown`        | `victim`, `money`, `coins` — boost-only takedown on a regular cab: the victim keeps its passenger, tips, combo and streak; the attacker gains the money and Cab Coins                                                                                                            |
| `bash`             | `target?`, `x`, `y`, `dx`, `dy` — cab launched a committed Bash lunge; delivered to `target` as well as viewers within `INTEREST_RADIUS` for lunge VFX and incoming warning                                                                                                      |
| `bashClash`        | `other`, `x`, `y` — simultaneous Mutual Bash collision between two lunging cabs; neither loses a fare                                                                                                                                                                            |
| `shockwave`        | `x`, `y`, `radius`, `cause?` (`"vault"`) — radial blast from Rocket Vault landing                                                                                                                                                                                                |
| `bumperPunt`       | `victim`, `x`, `y`, `bonus` — front-180° Super Bumper punt launching a rival away and applying 2 s forced `pinball`                                                                                                                                                              |
| `ankleBite`        | `victim`, `x`, `y`, `money`, `coins` — Micro Cab Ankle-Biter contact tripping a rival into a 0.8 s spin                                                                                                                                                                          |
| `pinballBounce`    | `x`, `y` — ricochet burst emitted while the Pinball Bomb `pinball` effect is active                                                                                                                                                                                              |
| `parcel`           | `item` — collected                                                                                                                                                                                                                                                               |
| `itemUsed`         | `item`                                                                                                                                                                                                                                                                           |
| `emote`            | `emote: QuickChatId` — quick-chat glyph or comic text sticker shown above the cab (8 free starters + 16 Cab Coin unlockables in `QUICK_CHAT_IDS`)                                                                                                                                |
| `coin`             | `site`, `coin` (index in the site), `amount` (Cab Coins) — collected                                                                                                                                                                                                             |
| `coinTrail`        | `site`, `amount` (Cab Coins) — trail bonus for collecting the whole group                                                                                                                                                                                                        |
| `missionDone`      | `mission` (goal id), `reward` (Cab Coins) — added to the shift wallet                                                                                                                                                                                                            |
| `midasCash`        | `x`, `y`, `money` — live match cash burst from Midas Smash                                                                                                                                                                                                                       |
| `tubeExpress`      | `fromX`, `fromY`, `toX`, `toY`, `duration` — Tube Express autopilot dash                                                                                                                                                                                                         |
| `escortBurst`      | `attacker`, `x`, `y` — Royal Escort wingman intercept spinning out a poacher                                                                                                                                                                                                     |
| `trapPlaced`       | `trap` (`oilSlick` \| `rocketSpring`), `x`, `y`                                                                                                                                                                                                                                  |
| `trapHit`          | `owner`, `trap` (`oilSlick` \| `rocketSpring`), `x`, `y`, `bonus`                                                                                                                                                                                                                |
| `spun`             | `cause` (`royalEscort` \| `ankleBite`)                                                                                                                                                                                                                                           |
| `shiftOver`        | `money`, `fares`, `poaches`, `rank`, `ranked`, `grade`, `payout`, `walletEarned` (Cab Coins: payout and shift wallet), `bonus?` (ad-bonus claim token, see [[#Platform]])                                                                                                        |
| `propBroken`       | `prop` (index into `city.props`), one event per prop, sent to everyone                                                                                                                                                                                                           |
| `propRestored`     | `prop`, no `net`, sent to everyone                                                                                                                                                                                                                                               |
| `joined`           | `player: RosterEntry`                                                                                                                                                                                                                                                            |
| `left`             | –                                                                                                                                                                                                                                                                                |

## City events

`GET /api/cities/:id/events?day=YYYY-MM-DD` returns `CityEventsResponse` `{ day, events: CityEvent[] }` (`shared/src/cityEvents.ts`). The client fetches it together with the base city ([[Client#Daily events]]). Events are picked on the server and never on the client.

| Status | When                                                                                                                                                                    |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `200`  | The day's events, `cache-control: no-store`.                                                                                                                            |
| `404`  | `{ error: "Unknown city" }` for an id outside `CITIES`; `{ error: "Unknown day" }` when `day` is malformed or not a real date, or is neither today nor yesterday (UTC). |
| `503`  | `{ error: "City data is not available yet" }` when the base city or the event pick fails.                                                                               |

Without `day` the route answers for today. Days are checked by `isAcceptedDay` and `isDayKey` (`server/src/cities/days.ts`). The day rule is the same for the WebSocket `hello`.

## Parties

Party messages share the socket with gameplay. `hello` carries either `city` (a public world, `london` only) or `party` (a party code, trimmed and uppercased by `parsePartyCode`). A `hello` with both or neither is rejected as `badMessage`. The server routes party messages to the party and gameplay messages to the round's world; `startShift` is ignored in a party round. Rules: [[Game Rules#Parties]]. Ownership and storage: [[Server#Parties]].

### HTTP

| Method | Path                 | Auth                      | Result                                                                                                                                                                                                                                                                     |
| ------ | -------------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POST` | `/api/parties`       | Bearer (guest or account) | `201 { code, ws }`. The caller becomes host. `401` without a valid session. `503 { error: "No party code available, try again" }` when 10 codes in a row are taken. Rate limit 5 per minute per IP.                                                                        |
| `GET`  | `/api/parties/:code` | –                         | `200 { code, phase, humans, locked, hostName, ws }`. `humans` counts every member, connected or not. `404 { error: "No party with that code. Check the link?" }` for a malformed code, an unknown code, or a party owned by another node. Rate limit 30 per minute per IP. |

`ws` is the WebSocket path of the node that owns the party. Today it is always `"/ws"`; the client resolves it against the page URL.

### Client → server

| `t`             | Fields                                                                           | Effect                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| --------------- | -------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `hello`         | `token`, `party`, `car`, `persona`, `platform?`                                  | Joins the party. Errors come back as `partyError`.                                                                                                                                                                                                                                                                                                                                                                                                                    |
| `partySettings` | `settings: { rounds, maps, bots, sharedClock, locked, gps, mood?, liveEvents? }` | Host only, in the room. Replaces the whole settings. `maps` has one entry per round: a district id or `random`. `sharedClock` is `null` (personal clocks) or one of `SHARED_CLOCK_CHOICES` seconds. `mood` is `"random"` or one of `CITY_MOODS` (`"sunny"`, `"sunset"`, `"wet"`). `liveEvents` defaults to `true` (enabling London Live Events per round; `false` disables live events). A non-host gets `onlyHost`; the host outside the room gets `alreadyStarted`. |
| `startParty`    | –                                                                                | Host only, in the room, with at least 2 connected members (`needPlayers` otherwise).                                                                                                                                                                                                                                                                                                                                                                                  |
| `kick`          | `id`                                                                             | Host only, in the room. The kicked id can't rejoin this party.                                                                                                                                                                                                                                                                                                                                                                                                        |
| `backToRoom`    | –                                                                                | Only accepted in `results`. Ignored in other phases. Who may send it: [[Game Rules#Disconnects and host]].                                                                                                                                                                                                                                                                                                                                                            |

### Server → client

| `t`            | Fields                                                                                                                                            | When                                                                                                                       |
| -------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| `partyState`   | `code`, `hostId`, `phase`, `settings`, `members: PartyMemberView[]`, `round`, `map`, `day` (`null` before the first round), `nextMap`, `endsInMs` | On every change, and every second during a round. `endsInMs` is the time until the phase ends, `null` in room and results. |
| `roundStart`   | `round`, `map`, `day`, `startTick`, `roundSeconds`                                                                                                | At the start of the countdown, before the round's `welcome`. `startTick` is the world tick of GO.                          |
| `roundEnd`     | `round`, `map`, `reason` (`clock` \| `hardCap` \| `abandoned`), `standings: { id, name, money, fares, grade, total }[]`                           | When the round ends. A `partyState` follows.                                                                               |
| `partyResults` | `standings: { id, name, car, place, total, rounds }[]`, sorted by total                                                                           | When the phase becomes `results`. Tied totals share a place (1, 1, 3).                                                     |
| `partyError`   | `code`, `message`                                                                                                                                 | Fatal codes also close the socket with `4404`.                                                                             |

`PartyMemberView` has `id`, `name`, `car`, `persona`, `connected`, `isHost`, `inRound`, `driving`, `roundMoney`, `rounds` and `total`. `rounds` holds the money of each round of this game so far, `null` where the member did not play; `total` is their sum.

### Errors and notices

The server sends `message` verbatim from `PARTY_ERRORS`. Clients quote it and never write their own copy.

| `code`           | `message`                                | Fatal |
| ---------------- | ---------------------------------------- | ----- |
| `full`           | This party is full (8 players max).      | yes   |
| `locked`         | The host has locked this party.          | yes   |
| `notFound`       | No party with that code. Check the link? | yes   |
| `kicked`         | The host removed you from this party.    | yes   |
| `onlyHost`       | Only the host can do that.               | no    |
| `needPlayers`    | You need at least 2 players to start.    | no    |
| `alreadyStarted` | The game has already started.            | no    |

`PARTY_NOTICES.endedEarly` is `Game ended early: not enough players left.` The client shows it on results after an `abandoned` round. The server never sends it.

### Close codes

| Code   | Meaning                                                                                                                                                     | Client                                                                                                                                                                             |
| ------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `4404` | Sent after a fatal `partyError`. The close reason is the error code.                                                                                        | Shows the error and stops reconnecting.                                                                                                                                            |
| `4409` | The same identity connected again, so this socket was replaced.                                                                                             | Shows "You're playing in another tab." and stops reconnecting.                                                                                                                     |
| `4403` | The `hello` named a paid cab the owner does not own. The server first sends `error carLocked` (`You don't own that cab`). The close reason is `car locked`. | Shows "You don't own that cab", stores the first cab (`CAR_IDS[0]`) in place of the locked one and returns to the landing screen. Terminal: never reconnects. The session is kept. |
| `1011` | The world stopped: its worker crashed or stopped answering. The server first sends `error badMessage` with `World stopped`.                                 | Reconnects like any other close and gets a fresh cab in a new world. See [[Server#WebSocket flow]].                                                                                |
| `1013` | The city is not available (data missing, or no world worker alive), or the server is shutting down.                                                         | Reconnects like any other close.                                                                                                                                                   |

Any other close reconnects with a delay that starts at 0.5 s, doubles, and caps at 8 s.

## Driving School

Driving School lessons run in the browser and send no WebSocket messages. Stars and payouts travel over HTTP. Rules: [[Game Rules#Driving School]]. Storage and payout: [[Server#Driving School]].

### HTTP

| Method | Path                  | Auth                      | Result                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------ | --------------------- | ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET`  | `/api/school`         | Bearer (guest or account) | `200 SchoolState { stars }`. `stars` has a count for each lesson id, `0` when the lesson has no star yet. `401` without a session.                                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| `POST` | `/api/school/results` | Bearer (guest or account) | Body `{ lesson, score }`, where `lesson` is `drift-slalom`, `bridge-jump` or `three-fares`. `200 { stars, paid, coins }`: `stars` after the result, `paid` the Cab Coins this call credited, `coins` the wallet balance. `400 { error: "Invalid result" }` for a body that is not an object, has no `lesson` string or has a `score` that is not a number. `400 { error: "Unknown lesson" }` for a well-shaped body whose `lesson` is not a known lesson id. `400 { error: "Impossible score" }` for a score outside the lesson's range. `401` without a session. Rate limit 30 per minute per IP. |

## Related

- [[Server]]
- [[Game Rules]]
- [[Client]]
