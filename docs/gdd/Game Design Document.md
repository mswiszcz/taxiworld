---
title: Taxiworld Game Design Document
tags:
  - gdd
  - design
status: draft
created: 2026-11-22
---

# Taxiworld — Game Design Document

> [!abstract] One line
> A multiplayer arcade taxi game in the browser. Up to 100 drivers (plus bots) share a real city built from OpenStreetMap and race each other for the same customers against a shrinking shift clock.

Research behind this design: [[Crazy Taxi Analysis]]. Source of truth for numbers: `shared/src/constants.ts`, `shared/src/roster.ts`, `shared/src/physics.ts`, `shared/src/protocol.ts`. If this document and the code disagree, the code wins and this document must be updated.

> [!note] Status of the contract
> Shared constants, roster, physics and protocol are implemented. Server game rules (fare timer length, rating thresholds, combo rules) are **not** implemented yet. Where this document describes behaviour the contract does not yet pin down, it is marked _proposed_ and repeated in [[#Open questions and proposed changes]].

## Vision and pillars

1. **Every fare is a sprint.** A trip lasts 10-60 seconds and has a start, a route choice and a finish. Failure is cheap; the next fare is seconds away.
2. **Know the real city.** The map is a real place. Learning that Waterloo Bridge beats Westminster Bridge from Soho to the South Bank is the skill ceiling, like a London cabbie's "The Knowledge".
3. **Crowded, not lonely.** Other players are rivals for the same customers and moving obstacles. Multiplayer is the replay value the Crazy Taxi series never had.
4. **Show-off driving pays.** Drifts, close shaves and air time earn tips. Reckless driving is rewarded, as long as you keep the passenger on time.

## Target platform

| Item      | Decision                                                                           |
| --------- | ---------------------------------------------------------------------------------- |
| Platform  | Desktop browser (Chromium, Firefox, Safari). No install.                           |
| Rendering | three.js, low-poly extruded buildings from OSM footprints                          |
| Input     | Keyboard, and gamepad via the Gamepad API. Analogue throttle and steer on gamepad. |
| Session   | 1-5 minutes per shift; drive within 5 seconds of landing (see [[IO Design v2]])    |
| Network   | WebSocket, server-authoritative 30 Hz sim, 15 Hz snapshots, client prediction      |
| Accounts  | Username + password, for the leaderboard only                                      |

Mobile and touch are out of scope for MVP.

## Core loop

```mermaid
flowchart LR
  J[Join world, pick car + driver] --> S[On shift: 90 s first, 60 s after]
  S --> F[Find a customer: colour = distance]
  F --> P[Stop inside 9 m pickup radius]
  P --> D[Drive: arrow to landmark, fare timer, tips]
  D --> O{Stopped inside 14 m drop-off\nbefore fare timer ends?}
  O -- yes --> R[Paid: fare + tips\nTime bonus 5 / 2 / 0 s]
  O -- no --> X[Fare failed, no pay]
  R --> F
  X --> F
  S -. clock hits 0 .-> E[Shift over: score to leaderboard]
```

Adapts the Crazy Taxi loop one-to-one ([[Crazy Taxi Analysis#Core loop]]). The difference: the city is shared, so a customer you are heading for can be taken by someone else.

## Shift and timer rules

| Rule                 | Value                                 | Source                                      | Adapts                         |
| -------------------- | ------------------------------------- | ------------------------------------------- | ------------------------------ |
| Starting shift clock | 90 s first, 60 s after                | `FIRST_SHIFT_SECONDS`, `NEXT_SHIFT_SECONDS` | CT Arcade Rules start (≈1 min) |
| Speedy delivery      | +5 s                                  | `TIME_BONUS.speedy`                         | CT Speedy (green) +5 s         |
| Normal delivery      | +2 s                                  | `TIME_BONUS.normal`                         | CT Normal (yellow) +2 s        |
| Slow delivery        | +0 s                                  | `TIME_BONUS.slow`                           | CT Slow (red), no bonus        |
| Fare timer runs out  | Customer leaves, no pay, no time      | `fareFailed` event                          | CT "Bad"                       |
| Shift ends           | Clock hits 0, even with a fare aboard | `shiftOver` event                           | CT game over                   |

- Superseded by [[IO Design v2#Session flow]]: there is no free roam. Players spawn already on shift (90 s first shift, 60 s after); `startShift` from the results card starts the next one.
- The shift clock only counts down, and only time bonuses refill it. There are no fixed-length "Work for N minutes" modes in MVP.
- _Proposed:_ fare timer length and rating thresholds. See [[#Open questions and proposed changes]].

## Customers and fares

### Colour tiers

Customer colour shows the straight-line distance to their destination landmark. Five tiers, as in the CT1 manual ([[Crazy Taxi Analysis#Customers: colour coding, fare timers, stop zones]]):

| Colour | Distance to destination | Typical fare (base only) |
| ------ | ----------------------- | ------------------------ |
| Red    | < 400 m                 | $5-13                    |
| Orange | 400-700 m               | $13-19                   |
| Yellow | 700-1000 m              | $19-25                   |
| Lime   | 1000-1400 m             | $25-33                   |
| Green  | ≥ 1400 m                | $33+                     |

Source: `CUSTOMER_TIERS`. Fares use `FARE_BASE + FARE_PER_METER × distance` = `$5 + $0.02/m`.

### Rules

- The waiting count scales with cabs in the world (12–120, see [[Game Rules#Customers]]). They spawn near roads and want to go to a **landmark** from the city data.
- **Pickup:** drive within 9 m (`PICKUP_RADIUS`) and slow below 2.5 m/s (`STOPPED_SPEED`). CT requires a full stop; our threshold is a near-stop, which is friendlier with analogue physics and network latency.
- **Drop-off:** within 14 m of the destination landmark (`DROPOFF_RADIUS`) and below 2.5 m/s. The larger radius suits landmarks such as Trafalgar Square that have no single door.
- One passenger at a time in MVP. Group fares are on the roadmap.
- **Payment** = base fare (fixed at pickup from distance) + tips accumulated during the trip. Following CT, taking the long way never pays more.
- **Shared customers:** every player sees every customer. The first player to meet the pickup condition gets the fare, and the customer disappears for everyone else. This is the main multiplayer tension.

## Tips and combos

| Tip       | Contract label  | Amount | Trigger                                                   | Adapts                          |
| --------- | --------------- | ------ | --------------------------------------------------------- | ------------------------------- |
| Drift     | `TIPS.drift`    | $1.50  | Drift sustained ≥ 0.8 s                                   | CT Crazy Drift                  |
| Near miss | `TIPS.nearMiss` | $2.00  | Pass within 3 m of a vehicle at ≥ 15 m/s without touching | CT Crazy Through                |
| Air time  | `TIPS.hop`      | $1.00  | Airborne ≥ 0.5 s                                          | CT Crazy Jump / CT2-3 Crazy Hop |

- Tips only count while carrying a passenger.
- A drift exists in physics when lateral speed > 4 m/s and forward speed > 8 m/s (`physics.ts`).
- The `tip` event carries a `combo` count. As in CT, consecutive tips build a combo. _Proposed:_ the combo multiplies tip value and resets on contact with another vehicle (see [[#Open questions and proposed changes]]).
- Tips go into the fare (`SelfState.fare.tips`) and are paid on delivery. A failed fare loses its tips.

## Controls

Inputs map directly to the `input` message in `protocol.ts`.

| Action          | Field       | Keyboard   | Gamepad (standard mapping) | Notes                                                     |
| --------------- | ----------- | ---------- | -------------------------- | --------------------------------------------------------- |
| Throttle        | `throttle`  | W / ↑ (+1) | Right trigger (0..1)       | Analogue on gamepad                                       |
| Brake / reverse | `throttle`  | S / ↓ (−1) | Left trigger (−1..0)       | Brakes while moving forward, then reverses                |
| Steer           | `steer`     | A D / ← →  | Left stick X               | −1..1                                                     |
| Handbrake       | `handbrake` | Space      | B / Circle                 | Lowers grip to `driftGrip`, +20% turn rate: starts drifts |
| Hop             | `hop`       | Shift      | A / Cross                  | 8 m/s upward impulse, about 0.73 s of air on flat ground  |
| Dash            | `dash`      | E          | X / Square                 | +`dashImpulse` m/s, up to 1.25× top speed, 1.5 s cooldown |

The CT shifter tricks ([[Crazy Taxi Analysis#Crazy techniques (inputs)]]) become buttons. Dash replaces Crazy Dash; handbrake replaces Crazy Drift. Crazy Back Dash and Back Drift are dropped: reversing is rarely useful and a keyboard has no shifter. The skill moves from input timing to _when_ to dash and drift.

## Cars

Cars carry the stats. Drivers are cosmetic, unlike CT where driver and cab were one choice ([[Crazy Taxi Analysis#Driver roster]]). Any driver can drive any car.

| Car             | Id         | Top speed         | Accel (m/s²) | Braking | Turn rate | Grip / drift grip | Mass | Radius | Dash    | Role                         |
| --------------- | ---------- | ----------------- | ------------ | ------- | --------- | ----------------- | ---- | ------ | ------- | ---------------------------- |
| Hackney Classic | `cabbie`   | 38 m/s (137 km/h) | 15           | 30      | 2.6       | 8 / 3.5           | 1.4  | 2.2 m  | +12 m/s | Balanced, heavy, wins bumps  |
| Thames Roadster | `roadster` | 46 m/s (166 km/h) | 14           | 26      | 2.1       | 6 / 2.6           | 1.1  | 2.1 m  | +14 m/s | Top speed, loose, long fares |
| Soho Hopper     | `hatch`    | 34 m/s (122 km/h) | 19           | 32      | 3.1       | 9 / 4.2           | 0.9  | 1.9 m  | +11 m/s | Acceleration, tight streets  |

These map onto the CT1 archetypes: Hackney ≈ Gus (heavy, stable), Roadster ≈ B.D. Joe (speed, poor grip), Hopper ≈ Gena (acceleration and brakes, twitchy). All three share reverse speed of about 10 m/s.

## Drivers

Original characters. No CT likeness, names or voice lines.

| Driver      | Id      | Bio                                                                        | Look                   | Catchphrase                             |
| ----------- | ------- | -------------------------------------------------------------------------- | ---------------------- | --------------------------------------- |
| Ruby Okafor | `ruby`  | Ex-courier from Peckham who knows every rat run south of the river.        | Red jacket, beanie     | "Hold on to something!"                 |
| Dex Mallory | `dex`   | Failed rally driver, successful show-off. Never met a kerb he didn't jump. | Blue jacket, no hat    | "Faster than the Tube, mate!"           |
| Nana Pearl  | `pearl` | Forty years behind the wheel and still holds The Knowledge by heart.       | Green jacket, flat cap | "I've had faster fares in a fog, love." |

## Multiplayer design

| Item        | Decision                                                                                    |
| ----------- | ------------------------------------------------------------------------------------------- |
| World size  | Up to 100 humans per world (`MAX_PLAYERS_PER_WORLD`), bots fill to 20; see [[IO Design v2]] |
| World scope | One city per world; a player joins with `hello { city, car, driver }`                       |
| Authority   | Server simulates at 30 Hz (`TICK_RATE`) and sends snapshots at 15 Hz                        |
| Client      | Predicts own car with the same `stepCar` from `shared`, reconciles with `lastInputSeq`      |
| World       | Shared customers, 40 shared traffic cars (`TRAFFIC_CARS`), shared physics                   |
| Car contact | Players collide with each other and with traffic (`resolveCarPair`, mass-weighted)          |
| Scoring     | Each player has their own shift clock and money; worlds are drop-in, drop-out               |

Design intent:

- **Compete for customers, not for a finish line.** Players see each other's `hasFare` flag. Racing a rival to a green customer is the moment we want.
- **Async shifts in a shared world.** Each player starts their shift whenever they like. A world never waits for a lobby.
- **Rivals are tip sources.** Near misses with other players count like traffic (Crazy Through against a human is the best tip there is).
- **Bumping is allowed, griefing is not rewarded.** Mass decides who gets pushed. _Proposed:_ how player contact interacts with combos, see [[#Open questions and proposed changes]].

## Real-world cities pipeline

```mermaid
flowchart LR
  O[OpenStreetMap\nOverpass API] --> M[tools/mapgen\nnpm run mapgen -- london]
  M --> J[shared/data/london.json\nCityData]
  J --> S[Server\nCollisionWorld, spawns, landmarks]
  J --> C[Client\nthree.js meshes]
```

- Cities are data, never hardcoded geometry. `CityData` holds roads (with kind, width, bridge flag), building footprints with heights, areas (park, water, plaza), landmarks and spawn points, in local metres around an `origin` lat/lon.
- The OSM attribution string ships with the data and must be shown in the client.
- **First city: central London.** Westminster, Trafalgar Square, Soho, South Bank and the Thames bridges.

### London as a level

| Element          | Role in play                                                                                                                                                               |
| ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Landmarks        | Destinations: e.g. Trafalgar Square, Big Ben / Parliament, London Eye, Leicester Square, Covent Garden, Waterloo Station. Exact list comes from the mapgen landmark query. |
| Thames           | Water hazard. Driving into a water area off a bridge triggers a `splash` event.                                                                                            |
| Bridges          | Roads flagged `bridge` cancel water. Westminster, Waterloo, Blackfriars and Lambeth bridges are the chokepoints that make routes interesting.                              |
| Parks and plazas | Open ground: St James's Park, Victoria Embankment Gardens. Shortcuts, as CT beaches and grass were.                                                                        |
| Buildings        | Solid walls. Soho's tight blocks reward the Soho Hopper.                                                                                                                   |
| Pedestrian roads | Drivable shortcuts (it is a Crazy Taxi homage).                                                                                                                            |

London is flat, which [[Crazy Taxi Analysis#Map design|CT2 solved with the hop]]. The hop is our replacement for San Francisco hills.

## HUD and UX

| Element           | Behaviour                                                                                                 |
| ----------------- | --------------------------------------------------------------------------------------------------------- |
| Shift clock       | Large, top centre. Flashes under 10 s. Shows "+5" / "+2" on delivery.                                     |
| Money             | Total earned, top right. Current fare and tips below it while carrying.                                   |
| Destination arrow | Big 3D arrow above the car pointing at the destination landmark. Direction only, no route line, as in CT. |
| Destination card  | Landmark name and distance in metres, shown at pickup and on demand.                                      |
| Fare timer        | Over the passenger / near the arrow; green → yellow → red to match Speedy / Normal / Slow.                |
| Customer markers  | `$` marker over each customer in their tier colour, visible at distance.                                  |
| Tip popups        | Short text plus amount ("Drift +$1.50") with combo count; fades in under 1 s.                             |
| Delivery result   | "SPEEDY +5 s" / "NORMAL +2 s" / "SLOW" banner, money total ticks up.                                      |
| Rivals            | Name tag over each player; a passenger icon when `hasFare` is true.                                       |
| Minimap           | Not in MVP. CT has none, and the arrow plus landmarks should be enough. Revisit after playtests.          |
| Shift over        | Money, fares completed, licence grade, leaderboard position.                                              |

Colour must never be the only signal. Tiers also show distance on the destination card, and the fare timer shows numbers.

## Progression and leaderboard

- One shift = one score: `money` and `fares` completed. The leaderboard stores `username, money, fares, car, driver, playedAt` per entry (`LeaderboardEntry`).
- **Licence grade** at shift end, as in CT (S/A/B/C/D/E). Thresholds must be tuned to our fare scale; CT's $1,000 steps do not fit a game where a long fare pays about $35. _Proposed_ grades are in [[#Open questions and proposed changes]].
- No unlocks or currencies in MVP. All cars and drivers are available from the start.

## Audio direction

- **Original music only.** No licensed tracks, no sound-alikes of specific songs. Direction: fast, loud guitar-driven punk and ska with a London flavour (think pub-rock energy, not a pastiche of any band).
- Stems per intensity: calm on the results card, full band on shift, a drum fill under 10 s.
- SFX: engine (per car), tyre squeal on drift, dash whoosh, hop thump, splash, cash register on delivery, a short coin sting per tip rising in pitch with combo.
- Driver voice lines are the catchphrases in `roster.ts`, voiced originally or shown as text in MVP.

## Legal note

> [!warning] Inspired by, not derived from
> Taxiworld is inspired by the Crazy Taxi series. Game mechanics are not protected, but names, characters, art, music, logos and trade dress are. Rules:
>
> - No Sega names, characters, cab models, voice lines, music or UI art. Do not use the words "Crazy Taxi" in the product, store copy or marketing.
> - Do not use Sega's move names as in-game labels ("Crazy Drift", "Crazy Through", "Crazy Hop", "Crazy Dash", "Crazy Box"). See proposed change 1 below.
> - No real brands as destinations (CT was criticised for it, and it needs licences). Public landmarks only.
> - OSM data is ODbL: show the attribution and keep derived city data under compatible terms.

## MVP scope vs roadmap

| Area        | MVP                                                         | Later                                                                                         |
| ----------- | ----------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| Cities      | Central London                                              | More cities through the same pipeline (Paris, New York, Warsaw…)                              |
| Mode        | Arcade shift (90/60 s + time bonuses), see [[IO Design v2]] | Fixed 3/5/10-minute shifts without bonuses; room-wide timed rounds                            |
| Fares       | Single passenger, 5 tiers                                   | Group fares (multiple destinations, paid on last drop, larger tips)                           |
| Tips        | Drift, near miss, air time, combo                           | Ramps and stunt spots placed by mapgen (stairs, embankments)                                  |
| Challenges  | —                                                           | Skill challenges in the spirit of Crazy Box: drift count, jump distance, traffic run, parking |
| Roster      | 3 cars, 3 drivers                                           | More cars and drivers, cosmetics (paint, hats), unlockable joke vehicles                      |
| Progression | Licence grade, global leaderboard                           | Per-city and per-car leaderboards, weekly boards, personal bests                              |
| World       | Day                                                         | Night, rain and fog (London fog as a visibility hazard), headlights                           |
| Input       | Keyboard, gamepad                                           | Touch                                                                                         |

## Open questions and proposed changes

> [!question] These are proposals, not decisions
> Each item lists the problem, the proposal, and the reasoning. Contract values are not changed by this document.

1. **Rename tip labels (legal).** `TIPS.*.label` uses "Crazy Drift", "Crazy Through", "Crazy Hop", which are Sega's terms. **Proposal:** "Drift", "Close Shave", "Air Time" (or a London-flavoured set such as "Skid", "Squeeze", "Bunny Hop"). Reason: our own legal rule above; changing a label costs nothing now and is expensive after launch.
2. **Hop tips are farmable.** `HOP_VELOCITY = 8` and `GRAVITY = 22` give about 0.73 s of air on flat ground, above `TIPS.hop.minAirSeconds = 0.5`. Hop has no cooldown in `stepCar`, so holding the hop button earns $1 every 0.73 s. **Proposal:** pay the air-time tip only when the hop clears something (passes over a traffic car, player or kerb/obstacle), or raise the threshold above a flat hop's air time once mapgen adds elevation (bridges, embankments). Add a short hop cooldown either way. Reason: CT only paid for jumps that came from the world; a free money button breaks the economy.
3. **Define the fare timer.** The contract has no fare time limit. **Proposal:** `fareSeconds = 8 + distance / 12` (straight-line metres; 12 m/s ≈ an urban average for a good driver), so red ≈ 15-40 s and green ≈ 125 s+. Rating by remaining fraction: Speedy if > 50% left, Normal if > 20%, else Slow. Reason: CT's absolute-second thresholds (CT2: > 9 s = Speedy) suit hand-placed maps; our distances come from real geography, so fractions scale better. Needs playtesting.
4. **Combo rules.** `tip.combo` exists but has no rule. **Proposal:** each consecutive tip increments the combo; tip paid = base × min(1 + 0.25 × (combo − 1), 3); combo resets on contact with a traffic car, on splash, and on delivery or failure. Contact with walls does not reset it (as in CT fan-documented behaviour). Reason: matches CT's "the more combos, the higher the tip".
5. **Player contact and combos.** If player contact resets combos, ramming becomes a griefing tool. **Proposal:** player-to-player contact does **not** reset combos; near misses with players still earn tips. Reason: keeps rivalry about customers, not about sabotage.
6. **Splash penalty.** `splash` exists, the penalty does not. **Proposal:** respawn on the nearest bridge or road point after 1.5 s, keep the fare and its timer running, reset the combo. Reason: the fare timer is already the punishment; losing the fare too would make the Thames feel unfair given the direct-arrow navigation.
7. **Bridge-aware arrow.** A direct arrow across the Thames points into the water whenever pickup and destination are on opposite banks. **Proposal:** keep the direct arrow on the same bank; when the straight line crosses water, point at the nearest sensible bridge entry until the car is on the right bank. Reason: CT's direct arrow worked on maps without a river splitting them; ours has one, and route knowledge should still matter on each bank.
8. **Pickup time bonus.** CT added some clock time at pickup; our contract has none. **Proposal:** keep none for MVP and evaluate after playtests; 60 s with 5/2/0 bonuses may be too harsh on a large real map where the next customer can be 300 m away. Alternative: spawn customers preferentially near players without a fare.
9. **Customer contention.** Two players can reach the same customer in the same tick. **Proposal:** the first player whose car meets the pickup condition in server tick order wins; ties go to the slower car. Also show a short "taken" cue to the loser. Reason: deterministic and explainable.
10. **Licence grades.** CT grades assume CT's money scale. **Proposal:** add `LICENCE_GRADES` to `constants.ts` after measuring playtest earnings; start with E < $100, D $100, C $200, B $350, A $500, S $750. Reason: grades are the only progression in MVP, so they must be reachable.
11. **Stop-zone size by tier.** CT1 varies zone size with fare difficulty ([[Crazy Taxi Analysis#Customers: colour coding, fare timers, stop zones]]). **Proposal:** keep fixed radii (9 m / 14 m) for MVP; revisit if green fares feel too hard.

## Related

- [[Crazy Taxi Analysis]]
- [[index]]
