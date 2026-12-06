# Driving School design

Date: 2026-12-06. Status: built on branch `driving-school`; see [[driving-school]] ledger.

Related: [[Game Design Document]], [[Crazy Taxi Analysis]], [[Game Rules]], [[Client]], [[Terrain and Physics]], [[City Pipeline]].

## Intent

Taxiworld has no place to learn its moves and nothing to do when nobody is online. Driving School is a solo mode of short star-rated lessons on its own small level. It is the genre staple the game lacks (Crazy Box in Crazy Taxi 1, Crazy X in Crazy Taxi 3).

It exists for three reasons, in the user's words:

- it teaches the moves;
- it works with empty lobbies;
- stars give the player something to progress through.

## Decisions made with the user

| Decision          | Outcome                                                                                                      |
| ----------------- | ------------------------------------------------------------------------------------------------------------ |
| What stars do     | Stars are a record. The only currency stays Cab Coins. Each first-time star pays coins once.                 |
| Where lessons run | In the browser, with no game server involved. The server only stores the result.                             |
| Cheating          | Accepted. Payouts are one-time and capped, so a forged result is worth a small fixed pile of cosmetic coins. |
| Streets           | Empty. No traffic, no other cabs, no bots.                                                                   |
| Fares in school   | Simplified: stop in a pickup ring, then stop in a drop-off ring. No fare timer, tips or customer behaviour.  |
| Level             | A dedicated school level, not the London map.                                                                |
| Hop               | Removed from the whole game. The user's words: "it's useless for the game".                                  |

## Goals

- A player can open Driving School from the landing screen and be driving a lesson within a few seconds, with no other players and no WebSocket.
- Three lessons ship: Drift Slalom, Bridge Jump, Three Fares.
- Every lesson takes 30 to 60 seconds and ends with one to three stars, or none.
- A retry is instant.
- Each new star pays Cab Coins once. Guests earn them too, and stars follow a guest who registers.
- Adding a fourth lesson later means adding one definition and, if it needs a new rule, one scorer.

## Non-goals

- Leaderboards or best times for lessons. The results are not trustworthy enough to rank.
- Playing with the server unreachable. A result that cannot be posted is lost in this version.
- Traffic, customers, items, parcels, street coins or missions inside the school.
- New art assets. The level uses the existing facade kit and existing props.
- Unlocking cars, drivers, tuning or cosmetics with stars.
- A lesson editor.

## Anti-goals

- A second currency, or any spendable use of stars. This would break the GDD rule of one currency and no separate points system.
- A forced tutorial. The school is always optional and never gates public play.
- A repeatable coin source. Replaying a lesson for a star the player already holds pays nothing.
- A fork of the multiplayer match code. The school must not copy `client/src/play/match.ts` wholesale.

## Approaches

Three ways of building it were considered.

1. **A third rule mode on the server simulation**, next to public and party. Real fares and traffic would work and payouts would be server-judged. It adds branches to an already large class and costs one world per solo player.
2. **A separate small lesson simulation on the server.** Clean, but fare lessons would need the fare, customer and traffic logic extracted first.
3. **Run lessons in the browser and report the result.** No server load. The browser already has car physics, collisions, ramps and terrain for prediction. It does not have traffic or fare rules, and results are taken on the client's word.

The user picked **3**. The reason: stars only pay a capped, one-time amount of coins, so server-judged results are not worth their cost. The trade accepted with it is empty streets and simplified fares.

## Part 1: remove hop

Hop goes from the whole game, not only the school. This is independent of the rest and should land first, as its own change.

What goes:

- the hop button on keyboard, gamepad and touch, and its entry in How to Play;
- `hop` in `CarInput` and in the `input` message schema (`shared/src/protocol.ts`);
- hop physics and `hopCooldown` in `shared/src/physics.ts`;
- the Hop Over tip (`TIPS.hop`), its detection in `server/src/game/tips.ts`, and `hopOvers` in `ShiftStats`;
- any mission, daily or weekly challenge, speech line or icon that refers to hopping.

What stays: Air Time. It comes from ramps and terrain crests, never from a hop.

Left to the builder:

- The goals `m-hop-over-1` and `d-hop-3` in `shared/src/challenges.ts` go. Whether stored `challenge_progress` rows or metrics columns mention hop goals, and how to retire them without breaking a player's current daily or weekly set.
- Whether a cached old client that still sends `hop` is rejected by the input schema. If it is, players with a stale tab get input errors until they reload. Pick the behaviour that does not break them and say which.

Note: searching for "hop" also matches "shop". Search for whole words.

## Part 2: the school level

A new level with the id `school`, stored as `shared/data/school.json` in the existing `CityData` format, so the renderer and `CollisionWorld` load it unchanged.

- **What it is.** A walled, flat paved training yard, roughly 400 by 300 metres. The ground is plaza paving with asphalt road strips where the lessons run, because asphalt only comes from roads in this format. No new surface kind is added (my call). A few buildings stand around the edge so it reads as a place and not a void. The perimeter stops the cab leaving.
- **How it is made.** A small script under `tools/` writes the file from a hand-authored layout. Nothing comes from OpenStreetMap. This keeps the project rule that levels are data, never hardcoded geometry.
- **What is on it.** Three areas, one per lesson, far enough apart that one run never drives through another's props:
  - a slalom strip;
  - a ramp facing a water channel, with a landing area beyond it;
  - a small block of yard roads with three pickup and three drop-off spots.
- **Where it must not appear.** `school` is not a public city, not a party district, and has no leaderboard, hotspots or ad slots.

- **How it is registered.** `school` gets its own constant and does not join `CITIES`: party map choices and the random pick draw from that list (`shared/src/party.ts`). The city route (`server/src/http/public.ts`) validates against the city list, so it must also accept `school`. Every `CityData` field is required, including an encoded `terrain` and an empty `adSlots`.
- **The water channel (my call).** An interior water polygon under 2000 m² that touches no edge of the level bounds. Physics treats that as flat ground with drag. A polygon on the bounds would become a river whose shore walls block even an airborne car, and a larger one needs the server-only splash respawn. The terrain is not carved. The run ends the moment the car lands, so a short landing is never driven on.

Left to the builder: the exact layout and dimensions.

## Part 3: lessons

A school course is called a **lesson**, in the interface and in code. "Challenge" already means the daily and weekly goals (`challenge_progress`, `ChallengeRepository`, the garage's challenges tab), and the two must not be confused (my call).

A lesson is a definition in `shared/`: an id, a name, a one-line instruction, a start pose, a time limit, a scorer kind, the course points that scorer needs, and three star thresholds. Definitions live in `shared/` because both sides need them: the client to run the course, the server to turn a score into stars.

One shared function turns a score into stars for a given lesson. It is the only place thresholds are read.

A test checks every definition against the school level: the start pose and every course point lie inside the perimeter and clear of buildings, and the jump lesson's ramp exists in the level's props.

### The three lessons

All numbers below are starting values. They are the builder's to tune by driving, and the final values go in [[Game Rules]].

| Lesson       | Teaches                        | Limit | Score                                   | ★                  | ★★          | ★★★        |
| ------------ | ------------------------------ | ----- | --------------------------------------- | ------------------ | ----------- | ---------- |
| Drift Slalom | Drifting                       | 40 s  | Gates crossed while drifting, out of 10 | 4                  | 7           | 10         |
| Bridge Jump  | Speed and ramp approach        | 30 s  | Landing distance past the ramp lip      | Clears the channel | Second line | Third line |
| Three Fares  | Braking and stopping on a mark | 60 s  | Seconds left after the third drop-off   | Finished           | 8 s         | 15 s       |

**Drift Slalom.** Ten cone gates in a weaving line. Gates are crossed in order. A gate scores only if the car is drifting as it crosses, using the drift state physics already reports. A gate crossed without drifting, or missed, scores nothing and the run continues. The run ends at the last gate or when time runs out.

**Bridge Jump.** One run-up, one ramp, one jump. The score is the distance from the ramp lip to where the car lands, using the launch and landing that physics already reports. Lines painted on the landing area show the three distances. Landing short of the far bank scores no stars. The run ends on landing, or when time runs out without a launch.

**Three Fares.** Three pickup and drop-off pairs in a fixed order. The player must come to a stop inside the ring. The guide arrow, pickup ring and destination beacon are the ones the main game uses. The run ends at the third drop-off or when time runs out.

### How a run goes

1. The player picks a lesson. The cab appears at the start pose and a 3-2-1 countdown runs.
2. The clock starts. The player drives. Physics is the shared `stepCar` at the server's tick rate, run locally.
3. The run ends by its own rule or on timeout.
4. A results card shows the stars, the score, and any coins just earned.
5. Retry, next lesson, or back to the list. A retry key works at any time during a run and restarts from the countdown.

The player's chosen car, driver, tuning and cosmetics apply, as in the main game. With no `welcome` message to carry the car spec, the client builds it with the shared `tunedSpec` from the loadout it already fetches for the garage.

Slalom cones are drawn by the run from the lesson's course points. They are not level props and have no collision, and touching one costs nothing: the gate either scored or it did not (my call).

## Part 4: stars and coins

### Rules

- The server keeps the best star count per player per lesson.
- A star the player did not hold before pays **10 Cab Coins**. With three lessons the school pays 90 coins in total, about one and a half S-grade shifts. This is my proposal; the user has not set the amount.
- A result with the same or fewer stars changes nothing and pays nothing.
- Guests earn stars and coins under their guest id. When a guest registers, stars move to the account the same way wallet coins and challenge progress do. Where the account already has stars for a lesson, the higher count wins and no coins are paid twice.

### Server

One new table holds best stars per owner and lesson. Coins are credited through the existing `WalletRepository.credit`, with a reason of its own and one ledger reference per lesson and star number. The ledger's unique `(owner_id, reason, ref)` is what makes a star pay once, including after a retry, a double post or a guest handover.

Two endpoints, both behind the existing session token:

- **Post a result.** The client sends the lesson id and the raw score, never the star count. The server rejects an unknown lesson or a score outside the range that lesson can produce, derives stars with the shared function, stores the best, credits coins for new stars, and returns the stars now held, the coins just paid and the wallet balance.
- **Read stars.** Returns the player's stars for every lesson.

Guest handover needs a transfer step for stars added to `handOverGuest` (`server/src/auth/guestHandover.ts`), next to the wallet's. The wallet's own transfer already drops duplicate ledger rows, so nothing pays twice.

Left to the builder: route names, table name and columns, and the response shapes, following the conventions of `server/src/http/shop.ts` and migration `003`.

### What the checks are for

The range check stops accidents and lazy forgeries. It is not anti-cheat and must not grow into it.

## Part 5: client

### Entry

The landing screen gets a third action next to **Drive** and **Play with friends**: **Driving School**. It goes through the same name, car and driver step as Drive, which is what creates the guest session, and then opens the school screen (my call).

### School screen

Plain DOM, built with the existing `el()` helper and styles.

```
DRIVING SCHOOL                         ★ 5 / 9
┌──────────────────┐ ┌──────────────────┐ ┌──────────────────┐
│ Drift Slalom     │ │ Bridge Jump      │ │ Three Fares      │
│ ★ ★ ☆            │ │ ★ ★ ★            │ │ ☆ ☆ ☆            │
│ Drift through    │ │ Clear the        │ │ Three passengers │
│ every gate       │ │ channel          │ │ in 60 seconds    │
│ [ Drive ]        │ │ [ Drive ]        │ │ [ Drive ]        │
└──────────────────┘ └──────────────────┘ └──────────────────┘
[ Back ]
```

### During a run

```
        0:27                         Gates 6 / 10
   Drift through every gate              [R] Retry
```

A clock, the instruction, the live score, and the retry hint. Nothing else from the public HUD: no money, no fare card, no combo, no minimap route, no mission card. Esc / P opens the same pause menu as public play, and the lesson clock stops while it is open.

### Results card

```
DRIFT SLALOM
★ ★ ☆
8 of 10 gates
+10 Cab Coins   (new star)
[ Retry ]  [ Next ]  [ Back to school ]
```

### Structure

A school run has no connection. It needs the level view, the cab, the camera, input mapping, the local physics loop, and a scorer.

The risk in this project is here. `client/src/play/match.ts` is large and built around a socket, a predictor and snapshots. The school needs the parts of it that draw and drive a cab and none of the parts that talk to a server. The builder must find that seam and reuse the rendering, camera, input and audio pieces. If a piece can only be reached through `Match`, extract it so both use it. Do not copy it.

Markers come from what exists. The guide arrow, pickup ring and destination beacon in `render/markers.ts` have no dependency on a match. The cone model exists only as dressing inside the blockade prop (`render/closures.ts`), which is also a solid wall, so the cone drawing has to be lifted out for the school to use on its own. Painted lines use the instanced layers.

On CrazyGames and Poki, a school run counts as gameplay. It calls the same gameplay start and stop hooks a shift does.

Left to the builder: module layout, how the school screen and run are mounted from `main.ts`, the retry key on touch and gamepad, and whether scorers run in `shared/` or `client/`. Scorers that only read `CarState` and course points belong in `shared/`, where they can be tested without a browser.

## Error handling

- **Result post fails.** The results card still shows the stars earned in the run and says they could not be saved, with a retry-save action. No stars are shown as held until the server confirms.
- **Session expired.** The player returns to the landing screen with the existing notice, and that one result is lost. Guest sessions last 24 hours and account sessions 7 days, so this is rare (my call).
- **Level fails to load.** The school screen shows an error and a way back, as a failed city load does today.
- **Unknown lesson or impossible score.** The server answers with a client error and stores nothing.

## Testing

- **Shared.** The star function at each threshold and either side of it. Each scorer driven by a real `stepCar` run over a synthetic course: a drifting crossing scores, a straight crossing does not, gates out of order do not, a short landing scores nothing, a stop inside a ring counts and a drive-through does not. The definition-against-level test from Part 3.
- **Server.** Posting a result stores the best and pays for new stars only; a repeat pays nothing; a worse result changes nothing; an unknown lesson and an out-of-range score are rejected; a guest's stars reach the account on registration and pay nothing twice. These run against the in-process database, like the wallet tests.
- **Hop removal.** Existing stunt tests lose their hop cases. An input carrying no `hop` is accepted.
- **By driving.** Each lesson is driven in a browser to all three star levels before thresholds are final. Three stars should take a competent player several tries; one star should come on a first or second run.

## Docs to update

- [[Game Design Document]]: a Driving School section, and the removal of hop from the moves and controls.
- [[Game Rules]]: lesson rules, final thresholds, the per-star payout, and the removal of Hop Over.
- [[Protocol]]: `hop` leaves the input message; the two school endpoints.
- [[Client]]: the school screen and the connectionless run.
- [[Terrain and Physics]]: hop removed.
- [[City Pipeline]]: the school level and the script that writes it.

## Open with the user

- The payout of 10 coins per star is a proposal.
- Dash has no lesson of its own. A fourth lesson for it was left out because three were asked for.
