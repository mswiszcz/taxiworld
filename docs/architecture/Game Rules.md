---
tags:
  - architecture
  - gameplay
  - server
---

# Game Rules

The exact rules the [[Server]] simulation enforces, implementing [[Game Design Document]]. Tunable constants live in `shared/src/constants.ts` and `shared/src/effects.ts` (shared with the client); server-only values are named below with their source file.

> [!info] Units
> Distances in metres, times in seconds, money in pounds (rounded to pennies). The wallet is in **Cab Coins** (integers), see [[#Wallet]]. The simulation runs at `TICK_RATE` = 30 Hz. "Cabs" means human players and bots alike.

## Worlds

- One world holds at most `MAX_PLAYERS_PER_WORLD` = **60** humans. Parked (disconnected) humans count toward the cap during their grace period; bots never do.
- A joining player goes to the **fullest** live wave of the city that opened within `PUBLIC_ROUND.joinWindowSeconds` = **15 s** and still has room; otherwise a fresh public wave opens (waves past 15 s stay closed to new arrivals). A world with no humans left stops and is dropped.
- Bots fill every world to `WORLD_BOT_FILL` = **60** cabs (`MAX_PLAYERS_PER_WORLD`): bots = max(0, 60 − humans). As humans join (including late arrivals inside the 15 s join window), `RivalDirector.selectEvictionOrder` evicts off-screen idle non-Crown/non-VIP bots first, and bots return when a human leaves.
- Public waves rotate London's sky/lighting mood (`PUBLIC_MOOD_ROTATION` in `shared/src/moods.ts`: `"sunny"` Sunny London → `"sunset"` Golden Rush → `"wet"` Storm Drift) per newly opened wave (`Lobby.openWorld`, offset by round-window clock so fresh lobbies vary), sent on `welcome.mood` and announced with a shift-start perk banner. Each non-sunny mood adds a shared arcade driving perk (`applyMoodPhysics` on server + client predictor): **Golden Rush** (+15% passive nitro regen) and **Storm Drift** (0.82× slicker drift grip, +20% drift charge, +35% drift boost nitro). During Act 3 Rush Hour (final 30 s), the client boldly shifts `sunny`/`wet` 60% toward fiery `sunset` (preserving storm rain) and escalates sunset glow/fog intensity.

## Shifts

- Public waves spawn cabs in **4–5 Pack Start clusters** (`PACK_START` in `shared/src/constants.ts`, `selectClusterCenters` and `pickClusterSpawn` in `server/src/game/spawns.ts`) anchored on active corridor hubs (`mainStreetSpawns` filtered by `innerSpawnPoints`, avoiding `CAB_CLEARANCE` = **30 m** around waiting customers and `minCabSpacing` = **10 m** between cabs; Party and Hot Shift keep their existing placement), facing along the nearest non-pedestrian road, **already on shift** on the wave's synchronized `PUBLIC_ROUND.seconds` = **180 s** (`3:00`) clock (`FIRST_SHIFT_SECONDS`). Late joiners arriving at or after `PUBLIC_ROUND.hotDropThresholdSeconds` = **3 s** spawn into an active corridor hub cluster and receive a **Hot Drop** full nitro tank (`nitro = 1`, `welcome.hotDrop = true`).
- When the shared wave clock reaches 0 the shift ends for everyone on the exact same tick (no carried-fare overtime; the final 5 displayed seconds stretch progressively across `1.15 / 1.25 / 1.40 / 1.55 / 1.65` = **7.0 s** real via `FINAL_COUNTDOWN_REAL_DURATIONS` in `shared/src/countdown.ts`, with active fare timers scaled proportionally by `countdownClockRate` and `CUSTOMERS.lastMinuteBufferSeconds = 0`): `shiftOver { money, fares, poaches, rank, ranked, grade, payout, walletEarned, bonus?, firstShiftBonus?, coinBoostBonus?, testDrive?, podium? }`, and the cab stays in the world off shift (synchronized podium / results card). `rank` is the cab's position by money at the banking tick, counting the money earned on that tick (`positionByMoneyNow` in `server/src/game/rank.ts`), not the last [[#Live board]] snapshot; `ranked` counts cabs on shift (at least `rank`). `payout` is the [[#Shift payout]]; `walletEarned` is the Cab Coins collected this shift ([[#Wallet]]).
- `startShift` (ignored while on shift or after a 1-shift `testDrive`) re-queues the player through the lobby into a fresh public wave (excluding the finished world) on a fresh `NEXT_SHIFT_SECONDS` = **180 s** round (`requeuePublicWave` in `server/src/http/gameSocket.ts`), so rewarded-ad viewers never delay players clicking Next Round immediately. Money, fares, poaches, streak, held item, effects, shift wallet and stats reset, and a new [[#Missions|mission]] is picked.
- Bots start their next shift on the following tick.
- A new shift reserves no customer: the empty cab is surrounded by interested people (see [[#Interested people around empty cabs]]). Shift spawn points with a waiting customer within `CAB_CLEARANCE` = **30 m** are skipped (all spawns if none are clear).

### Persistence

A banked human shift is recorded through the `ShiftSink` (`game/progress.ts`). What is stored, and how, is in [[Server#Shift sink]]. In short: a shift row only for **accounts** with **money > 0**; a metrics row for every human shift, guests included; a wallet credit when the shift earned Cab Coins; challenge progress for every human shift. Bots are never recorded.

### Licence grade

| Grade | Money from |
| ----- | ---------- |
| E     | £0         |
| D     | £150       |
| C     | £325       |
| B     | £550       |
| A     | £850       |
| S     | £1200      |

`LICENCE_GRADES` and `nextLicenceGrade()`; computed by `licenceGrade()` in `server/src/game/rank.ts`. One table serves both shifts and drives the Results Card next-grade progress bar.

> [!note] Shift length
> Public shifts use synchronized 3:00 on-demand waves (`PUBLIC_ROUND.seconds` = `FIRST_SHIFT_SECONDS` = `NEXT_SHIFT_SECONDS` = **180 s**, **15 s** join window, progressive **7.0 s** final `5 → 0` countdown; party rounds default to **90 s**, hard cap **240 s**), ensuring everyone starts and finishes within the same wave and clearing Poki's 3-minute session target in a single round.

## Reconnect grace

- When a socket closes, the cab stays **parked** for `RECONNECT_GRACE_SECONDS` = **10 s**: handbrake on, no inputs, no pickups or parcels, shift clock still running. It stays solid and its passenger can still be poached.
- A `hello` with the same identity (same account, or the same guest token) within that time resumes the same cab and shift in the same world (`welcome.resumed = true`, `lastInputSeq` back to 0).
- After 10 s the cab disappears (`left` event). If it was on shift, the shift is **banked** (see [[#Persistence]]).
- A second connection for the same identity closes the first (`4409`), which parks the cab, and then resumes it.
- If its clock reaches zero while parked, it is banked as a full shift on the next tick.

## Customers

- Live count target = clamp(round(12 + 0.6 × cabs), 12, 120) (`CUSTOMERS`, `customerTarget()` in `server/src/game/customers.ts`). Refilled at the end of every tick. The people added around empty cabs (below) may lift the pool above the target, never above `CUSTOMERS.max` = **120**.
- When the world shrinks, surplus waiting customers are retired oldest first, but only those no cab can see (farther than 250 m from every cab) and never poached or ones still held for a cab; a hold that has expired no longer protects a customer.
- Each new customer picks a stop (a city spawn point with at least one destination ≥ **200 m** away):
  - **Surge zone** (`60 %` while a Surge is active): a stop within `SURGE.radius` = **120 m** of the active Surge landmark;
  - **Corridor gravity** (`CORRIDOR.pickupShare` = **55 %** on public waves when `CorridorDirector` is enabled): stops within `CORRIDOR.hubRadius` = **240 m** of the Act 1/Act 2 paired hubs, or in a **350–950 m** ring around the Act 3 Finale hub (`finalePickupMinDistance`–`finalePickupMaxDistance`), biasing destinations toward the opposite hub (`destinationGravity` = **70 %**) or Finale hub (`finaleGravity` = **85 %**);
  - **50 %** at a hotspot: a stop within **80 m** of a hotspot landmark (`CITY_HOTSPOTS`; London: `trafalgar-square`, `charing-cross`, `london-waterloo`, `leicester-square`, `covent-garden-market`, `parliament-square`, `piccadilly-circus`, `london-eye`);
  - **50 %** anywhere.
  - A category with no candidate falls back to anywhere; stops without a waiting customer are preferred.
- A new customer from the pool never appears **in sight** of a cab when avoidable (the view top-up below is the exception). A point is in sight of a cab when it is within `CUSTOMERS.aroundMin` = **40 m** of it, or within 250 m and at most `viewHalfAngle` = **60°** off the cab's heading (the chase camera's view; `inSight()`). Stops in sight of any cab are dropped from each category; if none is left, any stop at least `CAB_CLEARANCE` = **30 m** from every cab is used, and only when none is that clear may a closer one be used.

- **Viewpoint approaches.** A new customer's roll below `CUSTOMERS.approachShare` = **15 %** takes an open approach stop when one exists. A stop is open when no cab can see it and no waiting customer is on it. Only the approach spawn gets a forced destination, the viewpoint's landmark. Other spawns pick a destination at random. When no approach is open, the same roll falls through to the hotspot rule, so the 15 % comes out of the 50 % hotspot share only while an approach is open (`chooseStop` in `server/src/game/customers.ts`).
- **Approach stops** (`viewpointApproaches` in `shared/src/viewpoints.ts`, built for each city runtime in `server/src/game/simulation.ts`). Each London viewpoint in `LANDMARK_VIEWPOINTS` snaps to a road within 15 m. Candidate stops are spawn points at most 250 m away in a straight line and at least **200 m** (`CUSTOMERS.minFareDistance`) from the landmark's drop-off, nearest first. A stop qualifies when the road path from it to the viewpoint is 120 to 250 m long (`VIEWPOINT_ROUTE` `minLead`, `maxLead`), and the path to the drop-off passes within 15 m of the viewpoint with its travel direction within 30° of the viewpoint's heading (`turn`). The first qualifying stop is the approach. London has three viewpoints: two on `big-ben` (headings 276° and 177°) and one on `london-eye` (241°).

### Interested people around empty cabs

Once a second (`CustomerPool.refresh`), in this order:

1. **Re-roll.** Every customer spawned on a stop lives a random `lifetimeMin`–`lifetimeMax` = **20–40 s**. When that time is up it walks off (is removed) the first second it is out of sight of every cab (see above). Dropped passengers of a poach and customers still held for a cab never expire this way.
2. **View.** Every on-shift cab with no fare, bots included, wants at least `VIEW.target` = **2** interested, unheld waiting customers in its view: 25–110 m from it and within `VIEW.halfAngle` = **45°** of its heading. Missing ones spawn at the stop nearest the heading line that is at least `VIEW.spacing` = **15 m** from every waiting customer and at least `CAB_CLEARANCE` = **30 m** from every other cab; the cab's own road is allowed. When no such stop exists, nothing spawns. View spawns keep the normal lifetime and stay while in sight (`expire()`).
3. **Top up.** Every on-shift cab with no fare, bots included, wants `CUSTOMERS.aroundEmptyCab` = **4** waiting customers between `aroundMin` = **40 m** and `aroundMax` = **200 m** of it (view spawns count). Missing ones spawn on free stops in that band that are out of sight of every cab. The band is cut into six 60° sectors around the cab's heading; each new person goes to a random stop in a sector with the fewest people already, so they spread in different directions and the cab's own road holds at most one or two of them. When no such stop exists, or the pool is at `CUSTOMERS.max`, fewer appear.

Nobody is reserved for a cab. Ignored people disappear behind or beside the cab and new ones appear elsewhere along the roads around it, so the set keeps changing while the cab drives empty.

- Destination: a random landmark that has a drop-off point (see [[#Drop-off point]]) whose drop-off point is ≥ 200 m (`CUSTOMERS.minFareDistance`) from the stop in a straight line. That straight-line `distance`, stop to drop-off point, sets the pay. Landmarks without a drop-off point are never destinations.

## Passenger types

Every customer has a kind, `PassengerKind` in `shared/src/passengers.ts`. The roster is `PASSENGERS`. `regular` is the baseline; the other five change the timer, pay, physics or driving rules as set out below. All six kinds are open to every player from the start with no Rep-tier lock. The numbers are the values of the named constants.

| Kind (`PASSENGERS` key) | Label         | `share` | `timeFactor` | `fareFactor` | `tipFactor` |
| ----------------------- | ------------- | ------- | ------------ | ------------ | ----------- |
| `regular`               | Regular       | 38      | 1            | 1            | 1           |
| `impatient`             | In a Hurry    | 14      | 0.7          | 2.5          | 1           |
| `vip`                   | VIP           | 8       | 1            | 2            | 1           |
| `group`                 | Group         | 10      | 1            | 1            | 1           |
| `menace`                | Wrecking Crew | 15      | 1.1          | 1            | 1           |
| `drifter`               | Drift Sensei  | 15      | 1.1          | 1            | 1           |

`share` is a weight; the six weights add up to 100. Each kind's `pitch` string is shown on pickup (with a one-time `NEW!` tag the first time a player boards each specialist kind), in the fare readout and in How to play. A customer's colour on the client reflects their `PassengerKind` (`PASSENGER_HEX[passenger]` in `client/src/render/models/people.ts`), as does their badge.

### Open availability

- All six `PASSENGER_KINDS` spawn, appear in snapshots, and board identically for every cab in public worlds, bots, and Private Parties (no Street Rep tier filtering). `CustomerPool.spawnAt` still supports an optional `allowed` filter (`pickPassenger(random(), allowed)`), used only by unit tests; live worlds pass all six kinds.
- The first time a human client picks up each non-regular kind, `claimFirstPassengerPickup` (`client/src/app/storage.ts`) triggers a non-blocking `NEW!` tag and 1-line rule pitch on the pickup shout instead of a post-shift modal.

### Group legs

- A group wants `GROUP.minStops` = **2** or `GROUP.maxStops` = **3** stops in total, the first drop-off included, picked at random.
- Each later leg is a random landmark with a drop-off point that is not already in the group. Its drop-off point must be `GROUP.legMinDistance` = **200 m** to `GROUP.legMaxDistance` = **700 m** away in a straight line from the previous leg's drop-off. When no landmark fits, the group keeps the legs it has.
- A group with no later leg becomes `regular`.
- `stops` sent to clients = 1 + the number of later legs.
- A group is that many people: `stops` riders wait at the kerb and get in, and one gets out at each drop-off ([[Vehicles and Characters#Passenger]]). Purely visual: the fare is still one customer.
- Each leg is paid on its own straight-line distance.

### Pickup

- Fare time = the fare timer above × `PASSENGERS[kind].timeFactor`. A poached passenger keeps the time it had and gets no factor again.

### Tips

- Each style tip paid while carrying (drift, close shave, air, smash, shortcut) is multiplied by the fare's `tipFactor` and rounded to pennies, before it reaches the fare, the `tip` event and the stats. With `menace` (Wrecking Crew), `smash` tips are multiplied by `MENACE.smashTipMultiplier` = **3** and traffic hits never reset the combo.
- The Poach tip is never multiplied.

### Wrecking Crew (`menace`)

- Touching AI traffic never resets the combo while carrying `menace`.
- Each traffic hit flings the car `MENACE.knockFlingMultiplier` = **1.5×** harder (or `16 m/s` outward on low-kick touches).
- Once per `MENACE.knockCooldownSeconds` = **1 s** per traffic car, the cab gains `MENACE.knockMoney` = **£3** into `fare.bonus`, advances its combo, refills `MENACE.knockNitroRefill` = **0.10** nitro, and emits `wreck { net, amount, bonus, combo }`.

### Drift Sensei (`drifter`)

- `applyPassengerPhysics` (`shared/src/passengers.ts`, shared with client prediction) multiplies `driftGrip` by `DRIFTER.driftGripMultiplier` = **0.9** and `driftChargeFactor` by `DRIFTER.driftChargeMultiplier` = **1.35**.
- Each Tier-1 or Tier-2 Drift Mini-Turbo release increments `driftStacks` up to `DRIFTER.maxStacks` = **5**, setting `fare.bonus` to `roundCents(baseFare(distance) × DRIFTER.fareBonusPerRelease × stacks)` (`0.2` per stack, up to `+100 %`), and emits `driftStack { net, stacks, bonus }`.
- On mini-turbo release, solid on-shift non-unstoppable rivals within `DRIFTER.sparkRadius` = **6 m** behind the cab (with `DRIFTER.sparkCooldownSeconds` = **2 s** cooldown per victim) receive `DRIFTER.sparkSoapySeconds` = **0.35 s** of `soapy`.

### Drop-off pay

For each drop-off:

```
earned = roundCents(baseFare(distance) × fareFactor + tips + bonus)
```

- `bonus` is the Wrecking Crew bonus (`menace`), Drift Sensei stack bonus (`drifter`), or the group bonus (`group`). Other kinds have no bonus.
- Group bonus: `GROUP.bonusPerStop` = **£4** × stops, paid on the last drop-off only. Earlier drop-offs carry 0.
- Time bonus: under shared/synchronized clocks (all public waves and shared-clock parties) personal shift time bonus is **0**; instead `SPEED_BONUS[rating]` pays cash (**+30 % / +10 % / +0 %**) and a Speedy drop-off refills Nitro. Unshared party rounds still add `TIME_BONUS[rating]` (× `GROUP.timeBonusFactor` = **0.5** for a group).

### Group continuation

- After a leg is paid, a group fare with legs left continues.
- The next leg is the next landmark, with a new timer = time left = the route time from the previous drop-off to the next one (`legTime`). No kind factor is applied.
- Reset on every leg: tips, bonus, and the rating and time bonus used for that leg.
- Kept across legs: the combo, the shift clock, the time on board and the streak. A middle drop-off does not reset the combo.
- `stats.fares` and the mission check count only the last drop-off. `stats.speedy` counts every speedy leg.
- Failure ([[#Fare timer]]) ends the rest of the fare. Money from legs already paid stays. Unpaid legs are lost.

### Poaching a passenger

- The released passenger keeps its kind, its destination, its unpaid legs, and its carried time limit and time left.
- It loses the fare's tips, bonus and stack counters. The next pickup starts them fresh.

### VIP

While a cab carries a VIP fare:

- a ram needs closing speed `POACH.minClosingSpeed` × `VIP.closingSpeedFactor` = 12 × **0.5** = **6 m/s**;
- the victim's pickup immunity is `VIP.pickupImmunitySeconds` = **1 s** instead of `POACH.pickupImmunitySeconds` = **3 s**. Pigeon strikes use the same immunity.

A Juggernaut attacker still skips the closing speed. Brolly Shield, a Juggernaut victim and the 6 s victim cooldown still protect the passenger. The car's `vip` flag is set on the wire for every cab that carries a VIP ([[Protocol#Tuples]]), and rivals see a crown emblem over it ([[UI and VFX#Markers]]).

### Bots

A bot carrying a group goes to the current leg. Its goal is valid only while the fare's `destinationIndex` matches, so after each leg it plans to the next drop-off. Bots chase a VIP under the same rules as humans.

## Pickup

A cab picks up the **nearest** available waiting customer within `PICKUP_RADIUS` (**9 m**; rendered visually at `PICKUP_VISUAL_RADIUS` = **5 m** to leave a generous 4 m lucky buffer; **22 m** under Fare & Coin Magnet at any speed) when all hold:

- on shift, not parked, with no fare (street pickups require an empty cab; extra seats fill via poaching);
- speed < `STOPPED_SPEED` (**4.5 m/s**), or speed < `DRIFT_STOP_SPEED` (**7.5 m/s**) while the handbrake is held (a drift-stop; velocity snaps to 0 on pickup);
- **Zone brake assist:** while actively braking (`throttle < 0`) or holding the handbrake inside an eligible pickup or drop-off ring (`inStopZone`), braking force increases (`STOP_ZONE.brakeMultiplier` = **1.25×**), handbrake drag sharpens (`STOP_ZONE.handbrakeDrag` = **1.6**), and braking to zero engages an anti-reverse hold (`STOP_ZONE.antiReverseHoldSeconds` = **0.4 s**) so the cab stops crisply without accidentally backing out of the ring. Driving through at full throttle is unaffected.
- on the ground (`car.airborne` is false; `z` is absolute height, see [[Terrain and Physics]]);
- not out of its own time: an unshared clock at zero takes no pickups (`outOfOwnTime` in `server/src/game/simulation.ts`);
- not in the final **3 s** (`CUSTOMERS.pickupCutoffSeconds`): once an on-shift cab's `timeLeft <= 3 s`, street pickups are blocked, waiting customers are hidden in snapshots, and customer replenishment pauses when every active cab is in cutoff.

Cabs are checked slowest first, so when two qualify on the same tick the slower one wins (exact ties go to the earlier joiner). A customer reserved for another cab (poach priority, see [[#Poaching]]) is not available until the reservation ends.

On a fresh street pickup for a human cab (`!customer.carried && !cab.profile.bot`; never for bots or a poached/released customer), `pickFareDestination` (`shared/src/fareDestination.ts`) chooses a **forward-facing** destination at least **200 m** away (`CUSTOMERS.minFareDistance = CUSTOMERS.lastMinuteMinDistance = 200`) based on the cab's heading and initial road departure direction (`departureDot >= 0 && straightDot >= 0`) so players continue forward rather than turning around; if the customer's rolled destination already satisfies this (and any last-minute budget), it is kept (preserving viewpoint approaches). When `cab.timeLeft <= 60 s` (`CUSTOMERS.lastMinuteThresholdSeconds`), the destination is chosen to be finishable within `realSecondsRemaining(timeLeft)` (accounting for the stretched 7.0 s final 5-to-0 countdown, `lastMinuteOverheadSeconds = 2 s`, `lastMinuteBufferSeconds = 0 s`, effective cruise speed `carMaxSpeed × 0.66` or default `lastMinuteCruiseSpeed = 30 m/s`), never dropping below the **200 m** minimum distance, falling back to the closest landmark ≥ 200 m if all exceed the budget, and trimming Group `later` legs that will not fit. When `cab.timeLeft <= 30 s` (`CUSTOMERS.finalRideThresholdSeconds`), `pickFareDestination` ignores `preferredIndex` and picks the longest finishable ride ≥ 200 m so it barely fits in the remaining time, preferring forward destinations when they reach at least 90 % of the longest fitting route or leave `<= pickupCutoffSeconds` real seconds remaining. The chosen landmark index is sent in `pickup.destination`.

## Fare timer

```
fareTime = 1.10 × (route / 12.5 + 7.5)       (FARE_TIME in server/src/game/fareTime.ts)
```

`route` is the driving length in metres from the customer's position to the destination's **drop-off point** along the bot road graph (major, minor and service roads), plus the straight gaps from the customer to the road and from the road to the drop-off point. `route / 12.5 + 7.5` (`cruiseSpeed` **12.5 m/s**, `overheadSeconds` **7.5 s**) gives **10 %** slack on top (`extra`), making Speedy (> 50 % time left) a reward for clean apex driving and boost use rather than an automatic baseline. If the graph has no route, `route` = straight line × **1.35** (`detourFactor`). Fare times are computed at pickup and cached per city in `FareTimes`, a `Float64Array` indexed by stop index × landmark count + destination index (about 0.1 ms per first lookup on `london`; 1390 stops × 50 landmarks ≈ 0.56 MB).

The fare timer runs alongside the shift clock; at 0: `fareFailed`, the customer is gone and its tips are lost. A poached passenger keeps their `fareTime` and remaining time; the clock is frozen while they wait. Pay uses the straight-line `distance` from the stop to the drop-off point (see [[#Customers]] and [[#Dropoff]]).

At pickup, the time above is multiplied by the passenger kind's `timeFactor` ([[#Passenger types]]).

> [!example]
> A stop 600 m from its destination as the crow flies, 850 m by road, gives 1.10 × (850 / 12.5 + 7.5) = **83.1 s**.

## Dropoff

Stopped (same rules as pickup, including the handbrake drift-stop below `DRIFT_STOP_SPEED` **7.5 m/s**, snapping velocity to 0 on delivery) within `DROPOFF_RADIUS` (**14 m**) of the destination's **drop-off point**, not the landmark anchor itself. The rating comes from the fraction of fare time left:

| Rating   | Fare time left | Shared-clock cash bonus (`SPEED_BONUS`) | Party unshared time bonus |
| -------- | -------------- | --------------------------------------- | ------------------------- |
| `speedy` | > 50 %         | +30 % base fare + Nitro refill          | +12 s                     |
| `normal` | > 20 %         | +10 % base fare                         | +6 s                      |
| `slow`   | ≤ 20 %         | +0 %                                    | +2 s                      |

```
bonusPool = min(BONUS_POOL.maxMultiplier, 1 + (comboMult − 1) + streakBonus + speedBonus + rushBonus)
earned    = roundCents(baseFare(distance) × fareFactor × bonusPool + tips + bonus)
```

This is the regular fare. Live Event roles replace `PASSENGERS[kind].fareFactor`: `eventVip` pays `3×`, `robber` pays `3.5×`, `arrested` pays `3×` with a `£90` minimum booking bounty floor, and `hotPotato` pays `2.5×` plus its escalating `bonus` jackpot (`£25` base + `£25` per unique pass, capped at `£225`; `LIVE_EVENT_CONFIG` in `shared/src/liveEvents.ts`). `comboMultiplier` comes from `FARE_COMBO` (`1 + 0.15 × (combo − 1)`, capped at **2.5×**); `streakBonus` comes from `CAB_TIERS` (`0 / +15% / +35% / +60%`); `speedBonus` comes from `SPEED_BONUS` (`+30% / +10% / 0%`); and `rushBonus` is `RUSH_HOUR.fareBonus` (**+50%**) during the final `RUSH_HOUR.seconds` = **30 s** of the round. The additive bonus pool is capped at `BONUS_POOL.maxMultiplier` = **3.5×** before `tips` and `bonus`. Every kind multiplies the base by `fareFactor` and may add a bonus; see [[#Passenger types]] for the formula that applies to each drop-off.

### London Live Events, Paired Active Corridors & 3:00 Wave Schedule

Public 3:00 (**180 s**) waves combine **Paired Active Corridors** (`CorridorDirector` in `server/src/game/corridor.ts`, `CORRIDOR` in `shared/src/constants.ts`) with a choreographed event schedule (`LiveEventDirector` in `server/src/game/liveEvents.ts`, `LIVE_EVENTS` / `LIVE_EVENT_CONFIG` in `shared/src/liveEvents.ts`, `CHAOS_ORB_CONFIG` in `shared/src/chaosOrb.ts`; private parties toggle live events via `PartySettings.liveEvents`, default on):

- **Paired Active Corridors**: Act 1 (`0:00–1:15`) pairs two cross-city hotspot hubs (`600–1500 m` apart), Act 2 (`1:15–2:30`) rotates to a second distinct pair, and Act 3 (`2:30–3:00`) funnels pickups around (`350–950 m`) and into a Finale hub (`finaleGravity = 85 %`).
- **2:30 remaining (`elapsed = 30 s`) — Chaos Orb #1**: telegraphs for **10 s**, sits live for **15 s** (`40 s–55 s`).
- **2:00 remaining (`elapsed = 60 s`) — London Live Event**: telegraphs for **8 s** (soft-staggered by `2 s` if Chaos Orb #1 is still active), then runs a **35–40 s** live pickup window across four equal-weight families (`25%` each) scaled automatically to lobby size (`scaleLiveEvent` in `shared/src/liveEvents.ts`). Event customers support **priority empty-seat boarding**: a cab already carrying a fare with an empty seat (`< CAB_SEATS`) can board an Event VIP, Robber, or Hot Potato into active seat #1, pushing its existing active fare onto the front of `fareQueue`.
  - **Family A — Themed VIP Gatherings (25% total weight: Royal Wedding 7%, Diplomatic Delegation 6%, Red Carpet Premiere 6%, West End Gala 6%)**: scales up to **4 spaced venues** (`>= 450 m` apart) in 60-cab London waves (`1–3` on smaller maps), spawning **5** `eventVip` VIPs (`3×` base fare) per site plus a **Wave-2 refill** at `+15 s` (`vipRefillAfterSeconds`) to top up cleared venues. Bots wait `4 s` (`botEventVipDelaySeconds`) before grabbing event VIPs.
  - **Family B — Museum Heist (25% weight, landmarks: `national-gallery`, `royal-academy`, `london-transport-museum`, `burlington-arcade`, `two-temple-place`, `victoria-memorial`, `national-theatre`, `westminster-abbey`)**: scales up to **4 simultaneous heist sites** (`>= 450 m` apart) in 60-cab London waves with **4** Cartoon Robbers per site (`12–16` fugitives; `1` site × `3` on compact maps) plus up to **8–10** drive-through **Police Siren** pickups (`25–90 m` around each site, `5 m` pickup radius, placed `>= 20 m` clear of kerb robbers) that **respawn every 6 s** (`sirenRespawnSeconds`) up to `maxPoliceCabs = max(4, ceil(totalRobbers × 1.25))` (~20 Police Cabs in 60-cab waves). Bots wait `8 s` (`botRobberDelaySeconds`) and respect a `50%` bot cap (`botRoleCapShare`) on both robbers and sirens.
    - **Getaway Driver (board a Robber):** jumps to active seat #1 (max 1 kerb robber per cab, blocked while `policeSiren` is active), refills Nitro to `1.0`, grants **1 free Getaway Gadget** (`oilSlick`, `rocketSpring`, `vault`, or `superBumper`) if the item slot is empty, and broadcasts the cab's global `WANTED` location (`liveEvent.fugitives`) until delivered or busted.
    - **Police Cab (drive through a Siren):** requires an empty seat and no robber/arrested aboard; grants `policeSiren` for **35 s** (`mass × 1.5`, `maxSpeed × 1.08`, `accel × 1.15`, `nitroRegen × 1.5`, traffic parting & flinging at `24 m/s`, flashing red/blue strobe) plus `+0.5` Nitro. Boost-ramming a Getaway Driver **arrests** the robber (`arrest` event), pays `+£20` instant arrest tip + full Nitro, locks the robber (`role: "arrested"`, **non-poachable**) into active seat #1 routed to **Bow Street Police Museum** (`bow-street-police-museum`), and pays `3×` fare (minimum **£90** booking bounty) on drop-off. A Police Cab can hold **at most 1 arrested fugitive at a time** (cannot strip additional fugitives while hauling one).
    - **Rival Opportunist:** a non-police cab boost-ramming a Getaway Driver hijacks the robber to active seat #1 and receives full Nitro + 1 free Getaway Gadget (if its item slot is empty).
  - **Family C — Hot Potato: The Minister & The Red Briefcase (25% weight, landmarks: `parliament-square`, `downing-street`, `trafalgar-square`, `piccadilly-circus`, `leicester-square`, `covent-garden-market`, `charing-cross`)**: spawns **2 linked Hot Potato targets** (`hotPotatoItem`: `"minister"` 🎩 + `"briefcase"` 💼) at **2 spaced central landmarks** (`>= 320 m` apart; falls back to 1 on 2-landmark test maps), **both routed to the SAME farthest cross-city landmark** (picked from top 3 farthest landmarks via `pickHotPotatoDestination`) with a **40 s** kerb window (`hotPotatoDurationSeconds`; persists past 40 s while either target is carried or kerb-ejected).
    - **Solo Delivery & Reunion Bonus:** delivering either target solo pays `2.5×` fare + its escalating `bonus` jackpot (`£25` base + `£25`/unique pass, capped at `8` passes = **£225**). Delivering **BOTH The Minister & The Red Briefcase** in one cab unloads both in a single stop and adds a **Reunion Bonus** (`hotPotatoReunionBonus = max(£100, jackpotA + jackpotB)`, up to `+£450`)! Stealing from a double-loaded cab takes **1** Hot Potato fare, leaving the other aboard.
    - **Poach Window, Anti-Farming & Persistence:** every boost-ram steal swaps the target into active seat #1 (or ejects it onto the kerb if the attacker's seats are full), adds **`+5 s`** to `timeLeft`, emits `hotPotatoPassed`, and increments `passes` unless `attacker.net === hotPotatoLastVictim` (anti-farming bounce check); Hot Potato steals suppress `revengeBounty`. Uses `hotPotatoClosingFactor` (`0.6×`) and `hotPotatoPickupImmunitySeconds` (**2.0 s**), preserves `hotPotatoItem`, `hotPotatoPasses`, and `hotPotatoLastVictim` across kerb ejections, and gives carriers a beefed-up shakedown (`£15`, full Nitro, `14 m/s` lateral shove). Bots wait `6 s` and chase live carriers within `100 m`.
  - **Family D — Tourist Flood (25% weight, opt-in 8-seat Drive-Through Hop-On / Hop-Off Double-Decker Bus event)**: runs a **40 s** portal window (`touristFloodDurationSeconds`; persists past 40 s while any cab still has `tourBus` active so onboard riders can finish hopping off).
    - **Opt-In Red Double-Decker Bus Portals:** places up to **8 reusable glowing Red Bus Portals** (`2–8` scaled by lobby size, `6 m` drive-through radius, placed on London's OSM `city.data.busStops` with `260 m` spacing; bots capped to **30% of bots, max 14**). Driving through a portal morphs the cab into a Red Double-Decker (`tourBus` effect, **30 s** personal duration, `+0.5` Nitro, `mass × 2.5`, `maxSpeed × 1.05`, `accel × 1.1`, flings traffic at `24 m/s`, **NOT poach-proof**) and **immediately converts any active or queued fares** (including multi-stop groups, 1 Tourist per passenger/leg up to 8 seats, preserving their destinations) into onboard Tourists while clearing `cab.fare` / `cab.fareQueue` (`busPortalEntered` with optional `converted`). Boarding _new_ regular/event kerb fares and poaching regular/VIP fares (`ramPoaches`) are blocked while `tourBus` is active, and regular kerb pickup rings/emblems are hidden so only cyan Tourists & onboard Tour Stops pop visually.
    - **Multi-Stop Routes & Rolling Replenishment:** activates up to **8 spaced London Tour Stops** (`>= 280 m` apart; `3–8` scaled by lobby size). Each stop spawns **6** cyan kerb Tourists (`role: "tourist"`, ignored by regular cabs) split across **2–3 assigned destination Tour Stops** (`350–1,000 m` away via `pickTourSiteRoutes`), topped back up to 6 every **4 s** (`touristRefillIntervalSeconds`) whenever a stop drops below `3` waiting Tourists and has no active Tour Bus within `30 m`.
    - **Drive-Through Hop-On, Hop-Off & Photo Bursts:** cruising `<= 28 m/s` within `14 m` scoops kerb Tourists (`cab.tourDestinations`, up to **8 seats**, emitting `tourScoop` with destination + kerb position for leaping jumper animations). Running right _before_ scooping each tick, cruising `<= 32 m/s` within `18 m` of any landmark present in `cab.tourDestinations` hops off all matching riders simultaneously (`tourUnload`) for **`£10 × dropped × crowdMult`** (`tourHopOffPayout`, where `crowdMult = 1 + 0.12 × (totalAboardBeforeDrop - 1)`, up to **1.84×** at 8 aboard), plus `+0.35` Nitro (full `1.0` for `>= 3` dropped), `streak + 1`, and leaping disembark animations — allowing waiting Tourists at that same stop to hop on in the exact same sweep! Passing within `55 m` of any other landmark (`10 s` per-landmark cooldown, skipped on a landmark just hopped off at) pays `£2 × riders` (`tourSight`).
    - **Piñata Combat & Timer Auto-Unload:** if `tourBus` expires while still carrying Tourists, remaining riders auto-cash-out at `£5 × riders` (`tourUnload { auto: true }`). A Tour Bus boost-ramming another loaded Tour Bus transfers up to **2** real Tourist destination entries directly (`tourSteal` + poach tip); a regular cab boost-ramming a loaded Tour Bus earns a **£25** shakedown (`tourBusSpillMoney`) + **full Nitro (`1.0`)** and knocks **1** Tourist onto the kerb preserving its real destination (`2.5 s` victim re-scoop cooldown).
- **0:45 remaining (`elapsed = 135 s`) — Chaos Orb #2**: telegraphs for **10 s**, sits live for **15 s** (`145 s–160 s`), intentionally allowed to overlap early Act-3 Rush Hour.
- **0:30 remaining (`elapsed = 150 s`) — Act-3 Rush Hour**: fares add `+50 %` to the bonus pool (`RUSH_HOUR.fareBonus`) and style tips pay `RUSH_HOUR.tipMultiplier` = **1.5×**.
- Snapshots carry `e: LiveEventTuple | null` (`Snapshot.liveEvent`), rendered in-world as a nearest-site/portal/stop beacon (with GPS arrow, glowing road route ribbon, and primary `DestinationBeacon` routing Tour Buses straight to their nearest onboard Hop-Off stop), multi-site pulsing minimap zones (omitted on non-bus minimaps during Tourist Flood; numbered `count` badges on onboard Tour Stops for Tour Buses; off-disc fugitive rim markers capped to nearest 3), flashing Police Siren pickups, glowing Red Bus Portals & onboard Hop-Off rings, double-decker morphing (`JuggernautMorph`), leaping cyan Hop-On/Hop-Off jumpers, global `WANTED` fugitive beacons, dual Hot Potato carrier rings & `🎩🔥`/`💼🔥`/`🔥🔥` pills, `🚌 N/8` Tour Bus pills, top-center HUD banners, and themed drop-off callout badges (including `🔥🔥 REUNION JACKPOT!` and `× CROWD BONUS`).

On a last fare ([[#Shifts]]) the time bonus is 0 and a group fare does not continue to its next leg. The fare pays in full, because the overtime cut only applies to a shared clock.

### Drop-off point

`dropoffPoints(city, world, graph)` (`shared/src/dropoff.ts`) gives one point or `null` per landmark (same index), computed once per city from city data and the city's own `CollisionWorld` and bot `RoadGraph`, so server and client agree without any protocol change. The server computes it in `createCityRuntime` with the world and graph it already builds; the client computes it right after building the navigator's graph, after the first rendered frame. `Landmark.position` never moves: the renderer still finds the landmark's building by it.

- A spot **fits** a landmark when it is at most `MAX_DROPOFF_MOVE` (**60 m**) from the landmark, at least `BLOCKADE_KEEPOUT` (**15 m**) inside the perimeter hoarding and from every blockade, at least `DROPOFF_CLEARANCE` (**3 m** = largest cab radius 2.2 m + margin) from every wall (building footprints, hoarding, blockades) and not in water.
- A spot is **routed** when the nearest edge of the bots' `RoadGraph` (largest connected component of major/minor/service roads) is within reach and the straight line to it passes the graph's own clearance test.
- A spot is **walkable** when the straight line from the landmark to it, sampled every 2 m, never enters deep water (`CollisionWorld.isSubmerged`; bridge decks count as dry).
- If the landmark itself fits, is routed within 30 m (an open plaza or a road) and is walkable, the drop-off is the landmark.
- Otherwise it is the spot closest to the landmark on a drivable road's carriageway that fits, is walkable and is routed within the road's half width (+0.5 m). Candidates are sampled every 1 m along each road segment at the centreline and up to the kerb (half width − 2.5 m) on either side, so the near kerb wins when it qualifies.
- If no spot qualifies, the landmark has **no drop-off** (`null`) and is never a fare destination.

The server's drop-off check and the bots' target use the drop-off point; the client's beacon, objective arrow, route and minimap point at it too, while the landmark name and label stay.

| City (landmarks)   | Landmark is drop-off | Moved > 14 m | Max move | No drop-off |
| ------------------ | -------------------- | ------------ | -------- | ----------- |
| London (50)        | 40                   | 5            | 58 m     | 5           |
| Covent Garden (50) | 40                   | 3            | 55 m     | 7           |
| Soho (50)          | 38                   | 6            | 51 m     | 3           |
| Westminster (49)   | 37                   | 6            | 58 m     | 6           |

Measured on the November 2026 city files. Landmarks without a drop-off:

- London: Somerset House, Royal Opera House, Royal Festival Hall, Caxton Hall, White Cube Gallery.
- Covent Garden: Somerset House, Royal Opera House, Royal Festival Hall, Christine Schwarzman Square, Hayward Gallery, The Courtauld Gallery, Queen Elizabeth Hall.
- Soho: White Cube Gallery, Mall Galleries, National Police Memorial.
- Westminster: Royal Festival Hall, Mall Galleries, Old Admiralty Building, Mary Seacole, National Covid Memorial Wall, Skateboard Graveyard.

They sit on courtyard roads cut off from the road graph, beside a blockade or the hoarding, or on the South Bank, whose roads are not in the graph's largest component. Every city keeps at least 43 destinations.

After a drop-off nobody is reserved for the cab and nothing guides it: it is empty again, so it gets interested people around it (see [[#Interested people around empty cabs]]).

## Visible rank

### Streak tiers

Speedy and Normal dropoffs add 1 to the streak. A Slow dropoff, a failed fare or being poached drops the cab **one tier**: the streak falls to the lowest streak of the tier below.

| Streak | Tier     | Fare bonus (`bonus`) |
| ------ | -------- | -------------------- |
| 0–1    | `plain`  | +0 %                 |
| 2–3    | `chrome` | +15 %                |
| 4–6    | `gold`   | +35 %                |
| 7+     | `royal`  | +60 %                |

### Live board

Cabs on shift are ranked by current-shift money (ties: lower net id first). Every snapshot carries the top **5** (`LIVE_BOARD_SIZE`) and each client's own `rank` of `ranked`. Bots are included.

### Crown

The richest cab on shift with money > 0 wears the crown. It changes hands only when another cab has strictly more money. Poaching the crown cab pays a **£10** bounty (`POACH.crownBounty`).

## Poaching

Takedowns are **boost-only**. A cab is boost-attacking (`isBoostAttacking` in `server/src/game/poaching.ts`) while its nitro is burning, for `POACH.boostGraceSeconds` = **0.75 s** after a boost (nitro), a drift boost, Juggernaut, Kaiju, Siren Plow, Pinball, Tube Express, or Overdrive was active (`boostAttackUntil` on the cab, stamped in `stepCab`), or while those powers are active. An unboosted ram never poaches and never shakes down.

Cab-vs-cab collisions use **3D swept capsule CCD** (`sweptCarContact` and `resolveSweptCarPair` in `shared/src/physics.ts`) across every driving substep of the tick (respecting `VERTICAL_CLEARANCE` = **2.0 m**, resolving multi-cab pileups in chronological contact order, clamping post-bump positions against shore and walls, and guarding against 0-step grace ticks and splash teleports). Both directions are evaluated (`chooseTakedown` using contact-point impact velocities `ramImpactAt`) so an ineligible or slower cab never blocks a valid attacker (unstoppable > higher approach into the contact normal > poach > speed).

A boosted ram **steals a passenger outright** (`ramPoaches`) when, on the tick two cabs collide:

- the attacker is boost-attacking and moving toward the victim (or driving a Juggernaut/Kaiju while moving);
- the victim carries a VIP passenger (active or queued) or wears the [[#Crown]] — a regular fare is never fully stolen by a ram;
- closing speed ≥ **12 m/s** (× `VIP.closingSpeedFactor` for a VIP), OR high-speed boost tail-chase (attacker speed ≥ `POACH.minChaseSpeed` = **28 m/s** with closing ≥ `POACH.minChaseClosing` = **4 m/s**, scaled by perk/VIP factors), OR high-speed boost sideswipe (both attacker speed and relative speed ≥ `POACH.minSideswipeSpeed` = **18 m/s**, scaled by perk/VIP factors), OR the attacker drives a moving Juggernaut/Kaiju;
- the attacker is on shift and not parked; a bot attacker has not poached in the last **30 s**;
- the targeted passenger on the victim has been aboard long enough (**3 s**, **1 s** for a VIP), and the victim has no Juggernaut/Kaiju/Tube Express, drop-off shield, or recent **6 s** poach cooldown — see [[#Immunity shield]].

**Boost-attack slack & lag compensation:** For eligible boost-attack takedowns (never normal bumps), the server grants `POACH.attackHitboxSlack` = **0.25 m** capsule margin when sight-unblocked, and for human attackers sending `viewTick` (`PoseHistory`, capped at `POACH.maxLagCompSeconds` = **0.25 s**), rewinds non-teleported targets to the client's rendered interpolation tick (also sight-checked) so fast moving targets match what the driver sees on screen.

**Plow-through & pair-phasing:** When a boost-poach or boost-shakedown connects cleanly (not intercepted by Royal Escort), the attacker retains at least `POACH.attackerSpeedRetain` (**85 %**) of its pre-impact forward speed instead of bouncing to a stop, the victim retains `POACH.victimSpeedRetain` (**65 %**) speed plus a lateral shove (`POACH.victimLateralShove` = **11 m/s**; boosted on Bash hits to `BASH.victimSpeedRetain` = **55 %**, `BASH.victimLateralShove` = **18 m/s**, and a **3.0 m/s** vertical chassis hop `BASH.victimHopVz`), and cab-vs-cab collision between that pair phases for `POACH.pairPhaseSeconds` (**0.4 s**) so the attacker slices cleanly past without a next-tick double slam.

### Dedicated Bash / Yoink

In addition to passive high-speed boost-rams, drivers have a dedicated **Bash / Yoink** action (`BASH` in `shared/src/constants.ts`, logic in `shared/src/bash.ts`, triggered by `F` / Gamepad `A` / contextual touch `YOINK` button):

- **Cost & Cooldown:** Costs **0.15** Nitro (`BASH.nitroCost`, waived during Overdrive/Juggernaut/Kaiju) and starts a **3.0 s** cooldown (`BASH.cooldownSeconds`), synced via `SelfState.bashCooldown`. A successful Yoink or Shakedown immediately refills Nitro.
- **Lock-On & Committed Lunge:** Searches up to `BASH.lockRange` (**14 m**, +**2.5 m** for Big Tex's `batteringRam` perk) ahead and side-by-side (`minTargetCos = -0.35`, sight-checked against buildings and optionally lag-compensated via `viewTick`), prioritizing poachable VIP/Crown and Revenge targets. Launches a **0.35 s** directional lunge impulse (`BASH.lungeImpulse = 18 m/s`, min speed `26 m/s`, max `1.35×` maxSpeed) leading the target—or shunting in the steering direction if no target is locked—so victims can still evade physically via braking, drifting, or Nitro.
- **Mutual Clash:** If two cabs both have an active Bash lunge when they collide (and neither holds an unstoppable advantage), neither loses their fare—instead `resolveBashClash` bounces both apart at `BASH.clashBounceSpeed` (**18 m/s**), phases the pair for **0.45 s**, and emits `bashClash` (`CLASH!`).

A boosted ram that does not fully steal instead **shakes the victim down** (`ramShakedowns`, `Simulation.shakedown`): closing ≥ 12 m/s (or high-speed chase/sideswipe or moving Juggernaut attacker), attacker on shift and not parked (bots still respect their 30 s cooldown), victim on shift and not parked, victim without Juggernaut/Kaiju or drop-off shield, and at least `POACH.shakedownCooldownSeconds` = **6 s** since the victim was last poached or shaken down. The attacker gains `POACH.shakedownMoney` = **£12** and `POACH.shakedownCoins` = **5** Cab Coins, refills nitro, and marks the victim as its Revenge target; the victim keeps its passenger, tips, combo and streak tier. Event: `shakedown { net, victim, money, coins }`.

### Immunity shield

`isImmune(cab, now)` is true while a cab has Juggernaut active, was poached or shaken down within the last **6 s**, carries a passenger still inside its pickup immunity, or is inside its **3 s** drop-off approach shield (`POACH.dropoffShieldSeconds` = **3 s**). When a cab with an active fare comes within `POACH.dropoffShieldRadius` (**100 m**) of its current destination drop-off for the first time on that fare leg (`dropoffShieldTriggered`), it gains 3 s of immunity against poaches, shakedowns, and Drift Storm arcs (`isDropoffShielded`); Group fares reset the trigger on each leg. `canBePoached` is `victim.fare !== null && !isImmune(...)`. The server sends `immune` on every `CarView` (flag `64`); the client draws four rotating 3D glowing blue shields along a slim cyan orbit ring around any immune cab (own or remote, scaled to the vehicle morph). `boosting` (flag `128`) likewise reports `isBoostAttacking`.

Effect:

- **3-Seat Instant Yoink & Queued Legs:** Every cab has `CAB_SEATS` = **3** uniform passenger seats (a solo fare uses 1 seat; a Group uses `1 + later.length` seats). When `cause === "ram"`, the attacker still has shift clock time left (`!outOfOwnTime(attacker)`), and the stolen fare fits in the attacker's empty seats, it transfers directly into the attacker's cab (`instant: true`). If the attacker is empty, it becomes the active fare immediately; if the attacker already carries a fare, it stacks into the back-seat queue (`queued: true`, paused timer, `CarView.vip` immediately lights up if a VIP is queued) and promotes with a fresh route timer (keeping combo and streak) when the active fare finishes.
- **Single-Seat Steal:** When a stacked victim is poached, only one fare is stolen (VIP first, otherwise the last queued fare); any non-stolen fare stays aboard (promoting to active if the active fare was taken).
- Otherwise (no room left in the 3 seats, or shift clock expired), the passenger jumps out **4 m** from the victim towards the attacker as a waiting customer with the same destination, fare time and remaining time, and the attacker gets **1.5 s** priority on them.
- The victim loses the stolen fare's tips, its combo, and one streak tier, and marks the attacker as its **Revenge target** for `POACH.revengeWindowSeconds` = **45 s** (`SelfState.revengeTarget`, highlighted with a `REVENGE +£25` name tag and red/gold minimap dot).
- The attacker gets a **Poach** tip of `TIPS.poach.amount` (**£10**) × its combo multiplier ([[#Combo]]), the **£10** crown bounty when the victim wore the crown, and `POACH.revengeBounty` (**£25**) if the victim was the attacker's active Revenge target. All are paid straight into the attacker's money. `poaches` increments.
- Event: `poach { net, victim, customerId, tip, bounty, cause, instant?, queued?, revenge? }`.

A VIP passenger changes the ram threshold and the pickup immunity, and the released passenger keeps its kind and unpaid legs ([[#Passenger types]]).

Constants: `POACH` in `shared/src/constants.ts`; rules in `server/src/game/poaching.ts`.

## Parcels and items

- Parcels sit on random city spawn points. Count = clamp(round(20 + 0.4 × cabs), 20, 80) (`PARCELS`). Shrinking removes collected (respawning) parcels first.
- Driving within **3 m** of a parcel on shift with no item collects it (`parcel` event); it respawns at the same spot **20 s** later. A cab holds one item; parcels are ignored while holding one.
- The roll is weighted by poorness p = (rank − 1) / (ranked − 1), 0 for the richest cab and 1 for the poorest (0.5 when alone):

| Tier     | Weight at p = 0 | Weight at p = 1 |
| -------- | --------------- | --------------- |
| common   | 0.70            | 0.30            |
| uncommon | 0.25            | 0.35            |
| rare     | 0.05            | 0.35            |

Weights interpolate linearly; the item is uniform within its tier.

- `useItem` uses the held item on the next tick (`itemUsed` event) and only on shift.

| Item               | Tier     | Effect                                                                                                                                                                                                                                                                                                                                                               |
| ------------------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Fare & Coin Magnet | common   | `magnet` 8 s: coin reach 25 m (animated magnet pull toward cab), drive-by pickup/dropoff within 22 m at any speed.                                                                                                                                                                                                                                                   |
| Rocket Vault       | common   | Instant: launches airborne (`vz = 15 m/s`, forward boost up to 1.35× max speed) to clear traffic; slams on landing (18 m blast, no poach).                                                                                                                                                                                                                           |
| Micro Cab          | common   | `rc` 10 s: shrinks to a 0.5× RC buggy (`radius × 0.6`, `grip × 1.5`, `turnRate × 1.55`, `accel × 1.55`, `maxSpeed × 1.15`). **Ankle-Biter**: touching any rival (even Juggernaut/Kaiju) trips them into a 0.8 s `spin` (`cause: ankleBite`), bounces you clear, and pays +£12, +5 Cab Coins, and +35% nitro (2 s per-victim cooldown). Traffic bumps preserve combo. |
| Oil Slick          | common   | Trap (`dropBehind: 4.5 m`, radius 5.2 m, 45 s TTL, max 3/cab, 5 charges, 2 s per-cab cooldown): coats rival tyres with `oily` for 4.5 s (no spin — ~1.5× slicker than Soap Storm) and pays +£10 prank bonus.                                                                                                                                                         |
| Super Bumper       | uncommon | `superBumper` 7 s: front-180° inflatable neon bumper (`mass × 3`). Front contact keeps your momentum, flings traffic (36 m/s, +£3 smash tip), and punts rivals away at 40 m/s (+`vz = 5`) with 2 s forced bouncy `pinball` (no free victim tips/nitro) and +£6 punt bonus (0.65 s per-victim cooldown). Traffic bumps preserve combo.                                |
| Overdrive Ghost    | uncommon | `overdrive` 6 s: max speed x1.45, acceleration x2.2, nitro held full, phases through traffic with near-miss tips.                                                                                                                                                                                                                                                    |
| Midas Smash        | uncommon | `midas` 8 s: props (+£4), shaves (+£3), shakedowns (+£8), and cash drops (+£3) pay live match £ (+£2 gold tips) with cash explosions instead of debris.                                                                                                                                                                                                              |
| Rocket Spring      | uncommon | Trap (`dropBehind: 4.2 m`, radius 3.2 m, 35 s TTL, max 2/cab, 2 charges, 2 s per-cab cooldown): launches rivals forward & airborne (`forwardKick = 26 m/s`, `vz = 19 m/s`, no spin) and pays +£10 bonus.                                                                                                                                                             |
| Juggernaut Bus     | rare     | `juggernaut` 7 s: mass x4, immovable in bumps, smashes traffic/props without slowing, +£3 smash tip, poach-proof.                                                                                                                                                                                                                                                    |
| Royal Escort       | rare     | `royalEscort` 8 s: kerb-parts traffic, twin holo wingmen sweep coins/props (5.5 m) and fling traffic/rivals, intercepts 1 poacher (`escortBurst`).                                                                                                                                                                                                                   |
| Tube Express       | rare     | `tubeExpress` ~2.2 s: autopilot hyper-dash (up to 220 m along roads), flings traffic, poach-proof, exits at 0.9× max speed +40% nitro.                                                                                                                                                                                                                               |
| Drift Storm        | rare     | `driftStorm` 8 s: 2× drift boost charge, holds combo on traffic bumps, and zaps nearby rivals/traffic with lightning arcs while drifting.                                                                                                                                                                                                                            |

### Effects on physics

`applyEffects(spec, input, effects)` in `shared/src/effects.ts` turns active effects into a modified `CarSpec` and `DriveInput` before `stepCar`; the client uses the same function for prediction.

| Effect        | Modifier                                                                                                           |
| ------------- | ------------------------------------------------------------------------------------------------------------------ |
| `juggernaut`  | `mass x 4`                                                                                                         |
| `overdrive`   | max speed x1.45, acceleration x2.2                                                                                 |
| `spin`        | throttle 0, handbrake on, steer = ±1 following sign(sin(remaining × 2π × 1.5))                                     |
| `pinball`     | wall restitution 1.25, zero wall friction, bounce speed clamped, nitro refill                                      |
| `kaiju`       | `mass × 4`, `radius × 1.4` (1.85× visual scale, poach-proof, flings traffic)                                       |
| `rc`          | `radius × 0.6`, `grip × 1.5`, `driftGrip × 1.5`, turn rate ×1.55, accel ×1.55, max speed ×1.15 (0.5× visual scale) |
| `superBumper` | `mass × 3` (front-180° punt & traffic fling)                                                                       |
| `oily`        | `grip × 0.05`, `driftGrip × 0.06`, turn rate ×1.5, braking ×0.3, coasting glide (overrides `soapy`)                |
| `soapy`       | `grip × 0.08`, `driftGrip × 0.1`, turn rate ×1.35, braking ×0.45, coasting glide                                   |
| `sirenPlow`   | `mass × 2.5`, max speed ×1.15, accel ×1.25, traffic yields & flings aside                                          |
| `hyper`       | max speed ×2.0, acceleration ×1.6, nitro regen ×3                                                                  |
| `hyperGrip`   | `hyper` modifiers + `grip × 1.45`, `driftGrip × 1.45`, phases through traffic                                      |
| `lowGrav`     | `gravityFactor = 0.42` (big air off ramps/crests)                                                                  |
| `tubeExpress` | autopilot hyper-dash along road path (`tubeExpress = true`)                                                        |
| `driftStorm`  | `driftChargeFactor = 2`                                                                                            |
| `policeSiren` | `mass × 1.5`, max speed ×1.08, accel ×1.15, nitro regen ×1.5, traffic yields/flings                                |
| `tourBus`     | `mass × 2.5`, max speed ×1.05, accel ×1.1, traffic flings aside (`24 m/s`, not poach-proof)                        |

Effects tick down at the end of each tick and are re-applied rather than stacked when gained again (the longer remaining time wins).

### Chaos Orbs

Fixed London Chaos Orb pedestals (`ChaosOrbDirector` and `resolveChaosPedestal` in `shared/src/chaosOrb.ts`, 3D models in `client/public/models/chaos_orbs.glb`) fire at `2:30` (`elapsed = 30 s`) and `0:45` (`elapsed = 135 s`) in public 3:00 waves, telegraph for **10 s**, sit live for **15 s**, award **+£75 + full nitro** on claim, and trigger a **3 s** wind-up before running. London uses three tuned landmarks (`Jubilee Jump Bridge` mid-air between the two jump ramps at `height: 31.2 m` requiring a jump within `±8.5 m` of orb height `z`, `National Gallery Plaza` in front of the portico, and the octagonal green pad at `Big Ben Park`; solo Westminster uses `Jubilee Jump Bridge` and `Big Ben Park`):

| Chaos Orb      | Duration | Global Twist                                                                                      | Claimer Perk                                                           |
| -------------- | -------- | ------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------- |
| Pinball Bomb   | 10 s     | Rivals get `pinball` bounce physics                                                               | `kaiju` Giant Cab                                                      |
| Rush Hour      | 12 s     | `2×` traffic density near players AND `2×` runaway traffic speed (ignores cab stop)               | `sirenPlow` (yields/flings traffic)                                    |
| Hyper London   | 12 s     | Rivals get `hyper` (`2.0×` speed, `1.6×` accel, `3×` nitro regen)                                 | `hyperGrip` (`2.0×` speed, `1.75×` accel, `1.45×` grip, traffic phase) |
| Soap Storm     | 12 s     | Rivals get extra-slippery `soapy` sliding physics + foamy road shader & bubbles                   | Crisp grip + `2×` fare payout                                          |
| Low-Grav Quake | 12 s     | Swaying buildings + `2 s` traffic tremors + rivals get `lowGrav` (`0.42×` gravity, `2×` air tips) | Heavy Shocks (normal gravity + nitro & speed boost on tremors)         |

## Tips

Tips are paid only while carrying a fare (except the Poach tip, above). They accumulate in `fare.tips`, pay out at dropoff and are lost if the fare fails or is poached.

Style events refill nitro (`styleRefill`), with or without a fare. ([[#Passenger types]], [[#Nitro]]).

| Tip                      | Trigger                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | Base |
| ------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| Drift (`drift`)          | Physics `drifting` held continuously for ≥ 0.8 s; awarded on the tick the drift ends.                                                                                                                                                                                                                                                                                                                                                                                                                                            | 1.5  |
| Close Shave (`nearMiss`) | Another cab or traffic car comes within 1.5 m of the cab (`TIPS.nearMiss.distance`, metres of air between the two capsule bodies, measured with `carContact` and that much slack, each obstacle with its own body, a bus with the bus body) while the cab is going ≥ 15 m/s at some point during that pass, and the pass ends without the two touching. A touch is a capsule contact ([[Terrain and Physics#Car pairs]]). A car in the next lane counts; one two lanes away does not. Each obstacle pays at most once every 2 s. | 2    |
| Air Time (`air`)         | A flight that began with a physics `launched` (terrain crest or ramp) lands after ≥ 0.5 s airborne.                                                                                                                                                                                                                                                                                                                                                                                                                              | 1.5  |
| Air Stunt (`stunt`)      | Landing cleanly after one or more 1-button mid-air stunts (`Space` / `B` / `FLIP!` while airborne). Payout multiplies by the number of chained stunts landed; doubled during Low-Grav Quake.                                                                                                                                                                                                                                                                                                                                     | 2    |
| Smash (`smash`)          | The cab breaks one or more street props (stall, bin, bollard) or ad slots (billboard, post) in a tick; one tip per tick.                                                                                                                                                                                                                                                                                                                                                                                                         | 0.5  |
| Poach (`poach`)          | See [[#Poaching]].                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | 10   |
| Shortcut (`shortcut`)    | A clean run through one of London's named shortcuts, with a fare aboard. See [[#Shortcuts]].                                                                                                                                                                                                                                                                                                                                                                                                                                     | 4    |
| Pinball (`pinball`)      | Wall, traffic, or cab ricochet while `pinball` is active (0.45 s cooldown).                                                                                                                                                                                                                                                                                                                                                                                                                                                      | 2    |

### Combo

A tip within `COMBO_WINDOW_SECONDS` = **5 s** of the previous one raises the combo count by 1; otherwise it restarts at 1.

```
tipMultiplier  = min(3, 1 + 0.25 × (combo − 1))
tipAmount      = base × tipMultiplier                 (rounded to pennies)
fareMultiplier = min(2.5, 1 + 0.15 × (combo − 1))     (FARE_COMBO, applied to base fare on dropoff)
```

The combo resets when the cab touches a **traffic** car, splashes into deep water, its fare ends (dropoff, failure, shift over) or it is poached. Wall hits and cab-vs-cab contact do not reset it.

Constants: `COMBO_WINDOW_SECONDS`, `COMBO_STEP`, `MAX_COMBO_MULTIPLIER`, `NEAR_MISS_COOLDOWN_SECONDS` in `server/src/game/tips.ts`.

## Shortcuts

Ten named shortcuts sit in London. Each is a hand-authored path that the road graph does not contain. The set is two split cantilevered Thames bridge jumps (`jubilee-leap`, `temple-leap`), one St James's Park footbridge (`birdcage-cut`), two opposing St James's Park lake jumps (`mall-leap`, `duck-island-leap`), three passages through buildings, a kicker ramp and a barrier slalom. The paths are `CityData.shortcuts` in `shared/data/london.json`, authored in `tools/mapgen/overlays/london.ts` ([[City Pipeline#Overlay]]). Districts have none, because only London has an overlay.

| Shortcut                                | Place                                                                                      | Risk                                                                                                           | Path                 | Time limit |
| --------------------------------------- | ------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------- | -------------------- | ---------- |
| Jubilee Leap (`jubilee-leap`)           | Belvedere Road to Victoria Embankment (opposing cantilevered half-bridges + ramps)         | Two-way jump: reach ~90 mph off either ramp to clear the 40 m Thames gap onto the far deck; short jumps splash | 405 m, 2 checkpoints | 41 s       |
| Temple Leap (`temple-leap`)             | Victoria Embankment at Temple to Upper Ground (opposing cantilevered half-bridges + ramps) | Two-way jump: reach ~90 mph off either ramp to clear the 40 m Thames gap onto the far deck; short jumps splash | 427 m, 2 checkpoints | 43 s       |
| Mall Leap (`mall-leap`)                 | St James's Park Lake west half (bank ramp, N → S)                                          | One-way jump: clear the lake at speed; short jumps splash                                                      | 127 m, 1 checkpoint  | 13 s       |
| Birdcage Cut (`birdcage-cut`)           | Blue Bridge footway                                                                        | Open deck, no rails: leaving it over the water splashes                                                        | 338 m, 1 checkpoint  | 34 s       |
| Duck Island Leap (`duck-island-leap`)   | St James's Park Lake east half (cantilevered pier + ramp, S → N)                           | One-way jump: reach ~90 mph off the pier ramp to clear the wide east lake; short jumps splash                  | 150 m, 1 checkpoint  | 16 s       |
| Horse Guards Arch (`horse-guards-arch`) | Whitehall to Horse Guards Parade, through the arch                                         | Passage 6 m wide between solid walls; a cab is up to 4.4 m across                                              | 180 m, 1 checkpoint  | 18 s       |
| Somerset Court (`somerset-court`)       | Somerset House courtyard, Strand to Lancaster Place                                        | Two gateways 6 m wide between solid walls                                                                      | 142 m, 2 checkpoints | 15 s       |
| Beadle Run (`beadle-run`)               | Burlington Arcade, Piccadilly to Burlington Gardens                                        | A corridor 6 m wide between solid walls, no room to pass                                                       | 185 m, 1 checkpoint  | 19 s       |
| Embankment Steps (`embankment-steps`)   | Buckingham Street to Victoria Embankment Gardens                                           | A kicker ramp on the path: the jump                                                                            | 189 m, 1 checkpoint  | 19 s       |
| Chinatown Gate (`chinatown-gate`)       | Gerrard Street                                                                             | `noSmash`: twelve barriers in four blocks to weave past; smashing one voids the run                            | 160 m, 1 checkpoint  | 17 s       |

### Run rules

- A run starts when a cab crosses either end gate (or gate 0 only when `Shortcut.oneWay` is `true`). The cab then crosses the remaining gates in path order, checkpoints included. Crossing the far end gate completes it. Two-way shortcuts work in both directions; `oneWay` jump shortcuts work only from the launch approach to the landing bank.
- Gates crossed in one step are taken nearest first, measured from where the cab was on the previous step (`crossedGates`, `server/src/game/shortcuts.ts`).
- Crossing an end gate that is not the run's next gate starts a new run from that gate. Crossing the start gate again restarts the clock. A checkpoint crossed out of order does nothing.
- The time limit is the shortcut's `maxSeconds`, counted from the start gate. The mapgen value is the path length divided by 10 m/s, rounded up.
- A run is void when the cab splashes, when its car state is replaced (the tracker compares the car object), when the time limit passes, or, on a `noSmash` shortcut, when any `smashed` entry appears in a step. A splash on the completing step also voids it.
- A reconnect keeps the run.

### Pay rules

- A tip needs a fare aboard when the run completes. A run that started before pickup still pays. With no fare there is no tip and no event.
- Each customer is paid once per shortcut per cab. The cab remembers only the customer it last paid: paying a different customer clears the record, so a customer who comes back later can be paid again once the 60 s cooldown has passed.
- Each shortcut has a **60 s** cooldown per cab. It applies across customers: a new customer 59 s after a payment is refused.
- Amount: `TIPS.shortcut.amount` = **£4**, times the passenger's tip factor, rounded to pennies, then the combo multiplier. A paid shortcut refills `styleRefill` of nitro and counts toward the combo like the other tips.
- A group fare pays once for the whole group, because the group keeps one customer id across its legs.
- The tip goes onto the fare's tips, so it is lost if the fare fails or is poached.
- Event: `tip` with `tip: "shortcut"`, `amount`, `combo` and `shortcut: <id>` ([[Protocol#Events]]).

### Bots and parties

- Bots never run shortcuts: `shortcutTracker` returns nothing for a bot, so bots pay no tip. Bot routes and traffic ignore shortcuts too ([[Navigation#Shortcuts]]).
- Party rounds on "All of Central London" use the London data, so human cabs there run shortcuts. Party rounds on a district do not.

### Marking and keep-out

- Traffic cones stand at both ends of every gate, checkpoints included ([[UI and VFX#Markers]]).
- A shut street or roadworks stretch never comes within **30 m** of an end gate's midpoint (checkpoints do not count) (`SHORTCUT_GATE_KEEPOUT`, `shared/src/cityEvents.ts`).

## Coins

Constants: `COINS` in `shared/src/constants.ts`; pay: `WALLET` in `shared/src/economy.ts`. Placement: `coinSites()` in `shared/src/coins.ts` (shared so the client rebuilds the same list); field and pay: `CoinField` in `server/src/game/coins.ts`.

### Sites

`coinSites(city, world)` is deterministic: the same city data gives the same numbered list (`site.index`) on server and client. In order:

1. **Ramp rings**: one per ramp; for one-way ramps, centred 5 m past the ramp's far end along its heading, `ringLift` 2.2 m above the ramp lip (kept even over shallow water so fountain jumps hang their ring mid-air over the pool); for street speed bumps (`style: "bump"`), centred directly above the bump's crest at `bridgeRingLift` (1.9 m) above the peak; 8 coins on a 1.6 m circle in the vertical plane across the ramp.
2. **Bridge rings**: one per non-pedestrian bridge road at its mid-length, centred 1.9 m above the deck.
3. **Trails** on `major`, then `minor`, non-bridge roads: the road is split into ⌊length / 140⌋ chunks (at least 1); each chunk gets one trail centred on it, 5–9 coins (position hash) 6 m apart on the centre line, fewer when the chunk minus 10 m at each end cannot fit them, none when fewer than 5 fit. Coins hover 1 m above the ground (ramps included, decks above ignored). A trail is dropped if any coin is within 1 m of a wall or in water.

A site whose anchor (ring centre or trail middle) is within 40 m of an earlier site is skipped. London: 375 sites (39 ramp, 9 bridge, 130 major, 197 minor), 2549 coins, ~30 ms to build.

### Active groups

- Target = clamp(round(30 + 0.8 × cabs), 30, 120) groups (`coinTarget`), refilled at the end of every tick.
- New groups pick an inactive site by weight: ramp and bridge rings 3, major trails 2, minor trails 1, ×3 when the anchor is within 250 m of a hotspot landmark.
- Shrinking retires the most recent group no cab has within 250 m (`INTEREST_RADIUS`), otherwise the most recent one.

### Collecting

Each tick, after parcels, every cab **on shift and not parked** collects every present coin where:

- horizontal distance from the cab centre ≤ cab `radius` + 0.8 m (`reach`), and
- |`car.z` + 0.7 (`bodyLift`) − coin height| ≤ 1.6 m (`verticalReach`), so a cab in the air still collects coins it flies through.

Each coin pays `WALLET.coin` = **1 Cab Coin** into the shift wallet, not `money` and not tips; nothing is lost on a failed fare. It emits `coin { net, site, coin, amount }` with `amount` in Cab Coins. A collected coin respawns `respawnSeconds` = **25 s** later.

### Trail bonus

A group tracks one run: the cab that took its first coin while every coin was present. The run continues while the same cab takes the next coin within `trailGapSeconds` = **2 s** of the previous one; another cab taking a coin, or a longer gap, ends it. When the run's count reaches the group's coin count, that cab gets `WALLET.trailBonus` = **5 Cab Coins** (`coinTrail { net, site, amount }`). A ring flown through in one tick pays at once.

The `coins` stat (used by [[#Missions]] and [[#Challenges]]) adds every Cab Coin paid this way, trail bonus included.

## Water

Ending a tick on **deep** water (not a bridge) triggers `splash`: the cab respawns at the nearest spawn point, at rest, facing along the nearest road. In synchronized public rounds (and shared-clock parties) it subtracts `SPLASH_PENALTY_SECONDS` = **3 s** from the active fare timer rather than desyncing the shared shift clock; in unshared party rounds it subtracts 3 s from `cab.timeLeft` (never below 0). The fare continues; the combo resets. Deep water is any water area of at least `DEEP_WATER_M2` = **2000 m²**: the Thames and St James's Park lake.

**Shallow** water (fountains and ornamental pools, such as the two in Trafalgar Square) never resets the cab and costs no time: the cab drives through and only slows down (see [[Terrain and Physics]]). No event is sent.

## Street props

Smashable props are per world: each world owns its own `CollisionWorld`. A prop broken by a cab (`propBroken { net, prop }`, one per prop, sent to every client) is restored after `PROP_RESPAWN_SECONDS` = **30 s** (`propRestored { prop }`). `welcome.brokenProps` lists the props broken at join time. Ramps never break. The cones in front of a blockade and the triangular warning signs at a speed bump are smashable props too (derived per session, see [[City Pipeline#Daily events]]), so both fly apart when hit and regrow with the rest.

Billboards and posts ([[Advertising]]) break the same way: hitting a billboard leg or a post breaks the whole slot. They share the prop key space: a slot's key is `adSlotProp(id)` = `-1 - id`, so it never collides with a prop index (≥ 0). A broken slot stops blocking, is hidden on every client and records no impressions until restored. Wall murals never break.

## Daily events

- A shut street (protest, collapsed road) is closed across its full width. Customers, parcels and fare-time stops never spawn within 14 m of it (`SHUT_SPAWN_KEEPOUT`).
- A fare's time limit comes from the day's road graph (`FareTimes` in `createCityRuntime`), so a detour around a closure raises the limit.
- Roadworks never block a route. Their cones and barriers break like other street props (below).
- AI traffic lanes are dropped where any point lies inside an event stretch, roadworks included, and cut at blockades and roadworks ends (`RoadNetwork`, `server/src/game/roadNetwork.ts`).

## Traffic

- Main roads carry one AI car per 75 m of linked lane and side roads one per 225 m (`TRAFFIC_METRES_PER_CAR`), at most `TRAFFIC_MAX_CARS` (800) per world (London 461). It was one per 150 m before Phase 3, one per 75 m everywhere for a while, and was reduced to this split after the user's playtest, 2026-12-06, because it felt too dense and hard to move around. A car is in view on about 60 % of close-chase frames on major roads; cruise speed uniform in 8–14 m/s, slower on climbs, crests and bends and behind slower cars; offset `min(width / 4, 2)` m left of the centre line. Details in [[Server#Traffic]].
- Height: the bridge deck (`groundHeight`) on bridge roads, otherwise `groundHeight(x, y, terrainHeight(x, y) + DECK_STEP)` so traffic drives up and over street speed bumps while staying underneath overhead bridge decks.
- At a road end they continue onto a random road whose endpoint is within 2 m, never straight back and never against a one-way road; at a two-way dead end they U-turn, at a one-way dead end they respawn at least 150 m from every cab.
- Hit by a cab, a traffic car gets **knocked** (details in [[Server#Knocks]]): it takes its share of the impulse as a light car (mass 0.8 against cab masses 0.9–1.4), flung `1.3 + 0.06 × kick` times harder (`TRAFFIC_FLING`, capped at 45 m/s), spins in proportion to how far off its centre line the hit lands, lifts and bounces, slides to a stop within 1.2 s and then steers back onto its lane and drives on. A hard T-bone that throws it 10 m off its lane is back in lane in about 3.5 s.
- The cab takes the other share: a glancing hit costs it far less speed than the old immovable traffic did, a head-on at speed still stops it hard.
- A touch that would change the traffic car's velocity by less than 1.5 m/s does not knock it: the car stays kinematic and pushes the cab away (`resolveCarPair` with mass 1000). The same holds for a cab on a stopped queue.
- A knocked car that slides into another traffic car knocks that one too; walls stop it.

## Player names

Every build shares one player pool, so a name typed anywhere shows above cabs and on leaderboards everywhere.

- `isOffensiveName` (`shared/src/nameFilter.ts`) screens guest names and registrations. The server rejects with `400 "Pick a different name."`; the web client shows the same text before submitting.
- Word list: `shared/src/badWords.ts`. `BAD_WORDS` is the [badwords](https://github.com/MauriceButler/badwords) list (MIT, © 2013 Maurice Butler, see `NOTICE`). `WHOLE_WORD_ONLY` holds the listed words that hide inside clean ones (`ass` in _Cassie_, `sex` in _Essex_, `cock` in _Hancock_). Extend either array to change the filter.
- Matching ignores case, reads leetspeak (`0`→o, `1`→i or l, `3`→e, `4`→a, `5`→s, `7`→t, `@`→a, `$`→s, `!`→i, `+`→t), drops separators and accepts a letter stretched to three or more (`fuuuck`). A doubled letter is not a stretch, so `god` does not match _good_.
- Most words match anywhere in the name (`xXfuckXx`). `WHOLE_WORD_ONLY` words match only the whole name or one of its parts split at underscores and camelCase (`Big_Ass`, `BigAss`, `SwiftDicks`).
- Known gaps: an all-caps or digit-joined name hides a whole-word-only word (`BIGASS`, `Big4SS`); embedded words still catch some real words (_Scunthorpe_, _snigger_).
- Generated names (bot drivers from `randomName`, cab names from `randomCabName`) are all clean; a test checks every combination.

## Bots

Server-only tuning in `server/src/game/bots.ts`.

- Real cars: same `stepCar` physics, effects and rules as humans; only their input comes from a pilot. Marked `bot: true` in the roster, never persisted.
- Bots skip customers held for another cab (poach priority) like any other cab, and get interested people around them while empty like humans.
- Spawning and splash respawns place cars on the ground (`createCarState(position, heading, world)`).
- Route: A* over the road graph (`shared/src/roadGraph.ts`, `path()`): major, minor and service roads, nodes merged at shared points (0.5 m), edges whose line passes within 1.5 m of a building wall or over water dropped, largest connected component kept. The route starts at the point of the road nearest the cab and ends at the point nearest the goal, then runs straight to the goal when that last stretch is clear. A cab more than 6 m from the road first drives to it. At most **8** (`BOT_PLANS_PER_TICK`) route searches run per tick across all bots. A bot plans again when its goal has moved more than 3 m since the route was planned, when it is more than 15 m from its route, and after a stuck recovery.
- Goal, re-evaluated every second: carrying → the destination; otherwise a chase (below); otherwise the nearest available customer (city-wide Surge pull up to `1800 m`, Chaos Orb pull up to `1800 m` for near bots and `50 %` of far bots); otherwise a road node biased toward active corridor hubs (`70 %` when active). A bot keeps the customer it is heading for unless another one is closer than **0.6 ×** its distance, and keeps its roam node until it is within 8 m of it, so it does not turn round every time the nearest target changes.
- Chase & Hunter bots: allowed to poach (30 s since the last poach) and a fully poachable carrier (a VIP aboard or the crown holder, and not immune) within **60 m** (**160 m** with **5 s** rest for the `25 %` Hunter bots in `RIVAL_DIRECTOR`) with a clear line → steer straight at it, burning nitro and firing Bash (`useBash`) once inside `BASH.lockRange` = **14 m**. A chase lasts at most **6 s**, and normal bots wait **10 s** rest between chases.
- **Rival Director** (`server/src/game/rivalDirector.ts`, `RIVAL_DIRECTOR` in `shared/src/constants.ts`):
  - **Matched routes**: when a human picks up a fare in a public wave, up to **2** nearby idle bots (`100–420 m`) receive that same destination for `20 s` so they race along the same route.
  - **Off-screen relocation**: every **3 s**, up to **2** idle non-Crown bots farther than **650 m** from every human (respecting a **20 s** per-bot cooldown) relocate to clear road spawns strictly outside every human's `INTEREST_RADIUS` (`290–540 m`, biased toward corridor hubs or ahead of humans).
- A customer whose final approach from the route's end is blocked is skipped for 30 s; a blocked dropoff approach stops at the route's end.
- Steering (`server/src/game/botRoute.ts`): the bot tracks how far along its route it is (the nearest point of the route within the next 20 m; progress never goes back) and aims at the point 0.4 s ahead on the route, at least 5 m and at most 12 m. Steer = clamp(2 × angle error). Facing more than 2 rad away from the aim point below 11 m/s, it reverses with opposite lock.
- Speed: 0.85 × max speed, 11 m/s while the aim point is more than 0.6 rad off, and never more than it can brake from (assumed braking 18 m/s²) for every corner ahead and for the stop. A corner is a route point where the direction 8 m before and 8 m after differ by at least 0.15 rad; its speed is 11 m/s × √(π/2 ÷ turn), so 11 m/s for a right angle. It stops 4.5 m from a customer or 6 m from a destination, creeping at 1.5 m/s or more until then, and at the stop it brakes forward and backward motion alike, then holds the handbrake once below 0.7 m/s.
- Stuck (below 1.5 m/s, or below half the wanted speed when that is lower, for 1.2 s; never while stopped at a goal): for 1 s it backs out with opposite lock, or drives forward when it was stuck reversing in a three-point turn, then re-plans.
- Items: Juggernaut when chasing or carrying near a rival; Magnet when carrying or near a customer; Super Bumper with a rival within 30 m; Overdrive when carrying with >120 m of route left; Rocket Vault when carrying at speed (>8 m/s) or approaching a rival; Oil Slick / Rocket Spring when carrying near a rival behind (`< 30 m`); Midas Smash, Royal Escort, Drift Storm, and Micro Cab when carrying or near a rival; Tube Express when carrying with >120 m left or empty; anything held for 15 s.

## Collisions

- Cab↔cab: `resolveCarPair` with each car's effect-modified `mass` and roster `radius`, on capsule bodies ([[Terrain and Physics#Car pairs]]). A Juggernaut against a normal cab is resolved as an immovable body.
- Walls, bounds and water come from the shared `stepCar` physics.

## Inputs

- The newest input is used every tick until the next one arrives; inputs with a lower `seq` than the last one are ignored. `lastInputSeq` is echoed in `self` and resets to 0 on resume.
- `nitro` is a level, like throttle and steer: it burns on each tick its input has it set ([[#Nitro]]).

## Wallet

Cab Coins are the only in-game currency. Nothing else pays into them.

| Source                    | Paid when                                                         | Reason in ledger |
| ------------------------- | ----------------------------------------------------------------- | ---------------- |
| Street coins, trails      | Collected during the shift                                        | `shift`          |
| [[#Shift payout]]         | Shift banked                                                      | `shift`          |
| [[#Missions]] reward      | Mission completed                                                 | `shift`          |
| [[#Challenges]] reward    | Goal completed for the period                                     | `challenge`      |
| [[#Driving School]] stars | A lesson reaches a star it has not paid before                    | `school`         |
| [[#Ad bonus & perks]]     | A portal player finishes a public shift and watches a rewarded ad | `adBonus`        |
| First-shift bonus         | A player's very first banked shift                                | `firstShift`     |
| 2× Cab Coins boost        | Banked shift while `coinBoostShifts` > 0                          | `coinBoost`      |
| Daily Mystery Wheel       | Daily free spin or portal rewarded-ad extra spin                  | `wheel`          |

- The shift's collected coins and mission reward accumulate in the cab's `wallet` and are credited once, at bank time, together with the payout (`walletEarned + payout`).
- Shop purchases spend from the balance. A purchase that would take the balance below 0 is refused (`402`, see [[#Shop]]).
- Every credit and spend is a row in `wallet_ledger` keyed by `(owner, reason, ref)`, so a shift or challenge reward cannot be paid twice. Ref for a shift is `<owner>:<played at ISO>`; for a challenge `<period key>:<goal id>`.
- Guests earn, keep and spend under their guest id. Registering or logging in while holding a guest session moves the ledger rows (and their coins), challenge progress, school stars, shop items and persona to the account, and ends the guest session. A shift the guest banks later is paid to the account. Details: [[Server#Guest handover]].

### Shift payout

Paid at bank time by `shiftPayout(grade, rank, ranked, fares)` in `shared/src/economy.ts`.

- No fares, no pay: `fares < 1` gives 0.
- Grade pay from `WALLET.gradePayout`: S **60**, A **45**, B **30**, C **18**, D **12**, E **6** Cab Coins. The grade is the [[#Licence grade]] from the shift's money.
- Placement: only when at least `minRankedForPlacement` = **5** cabs were ranked. Rank 1 adds **30**, ranks 2–3 add **15**, ranks 4–10 add **8**, below 10 adds nothing.
- Placement needs a full shift: a cab that leaves mid-shift is banked with its grade pay only (passed as rank 0), so quitting while ahead never pays placement. Shifts that end on the clock keep placement.
- Grade and placement pay were multiplied by 1.5 (rounded to whole Cab Coins) when public shifts moved to synchronized 3:00 (180 s) waves, so Cab Coins per minute of play, and with them shop progress, stay roughly where they were.

### Ad bonus & perks

- **First-shift bonus**: every account/guest's very first banked shift pays `+100 Cab Coins` (`WALLET.firstShiftBonus`, ledger reason `firstShift`, ref `first-shift`).
- **2× Cab Coins Booster**: watching a rewarded ad in Rewards & Goals (or winning the wheel's boost slice) grants `WALLET.coinBoostShifts` = **2** boosted shifts stored in Redis (`AdPerksStore`). Each banked public shift decrements the counter and pays an extra `coinBoostBonus` equal to the shift's coins (`walletEarned + payout`, reason `coinBoost`).
- **Free 1-Shift Test Drive**: watching a rewarded ad in the Garage Cabs picker or Results Card (`POST /api/wallet/ad-test-drive`) grants a 10-minute Redis permission (`AdPerksStore`) to launch one public shift driving any unowned cab (`testDrive: true`), ending cleanly back on the player's owned cab.
- **Daily Mystery Wheel**: every player gets 1 free spin per UTC day across `WHEEL_SLICES` (coins, Mystery cosmetic, or 2× Coins shift boost via `wheel_spins`), plus up to `WHEEL_MAX_AD_SPINS` = **3** rewarded-ad extra spins/day on the Poki build.
- **Double coins (`adBonus`)**: The Poki build (`poki`) issues a single-use `shiftOver.bonus` token on public shifts that earn > 0 Cab Coins. Legacy `POST /api/wallet/ad-bonus` pays `walletEarned + payout` once; **Podium Boost (`POST /api/wallet/podium-boost`)** redeems that same single-use token after a Results Card rewarded ad to credit double coins **and** arm Charged Start (`+1` `PODIUM_BOOST.coinBoostShifts` = **1** shift of 2× Coins + 1 single-use rare starting superpower from `PODIUM_BOOST.startingItems`, overwritten rather than stacked, consumed on next public wave join or Redis `transferOwner`). Party shifts and web players never get it.

### Missions

- One mission per human shift, picked at shift start from `MISSIONS` (`pickMission`, at random). Bots never get one.
- A mission is a shift-scoped goal: its stat (`ShiftStats`) must reach the target within the shift. Progress is shown on the HUD and in `self.mission`.
- On completion the cab gets the mission's reward into its shift wallet and the `missionDone { mission, reward }` event is sent. A mission completes at most once per shift.
- Rewards are 8–15 Cab Coins, paid through the wallet at bank time like any other shift coins.

## Challenges

- Three **daily** and three **weekly** goals, the same for every player. Pools: `DAILY_CHALLENGES` and `WEEKLY_CHALLENGES` in `shared/src/challenges.ts`.
- Period keys are UTC: `d<YYYY-MM-DD>` for a day, `w<ISO year>-W<week>` for an ISO week (`periodKey`). The day ends at 00:00 UTC, the week at the following Monday 00:00 UTC (`periodEnd`).
- The active three are picked deterministically: the period key is hashed (FNV-1a) to seed a PRNG, and three distinct pool entries are chosen without replacement, returned in pool order (`activeChallenges`). Every server and client gets the same set for the same period.
- Scope decides how progress accumulates (`advanceGoal`):
  - `total`: the stat is summed across all shifts in the period;
  - `shift`: the best single shift counts.
- A goal pays its reward to the wallet once, when progress reaches its target. Later shifts in the same period do not pay again.
- Progress is recorded when a shift banks, not live. `GET /api/challenges` returns both boards with each goal's `progress` and `done`.
- City-specific challenges are not built (after release).

## Cab roster & signature perks

All unlockable cabs sit on a gentle `+4.2% → +7.0%` performance-index curve above the best free starter (`CARS` and `CAB_PERKS` in `shared/src/roster.ts`), unlocked purely with earned Cab Coins:

| Cab                            | Unlock (`Cab Coins`)         | Signature perk                                                                      |
| ------------------------------ | ---------------------------- | ----------------------------------------------------------------------------------- |
| `roadster`                     | `Thames Roadster` (`Free`)   | Fastest free starter (`maxSpeed: 52.8`), loose handling                             |
| `cabbie` / `cruiser` / `hatch` | Free starters (`Free`)       | Balanced all-rounders                                                               |
| `float`                        | `Dawn Float` (`240`)         | **Kerb Glide** — `1.4×` pickup radius + `+20%` bigger Speed Bonus on fast drop-offs |
| `cart`                         | `Hyde Park Cart` (`320`)     | **Combo Caddy** — `+30%` bigger streak bonus + `+1.5 s` longer combo window         |
| `tuktuk`                       | `Brick Lane Tuk-Tuk` (`400`) | **Alley Rat** — `2×` Shortcut tips + quickest reverse/turn                          |
| `cabrio`                       | `Chelsea Cabrio` (`550`)     | **Show-Off** — `+25%` on all stunt & style tips                                     |
| `icecream`                     | `Ninety-Nine Van` (`700`)    | **Jingle Magnet** — `1.6×` street coin reach + idle customers drift closer          |
| `ecar`                         | `Shoreditch Volt` (`850`)    | **Regen Drift** — `1.75×` Nitro refill from every stunt & style tip                 |
| `pickup`                       | `Big Tex` (`1000`)           | **Battering Ram** — Boost-poach & shakedown at `25%` lower closing speed (`9 m/s`)  |
| `limo`                         | `Mayfair Stretch` (`1200`)   | **VIP Magnet** — `+25%` VIP & Group fare bonus + higher nearby VIP spawn bias       |

## Nitro

The nitro meter is `CarState.nitro`, a value from 0 to 1 that starts full (`createCarState`). The constants are in `NITRO` in `shared/src/physics.ts`. Each car's thrust is `CarSpec.nitroThrust` in `shared/src/roster.ts`.

| Rule                   | Value                                                      |
| ---------------------- | ---------------------------------------------------------- |
| Full meter lasts       | `burnSeconds` = 4 s of continuous burn                     |
| Meter needed to ignite | `igniteMin` = 0.1                                          |
| Passive regeneration   | `regenPerSecond` = 1/60 per second (empty to full in 60 s) |
| Refill per style event | `styleRefill` = 0.15 (`× 1.75` for `ecar`), capped at 1    |
| Thrust                 | `nitroThrust` per car, 8.8 to 14.8 m/s²                    |

- Hold to burn. `input.nitro` is a level, read on every step.
- Ignition: a burn starts on any step (grounded or airborne) when `nitro` is held, throttle is ≥ 0 and the meter is at least `igniteMin`.
- A lit burn carries on while `nitro` is held, throttle is ≥ 0 and the meter is above 0. It needs no `igniteMin` once lit.
- A burn ends on release, on braking (throttle < 0), or when the meter reaches 0. From empty, the meter must reach `igniteMin` again, which takes 6 s of passive regeneration.
- Thrust: each grounded step of a burn adds `nitroThrust` × dt to forward speed, with or without throttle and with the handbrake. The meter drops by dt / `burnSeconds`.
- Top speed: thrust never pushes speed above `maxSpeed × 1.25` (`MAX_OVERSPEED`), on any slope. Speed already above that (downhill gravity) decays toward it at `OVERSPEED_DECAY` 1.2 per second. On release the decay brings speed back to the slope cap.
- Air (`AIR_NITRO` in `shared/src/physics.ts`): holding `nitro` while airborne ignites and drains normally, adds `nitroThrust × 0.65` horizontal thrust up to `maxSpeed × 1.25`, and scales gravity by `0.78×` so players can stretch big ramp jumps without flying indefinitely.
- **1-Button Mid-Air Stunts & Wave-Dash Landing** (`AIR_STUNT` in `shared/src/physics.ts`): a fresh press of `handbrake` (`Space` / `B` / mobile `FLIP!`) while airborne above `0.55 m` clearance or `vz ≥ 2.5 m/s` triggers a `0.5 s` stunt picked by steering/throttle (`rollLeft`, `rollRight`, `backflip`, `spin360`), applies a Rocket-League-style dodge/forward lunge plus a one-per-jump vertical pop (`+3.2 m/s`, capped at `10.5 m/s`), and can be chained on high jumps. Landing cleanly (completed or `≥ 78%` through the flip) snaps flat into a Wave-Dash speed surge (`+4.5 m/s` + `+0.20` nitro for 1 stunt; `+7.5 m/s` + `+0.35` nitro for 2+ chained stunts) and extends the boost-poach window (`POACH.boostGraceSeconds`). Landing mid-flip (`< 78%`) scrubs speed by `22%` (`× 0.78`) with no crash.
- Spin: an active `spin` effect sets `nitro` false for the step ([[#Effects on physics]]).
- Passive regeneration runs on every step that is not lit, so it pauses during a burn.
- Refill sources (`server/src/game/simulation.ts`):
  - Style events (drift, close shave, air time) refill `styleRefill` each, with or without a fare. Only the tip money needs a paying fare.
  - Smash refills `styleRefill` at most once per `SMASH_REFILL_COOLDOWN_SECONDS` = 1 s per cab, with or without a fare.
  - A paid shortcut refills `styleRefill`.
  - Poach refills `styleRefill` for the attacker.
  - **Drift Mini-Turbo** (`DRIFT_BOOST` in `shared/src/physics.ts`): releasing a clean drift refills `+0.10` nitro (Tier 1, `0.8–1.6 s`) or `+0.20` nitro (Tier 2, `≥ 1.6 s`), capped at `1`, with or without a fare.
- A style event without a paying fare refills the meter and does nothing else: no money, no combo step and no tip stats.
- Wire: `self.nitro` is the meter (0 to 1, four decimals) and `self.boosting` is whether a burn is lit ([[Protocol#Snapshot]]).
- Client: in a match, the client sends `nitro: false` while input is locked (round held, a modal open, an ad break or an input lock). See [[Client#Controls]].

## Cosmetics

- `COSMETIC_KINDS` = the style kinds (`STYLE_KINDS`: paint, roof sign, trail, horn, paint finish, window tint, lamp tint, chequer band, stripes, graphics) plus the body-kit slots (`PART_SLOTS`: front and rear bumper, side skirts, bonnet, spoiler, rims, tyre profile, mirrors, exhaust tips). Items live in `COSMETICS`. Emotes are not built. Slots, meshes and rendering: [[Cab Customisation]].
- Style is per owner: one item per kind, shown on every car. Body-kit parts are per car and list the cars they fit (`cars`). Rims, tyres, spoilers and exhaust tips have no `cars` list, so they fit every cab. Bumpers, skirts, hood and all decals list only the Hackney Classic (`cabbie`). Equipping a part on a car it doesn't fit is refused.
- The number plate is free text per account (`plateError`: 2–8 of A–Z, 0–9, space, hyphen; the real UK format and offensive words are refused).
- The **London black cab** body (`hello.body = "london"`, cab only) keeps the Hackney's handling and takes only roof sign, trail and horn (`LONDON_KINDS`); `cabBuild` drops the rest.
- Every player sees the effective build through `RosterEntry.build` ([[Protocol#Net ids and the roster]]).
- Cosmetics change looks only; they never change physics or tips. Visual customisation is purely cosmetic: the cab's spec ignores all shop items (`CARS[car]`, test-enforced).

## Shop

Guests and accounts use the same shop. Each owner (account id or guest id) has its own inventory, equipped items and persona.

| Route                    | Body                               | Result                                                                                                                                                                         |
| ------------------------ | ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `GET /api/shop`          | –                                  | `ShopState`: balance, owned items, equipped style per car, body-kit parts per car, plate, persona.                                                                             |
| `POST /api/shop/buy`     | `{ item }`                         | `200` new state. `400 "Unknown item"`, `400 "That item is free."` (free persona piece), `400 "That cab is free."`, `402 "Not enough Cab Coins"`, `409 "You already own that"`. |
| `POST /api/shop/equip`   | `{ item, car? }`                   | `200` new state. Style and body-kit items need `car`; a part that doesn't fit the car is `400`. A cab id is `400 "Unknown item"`. `403 "You don't own that"`.                  |
| `POST /api/shop/unequip` | `{ part, car }` or `{ kind, car }` | `200` new state.                                                                                                                                                               |
| `POST /api/shop/plate`   | `{ plate }`                        | `200` new state. Trimmed and upper-cased; `400` with the reason when `plateError` refuses it.                                                                                  |

- Writes are rate-limited to **30 per minute**.
- Prices come from `shopPrice`, in Cab Coins only. There is no premium currency and no real-money checkout.
- **Cabs are shop items.** A cab id is a `ShopItemId` (`isCar`). `ownsCar(owned, car)` is true for every cab with `price` 0 and for a paid cab in the owner's inventory. `ShopState.owned` lists paid cabs only; free cabs are never bought, so they are never in it.
- **Sidegrade band.** Paid cabs have `price` > 0 in `CARS` (`shared/src/roster.ts`); `shared/src/roster.test.ts` checks each paid cab's performance index against the free cabs.
- **Locked cab at join.** A `hello` whose `car` the owner does not own is answered `error carLocked` ("You don't own that cab") and the socket closes with `4403` ("car locked"). The check runs after the loadout loads and before the player's live connection is replaced, so a refused hello evicts nobody ([[Protocol#Close codes]]).

## Parties

Private party rules, from the design in [[Game Design Document#Private parties]]. Party rounds are their own worlds: they are never in the public pool, so the fullest-world rule in [[#Worlds]] does not apply. Numbers are from `shared/src/party.ts` unless named otherwise.

> [!info] Units
> Times in seconds. A "human" is a connected or disconnected party member, a "bot" is a computer cab.

### Party size and codes

- A party holds `maxHumans` = **8** members. Members count whether connected or not; a join at 8 gets `full`.
- Start needs `minHumans` = **2** connected members. Bots don't count.
- A code is `codeLength` = **4** characters from `23456789ABCDEFGHJKMNPQRSTUVWXYZ` (no 0, 1, I, L or O). `parsePartyCode` trims and uppercases input. A new code is taken with a Redis `SET … NX`; creation tries up to 10 codes.

### Settings

- Rounds: `minRounds` 1 to `maxRounds` 5, default `defaultRounds` = **3**. Each round has one map: a district id or `random`.
- `random` picks uniformly from every id in `CITIES`, London included, repeats allowed (`resolveRoundMap`). Round 1 is picked at Start; each later round is picked when the interlude before it begins.
- Bots: `off` adds none; `few` (the default) fills to `fewBotsCabs` = **6** cabs in total; `busy` fills to the top of the map's suggested range. `partyBotTarget` is the total cab count, and bots are `max(0, target − humans)`. With 6 or more humans, `few` adds no bots.
- Suggested cabs (`PARTY_MAPS`): districts **2–8**, All of Central London **4–12**. So `busy` is 8 cabs on a district and 12 on London.
- Timer (`sharedClock`): `null` (the default) gives every human a **personal clock**. A number from `SHARED_CLOCK_CHOICES` (60, 90, 120, 180, 240 or 300 s) gives everyone one **shared clock** of that length, see [[#Shared clock]].
- Sky / Mood (`mood`): `"random"` (the default, picking uniformly from `CITY_MOODS` per round) or an explicit `CityMood` (`"sunny"`, `"sunset"`, `"wet"`).
- Live events (`liveEvents`): a host checkbox, default **on**. When enabled, each round triggers a London Live Event timed from `GO` (`60 s` on `120 s+` rounds, scaled to `max(12, round(roundSeconds / 3))` on shorter sprints); when off, rounds run without live events.
- GPS (`gps`): a host checkbox, default **on**. Off hides the route ribbon, the guide arrow and the road route on the minimap for everyone in the party; the drop-off beacon, the minimap flag and the straight-line distance stay. See [[Navigation#GPS]].
- Every cab, human or bot, waits held still at its own spread-out spawn until GO. Humans get the farthest-apart points first.

### Timing

| Setting                                     | Value | Constant                    |
| ------------------------------------------- | ----- | --------------------------- |
| Countdown before GO                         | 3 s   | `countdownSeconds`          |
| Shift clock per human, from GO              | 90 s  | `roundSeconds`              |
| Hard cap, from GO                           | 240 s | `hardCapSeconds`            |
| Interlude between rounds                    | 10 s  | `interludeSeconds`          |
| Live standings refresh during a round       | 1 s   | `standingsRefreshSeconds`   |
| Reconnect grace                             | 10 s  | `RECONNECT_GRACE_SECONDS`   |
| Host or member that never arrives           | 600 s | `expirySeconds`             |
| Party record lifetime without anyone online | 600 s | `expirySeconds`             |
| Record TTL refresh while anyone is online   | 60 s  | `PARTY_TTL_REFRESH_SECONDS` |

With personal clocks, the shift clock uses the normal rules, so drop-off time bonuses still add to a human's clock. With a shared clock, `roundSeconds` is the chosen length and the hard cap is `realSecondsRemaining(roundSeconds)` (including the +2.0 s final-5 stretch).

### Shared clock

When the host picks a shared clock length (`partyRoundMode` in `server/src/game/party.ts`):

- Every listed human's clock reads the shared length minus the time since GO (with the final 5 displayed seconds stretched progressively across 7.0 real seconds). Everyone clocks out on the exact same tick with no overtime.
- Drop-offs add no time, and splashes cost none.
- Bots keep personal clocks and restart their shifts as usual.

### Rounds and round end

- A round ends once, with one reason:
  - `clock`: every listed human has run out of time or left.
  - `hardCap`: the hard cap is reached. Humans still on shift are banked on that tick.
  - `abandoned`: a listed human who had not finished leaves (their reconnect grace ran out) and fewer than `minHumans` listed humans remain, on shift or benched. A human who has finished their clock and then leaves never abandons.
- When a human's clock runs out, the shift is banked and the cab is **benched**: parked off the road, with no collisions, pickups, parcels, coins, items or poaching. Benched cabs still count as in the round.
- A bot restarts its shift after it ends, for `NEXT_SHIFT_SECONDS` (180 s), as in public. Bots never appear in standings.
- Each listed human's round money is recorded at round end. An abandoned round counts too.
- After `clock` or `hardCap`: the interlude, then the next countdown. After the last round: results.
- After `abandoned`: results at once. The game ends early, and the client shows `PARTY_NOTICES.endedEarly`.
- A player who is disconnected at GO, or joins mid-round, sits the round out (`inRound: false`).

### Disconnects and host

- A dropped human's cab stays parked for 10 s with the clock running. A return inside that window resumes the cab. After 10 s the cab leaves and its shift is banked ([[#Reconnect grace]]).
- **Host handover.** When the host has been disconnected for 10 s, the earliest-joined connected member becomes host. In the room the old host is removed. A host who never connects is removed after 600 s and the same handover runs.
- **Kick.** Host only, in the room only. The kicked id goes into the party's `kicked` list and can't rejoin it. The kicked socket receives `kicked` and closes with `4404`.
- **Lock.** Host only. New joins get `locked`, except from anyone who has been a member of this party before. Back to room clears the lock. Other paths back to the room leave it as it is.
- **Back to room.** Only in `results`. Accepted from a member on the podium, or from any joined member when no connected podium member is left. Accepted, it moves the party to the room, clears the lock and removes disconnected members other than the host. Other phases ignore it.

### Economy and boards

Party shifts are banked like public shifts, with `party = true` ([[Server#Postgres schema]]).

| Item                             | Party shift                                                               |
| -------------------------------- | ------------------------------------------------------------------------- |
| Grade payout ([[#Shift payout]]) | Paid, when the shift has fares.                                           |
| Placement bonus                  | Never paid: the payout gets rank 0.                                       |
| Street coins, mission rewards    | Paid ([[#Wallet]]).                                                       |
| Challenge progress               | Counted ([[#Challenges]]).                                                |
| Leaderboard, personal bests      | Excluded (`party = false` filters in `server/src/db/shifts.ts`).          |
| Metrics (`npm run metrics`)      | Reported as a separate party count, excluded from the public signals.     |
| Party total and place            | Sum of round money. Results sort by total, and tied totals share a place. |

## Driving School

Lesson rules are in `shared/src/school.ts`. Lesson layouts, limits and thresholds are in `shared/src/schoolLessons.ts`. A lesson runs in the browser. The server receives only the result ([[Protocol#Driving School]]).

### Run rules

- A run ends when its score is set or its time limit runs out.
- A Drift Slalom run that times out scores the gates hit so far.
- A Three Fares run that times out has no score.
- A Bridge Jump run that times out before a launch has no score. A run in the air does not time out: it continues until it lands.

### Lessons

| Lesson                        | Time limit | Score                                      | Maximum | 1 star | 2 stars | 3 stars |
| ----------------------------- | ---------- | ------------------------------------------ | ------- | ------ | ------- | ------- |
| Drift Slalom (`drift-slalom`) | 40 s       | Gates hit while drifting                   | 10      | 4      | 7       | 10      |
| Bridge Jump (`bridge-jump`)   | 30 s       | Landing distance past the lip, to 0.1 m    | 200 m   | 18 m   | 20 m    | 32 m    |
| Three Fares (`three-fares`)   | 60 s       | Seconds left at the last dropoff, to 0.1 s | 60 s    | 0 s    | 27 s    | 36.75 s |

### Drift Slalom

- Ten gates, 9 m wide. Gate `i` sits at `x = −110 m + 22 m × i`. Even gates are centred at `y = −110 m + 3.5 m`, odd gates at `y = −110 m − 3.5 m`.
- The run starts at (−175 m, −110 m), heading east.
- A gate is crossed when the car's path over one tick crosses the gate line between its ends.
- Gates are taken in order. A crossing takes the first untaken gate the path crosses, and gates passed on the way are not counted.
- A crossing is a hit when the car is drifting on that tick, otherwise a miss.
- The run ends after the tenth gate. Its score is the hit count.

### Bridge Jump

- The lip is at (−126 m, 110 m), heading east. A ramp 9 m long, 8 m wide and 2.2 m high ends at the lip.
- The water channel starts 3 m past the lip, is 14 m long and 36 m wide.
- The run arms on the first physics launch. Its score is set on the next landing.
- Distance is the car's centre measured along the heading from the lip, to 0.1 m, capped at 200 m.
- A landing less than 1 m past the lip does not end the run. The run waits for another launch.
- The 1-star threshold (18 m) clears the channel's far edge (17 m past the lip).

### Three Fares

- The cab starts at (−140 m, −50 m), heading north.
- Fares alternate pickup and dropoff: (−140 m, 30 m) to (−60 m, 50 m), then (−40 m, −10 m) to (40 m, −50 m), then (60 m, 30 m) to (−20 m, 50 m).
- A stop counts when the car is within 6 m (`SCHOOL.ringRadius`) of the target, at 1.5 m/s or less, and not airborne. The lesson draws the pickup ring and the drop-off ground ring with that radius, so the drawn ring is the stop zone.
- The run ends at the last dropoff. Its score is the seconds left, to 0.1 s, never below 0.
- Each fare shows a customer at the pickup who boards on the pickup and gets out at the drop-off. The customer is presentation only: it has no collision, and the stop rule above is the only thing that counts.

### Breaking things

Smashable props and plaza furniture break in a lesson as in public play. A break slows the car as `stepCar` does everywhere, pays nothing and changes neither the score nor the gate hits. Every lesson start, including a retry, begins with everything whole.

### Stars and payout

- Stars are the number of thresholds the score reaches. A score equal to a threshold earns it. Three Fares has a 0 s threshold, so any finished run earns one star.
- Each star pays `SCHOOL.coinsPerStar` = 10 Cab Coins, once per owner and lesson star: [[Server#Driving School]].
- The server checks the score with `isPossibleScore`: it must be finite, from 0 up to the lesson maximum, and a Drift Slalom score must be a whole number. The check does not prove the run was real. The browser measures the score, so the server only rejects impossible values.
- `POST /api/school/results` accepts 30 requests per minute per IP.

## Solo Practice & Rookie Intro

Client-local simulation in `client/src/game/soloSession.ts`, rendered by `client/src/play/soloRun.ts` on the `london-westminster` district with no WebSocket connection or server round-trip. During start-up, the client background-prefetches full `london` (`prefetchLevel("london", ...)`).

- **Modes & clocks:** **Rookie Intro** (`"rookie"`) runs `ROOKIE_SHIFT_SECONDS = 45 s`; repeatable **Solo Practice** (`"solo"`) runs `SOLO_SHIFT_SECONDS = 90 s` from the home showroom. Both grant `SOLO_OVERTIME_SECONDS = 5 s` if a fare is still aboard when the main clock hits `0`.
- **Auto-entry:** `shouldAutoStartRookieIntro` starts `"rookie"` automatically on landing only when there is no stored session and `taxiworld.soloIntroDone` is unset. Completing, restarting, joining live play, or returning to the garage saves `taxiworld.soloIntroDone = true`.
- **Golden First Fare & prompts:** In `"rookie"` mode, the first customer spawns ~36 m straight ahead down a clear road (`findRookieStart`) heading toward a nearby landmark (`150–310 m` road distance) with full starting Nitro. A non-blocking `.solo-cue` HUD banner cycles `"pickup"` -> `"nitro"` -> `"dropoff"` -> `null` and disappears once the Golden First Fare finishes or expires.
- **Traffic, passengers & parcels:** `SOLO_BOT_COUNT = 6` ambient AI cabs roam the road graph and resolve physical cab-to-cab collisions (`carContact` / `resolveCarPair`) but never pick up or poach fares. Style tips (drift, air, smash), combo multipliers, water splash penalties, and cycling street parcels across all 12 powers work locally.
- **Zero economy & zero rewarded ads:** `SoloResult.coins` is always `0`. Both the Showroom button (`"No coins"`) and the Solo/Rookie Results Card (`"Practice mode · 0 Cab Coins"`, rewarded CTAs suppressed) award no Cab Coins, Rep, or leaderboard placement.

## Related

- [[Server]]
- [[Protocol]]
- [[Game Design Document]]
