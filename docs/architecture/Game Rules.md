---
tags:
  - architecture
  - gameplay
  - server
---

# Game Rules

The exact rules the [[Server]] simulation enforces, implementing [[Game Design Document]]. Tunable constants live in `shared/src/constants.ts` and `shared/src/effects.ts` (shared with the client); server-only values are named below with their source file.

> [!info] Units
> Distances in metres, times in seconds, money in pounds (rounded to pennies). The simulation runs at `TICK_RATE` = 30 Hz. "Cabs" means human players and bots alike.

## Worlds

- One world holds at most `MAX_PLAYERS_PER_WORLD` = **100** humans. Parked (disconnected) humans count toward the cap during their grace period; bots never do.
- A joining player goes to the **fullest** world of the city that still has room; when all are full a new world opens. A world with no humans left stops and is dropped.
- Bots fill every world to `WORLD_BOT_FILL` = **20** cabs: bots = max(0, 20 − humans). One bot leaves per human above that, and returns when a human leaves.

## Shifts

- Joining spawns the cab at a random spawn point, facing along the nearest non-pedestrian road, **already on shift** with `FIRST_SHIFT_SECONDS` = **90 s**.
- When the clock reaches 0 the shift ends: `shiftOver { money, fares, poaches, rank, ranked, grade }`, any fare is dropped, and the cab stays in the world off shift (results card). `rank` is the cab's position on the [[#Live board]] at that moment; `ranked` counts cabs on shift (at least `rank`).
- `startShift` (ignored while on shift) starts the next shift with `NEXT_SHIFT_SECONDS` = **60 s** at a fresh random spawn point. Money, fares, poaches, streak, held item and effects reset.
- Bots start their next shift on the following tick.
- Every shift start puts a customer within `CUSTOMERS.firstCustomerRadius` = **150 m** of the spawn: an existing waiting customer if one is that close, otherwise a new one at a stop within 150 m.

### Persistence

A finished or banked shift is written to Postgres only for **accounts** (not guests, not bots) with **money > 0**: `city`, `car`, `driver`, `money`, `fares`, `poaches`, `grade`, `duration_seconds` (time on shift, rounded).

### Licence grade

| Grade | Money from |
| ----- | ---------- |
| E     | £0         |
| D     | £100       |
| C     | £200       |
| B     | £350       |
| A     | £500       |
| S     | £750       |

`LICENCE_GRADES`; computed by `licenceGrade()` in `server/src/game/rank.ts`.

## Reconnect grace

- When a socket closes, the cab stays **parked** for `RECONNECT_GRACE_SECONDS` = **10 s**: handbrake on, no inputs, no pickups or parcels, shift clock still running. It stays solid and its passenger can still be poached.
- A `hello` with the same identity (same account, or the same guest token) within that time resumes the same cab and shift in the same world (`welcome.resumed = true`, `lastInputSeq` back to 0).
- After 10 s the cab disappears (`left` event). If it was on shift, the shift is **banked** (see [[#Persistence]]).
- A second connection for the same identity closes the first (`4409`), which parks the cab, and then resumes it.

## Customers

- Live count target = clamp(round(12 + 0.6 × cabs), 12, 120) (`CUSTOMERS`, `customerTarget()` in `server/src/game/customers.ts`). Refilled at the end of every tick.
- When the world shrinks, surplus waiting customers are retired oldest first, but only those no cab can see (farther than 250 m from every cab) and never poached or reserved ones.
- Each new customer picks a stop (a city spawn point with at least one landmark ≥ **150 m** away):
  - **50 %** at a hotspot: a stop within **80 m** of a hotspot landmark (`CITY_HOTSPOTS`; London: `trafalgar-square`, `charing-cross`, `london-waterloo`, `leicester-square`, `covent-garden-market`);
  - **25 %** within **250 m** of a random empty cab (on shift, no fare);
  - **25 %** anywhere.
  - A category with no candidate falls back to anywhere; stops without a waiting customer are preferred.
- Destination: a random landmark ≥ 150 m (`CUSTOMERS.minFareDistance`) away in a straight line.
- Colour = first `CUSTOMER_TIERS` entry whose `maxDistance` ≥ that distance: red ≤ 400, orange ≤ 700, yellow ≤ 1000, lime ≤ 1400, green beyond.

## Pickup

A cab picks up the **nearest** available waiting customer within `PICKUP_RADIUS` (**9 m**; **27 m** under Hail Horn) when all hold:

- on shift, not parked, with no fare;
- speed < `STOPPED_SPEED` (**2.5 m/s**);
- on the ground (`car.airborne` is false; `z` is absolute height, see [[Terrain and Physics]]).

Cabs are checked slowest first, so when two qualify on the same tick the slower one wins (exact ties go to the earlier joiner). A customer reserved for another cab (see [[#Poaching]]) is not available until the reservation ends.

## Fare timer

```
fareTime = 8 + distance / 12        (FARE_GRACE_SECONDS = 8, FARE_SPEED = 12 m/s)
```

`distance` is the straight-line distance from the customer's stop to the destination. The fare timer runs alongside the shift clock; at 0: `fareFailed`, the customer is gone and its tips are lost. A poached passenger keeps their `fareTime` and remaining time; the clock is frozen while they wait.

> [!example]
> A 600 m fare gives 8 + 600 / 12 = **58 s**.

## Dropoff

Stopped (same rules as pickup) within `DROPOFF_RADIUS` (**14 m**) of the destination landmark. The rating comes from the fraction of fare time left:

| Rating   | Fare time left | Time bonus |
| -------- | -------------- | ---------- |
| `speedy` | > 50 %         | +5 s       |
| `normal` | > 20 %         | +2 s       |
| `slow`   | ≤ 20 %         | +0 s       |

```
earned = FARE_BASE + distance × FARE_PER_METER + tips     (5 + d × 0.02 + tips)
```

## Visible rank

### Streak tiers

Speedy and Normal dropoffs add 1 to the streak. A Slow dropoff, a failed fare or being poached drops the cab **one tier**: the streak falls to the lowest streak of the tier below.

| Streak | Tier     |
| ------ | -------- |
| 0–1    | `plain`  |
| 2–3    | `chrome` |
| 4–6    | `gold`   |
| 7+     | `royal`  |

### Live board

Cabs on shift are ranked by current-shift money (ties: lower net id first). Every snapshot carries the top **5** (`LIVE_BOARD_SIZE`) and each client's own `rank` of `ranked`. Bots are included.

### Crown

The richest cab on shift with money > 0 wears the crown. It changes hands only when another cab has strictly more money. Poaching the crown cab pays a **£10** bounty (`POACH.crownBounty`).

## Poaching

A ram steals the passenger when, on the tick two cabs collide:

- the attacker is the cab driving harder toward the other (larger velocity component along the line between centres);
- closing speed (sum of both cabs' velocity components toward each other, measured before the collision is resolved) ≥ **12 m/s**, or the attacker drives a Double-Decker;
- the attacker is on shift and not parked; a bot attacker has not poached in the last **30 s**;
- the victim carries a passenger that has been aboard ≥ **3 s**, has no Brolly Shield or Double-Decker active, and was not poached in the last **6 s**.

Effect:

- The passenger jumps out **4 m** from the victim towards the attacker as a waiting customer with the same destination, fare time and remaining time.
- The attacker has **1.5 s** priority on them: nobody else can pick them up during that time.
- The victim loses the fare's tips, its combo, and one streak tier.
- The attacker gets a **Poach** tip of £3 × its combo multiplier ([[#Combo]]), plus the crown bounty when the victim wore the crown. Both are paid straight into the attacker's money (the attacker rarely carries a fare to attach tips to). `poaches` increments.
- Event: `poach { net, victim, customerId, tip, bounty, cause: "ram" }`.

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

| Item          | Tier     | Effect                                                                                                                                                                                                                                                                                                                                                                                  |
| ------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Turbo Tea     | common   | `turbo` 2.5 s: max speed ×1.3, acceleration ×2.                                                                                                                                                                                                                                                                                                                                         |
| Oil Slick     | common   | Slick of radius 4 m dropped (car radius + 4.5) m behind the car, lasts 15 s. Each grounded cab entering it (once per slick, never the dropper) gets `spin` + `slick` for 1.2 s (`spun` event) unless shielded.                                                                                                                                                                          |
| Hail Horn     | common   | `horn` 4 s: pickup radius ×3; while the cab has no fare, the nearest available customer within 60 m walks towards it at 4 m/s, stopping 4.5 m away.                                                                                                                                                                                                                                     |
| Brolly Shield | uncommon | `shield` 6 s: immune to poaching, slicks and pigeons.                                                                                                                                                                                                                                                                                                                                   |
| Pea-Souper    | uncommon | `fog` 5 s on every other cab within 80 m (the client hides their guide arrow and minimap).                                                                                                                                                                                                                                                                                              |
| Pigeon Strike | rare     | Flock aimed at the nearest other cab ahead (positive dot product with the user's heading) within 150 m; flies at 45 m/s homing on it, hits within 3 m, gives up after 5 s. On hit: `spin` 1.5 s, and if the target could be poached it loses its passenger exactly as in a ram (`cause: "pigeon"`, poach counted for the user). Shield blocks the hit. With no target the item is kept. |
| Double-Decker | rare     | `doubleDecker` 5 s: mass ×4; other cabs bounce off it as off an immovable body; any ram it makes poaches regardless of speed; its own passenger cannot be poached.                                                                                                                                                                                                                      |

### Effects on physics

`applyEffects(spec, input, effects)` in `shared/src/effects.ts` turns active effects into a modified `CarSpec` and `DriveInput` before `stepCar`; the client uses the same function for prediction.

| Effect         | Modifier                                                                       |
| -------------- | ------------------------------------------------------------------------------ |
| `turbo`        | `maxSpeed × 1.3`, `acceleration × 2`                                           |
| `doubleDecker` | `mass × 4`                                                                     |
| `slick`        | `grip` and `driftGrip` = `driftGrip × 0.3`                                     |
| `spin`         | throttle 0, handbrake on, steer = ±1 following sign(sin(remaining × 2π × 1.5)) |

Effects tick down at the end of each tick and are re-applied rather than stacked when gained again (the longer remaining time wins).

## Tips

Tips are paid only while carrying a fare (except the Poach tip, above). They accumulate in `fare.tips`, pay out at dropoff and are lost if the fare fails or is poached.

| Tip                      | Trigger                                                                                                                                                                                                                                               | Base |
| ------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---- |
| Drift (`drift`)          | Physics `drifting` held continuously for ≥ 0.8 s; awarded on the tick the drift ends.                                                                                                                                                                 | 1.5  |
| Close Shave (`nearMiss`) | Another cab or traffic car comes within 3 m of the car body (centre distance ≤ both radii + 3) while the cab is going ≥ 15 m/s at some point during that pass, and the pass ends without the two touching. Each obstacle pays at most once every 2 s. | 2    |
| Hop Over (`hop`)         | While airborne the cab passes over another cab or traffic car (horizontal centre distance < both radii, and its height above that car > 1 m `HOP_CLEARANCE`); paid on landing, once per hop, if airborne ≥ 0.5 s.                                     | 1    |
| Air Time (`air`)         | A flight that began with a physics `launched` (terrain crest or ramp, never a hop) lands after ≥ 0.5 s airborne.                                                                                                                                      | 1.5  |
| Smash (`smash`)          | The cab breaks one or more street props (stall, bin, bollard) in a tick; one tip per tick.                                                                                                                                                            | 0.5  |
| Poach (`poach`)          | See [[#Poaching]].                                                                                                                                                                                                                                    | 3    |

### Combo

A tip within **3 s** of the previous one raises the combo count by 1; otherwise it restarts at 1.

```
multiplier = min(3, 1 + 0.25 × (combo − 1))
amount     = base × multiplier   (rounded to pennies)
```

The combo resets when the cab touches a **traffic** car, splashes into water, its fare ends (dropoff, failure, shift over) or it is poached. Wall hits and cab-vs-cab contact do not reset it.

Constants: `COMBO_WINDOW_SECONDS`, `COMBO_STEP`, `MAX_COMBO_MULTIPLIER`, `NEAR_MISS_COOLDOWN_SECONDS`, `HOP_CLEARANCE` in `server/src/game/tips.ts`.

## Coins

Constants: `COINS` in `shared/src/constants.ts`. Placement: `coinSites()` in `shared/src/coins.ts` (shared so the client rebuilds the same list); field and pay: `CoinField` in `server/src/game/coins.ts`.

### Sites

`coinSites(city, world)` is deterministic: the same city data gives the same numbered list (`site.index`) on server and client. In order:

1. **Ramp rings**: one per ramp, centred 5 m past the ramp's far end along its heading, `ringLift` 2.2 m above the ramp lip; 8 coins on a 1.6 m circle in the vertical plane across the ramp.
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

Each coin pays `COINS.value` = **£0.20** into `money` (not tips; nothing is lost on a failed fare) and emits `coin { net, site, coin, amount }`. A collected coin respawns `respawnSeconds` = **25 s** later.

### Trail bonus

A group tracks one run: the cab that took its first coin while every coin was present. The run continues while the same cab takes the next coin within `trailGapSeconds` = **2 s** of the previous one; another cab taking a coin, or a longer gap, ends it. When the run's count reaches the group's coin count, that cab gets `trailBonus` = **£1** (`coinTrail { net, site, amount }`). A ring flown through in one tick pays at once.

## Water

Ending a tick on water (not a bridge) triggers `splash`: the cab respawns at the nearest spawn point, at rest, facing along the nearest road. On shift it costs `SPLASH_PENALTY_SECONDS` = **3 s** (never below 0). The fare continues; the combo resets.

## Street props

Smashable props are per world: each world owns its own `CollisionWorld`. A prop broken by a cab (`propBroken { net, prop }`, one per prop, sent to every client) is restored after `PROP_RESPAWN_SECONDS` = **30 s** (`propRestored { prop }`). `welcome.brokenProps` lists the props broken at join time. Ramps never break.

## Traffic

- `TRAFFIC_CARS` (40) AI cars per world on major and minor roads, fixed speed uniform in 8–14 m/s, offset `min(width / 4, 2)` m left of the centre line.
- Height: the bridge deck (`groundHeight`) on bridge roads, otherwise the bare terrain (`terrainHeight`), so traffic ignores kicker ramps.
- At a road end they continue onto a random road whose endpoint is within 2 m, never straight back; at a dead end they U-turn.
- Kinematic: they push cabs away (`resolveCarPair` with mass 1000) and are never displaced.

## Bots

Server-only tuning in `server/src/game/bots.ts`.

- Real cars: same `stepCar` physics, effects and rules as humans; only their input comes from a pilot. Marked `bot: true` in the roster, never persisted.
- Spawning and splash respawns place cars on the ground (`createCarState(position, heading, world)`).
- Route: A* over the road graph (`server/src/game/roadGraph.ts`): major, minor and service roads, nodes merged at shared points (0.5 m), edges whose line passes within 1.5 m of a building wall or over water dropped, largest connected component kept. Routes are cached (LRU, 1024 entries) and at most **4** route searches run per tick across all bots.
- Goal, re-evaluated every second: carrying → the destination; otherwise, if allowed to poach (30 s since the last poach) and a poachable carrier is within 60 m with a clear line → chase it directly; otherwise the nearest available customer; otherwise a random road node.
- A customer whose final approach from the route's end is blocked is skipped for 30 s; a blocked dropoff approach stops at the route's end.
- Steering: aim at the next waypoint (reached within 8 m), steer = clamp(2 × angle error), target speed 0.85 × max speed, braking for turns sharper than 0.5 rad (corner speed 11 m/s, assumed braking 18 m/s²), stopping 4.5 m from a customer or 6 m from a destination. Facing more than 2 rad away from the aim point at low speed, it reverses with opposite lock.
- Stuck (wanting > 3 m/s but below 1.5 m/s for 1.2 s): reverse with opposite lock for 1 s, then re-plan.
- Items: Turbo Tea when carrying with more than 3 waypoints left; Oil Slick with a rival within 25 m behind; Hail Horn when empty with a customer within 60 m; Brolly Shield when carrying with a rival within 20 m; Pea-Souper with a rival within 80 m; Pigeon Strike with a carrier ahead within 150 m; Double-Decker while chasing a carrier within 30 m ahead; anything held for 15 s.

## Collisions

- Cab↔cab: `resolveCarPair` with each car's effect-modified `mass` and roster `radius`. A Double-Decker against a normal cab is resolved as an immovable body.
- Walls, bounds and water come from the shared `stepCar` physics.

## Inputs

- The newest input is used every tick until the next one arrives; inputs with a lower `seq` than the last one are ignored. `lastInputSeq` is echoed in `self` and resets to 0 on resume.
- `hop` and `dash` are edge-triggered: applied on the next tick only.
- Hop has a **1 s cooldown** from takeoff (`HOP_COOLDOWN` in shared physics).

## Related

- [[Server]]
- [[Protocol]]
- [[Game Design Document]]
