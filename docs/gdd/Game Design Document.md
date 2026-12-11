---
title: Taxiworld Game Design Document
tags:
  - gdd
  - design
status: living
updated: 2026-12-06
---

# Taxiworld — Game Design Document

> [!abstract] One line
> A joyful, globe-trotting taxi-driving playground where getting passengers to their destinations is only half the fun — the other half is how spectacularly you get there.

Taxiworld is a browser .io arcade taxi game. One real city, built from OpenStreetMap, is packed with up to 100 players plus bots. Everyone hunts the same customers against a shrinking shift clock, steals passengers by ramming, and earns tips for driving with style.

> [!info] How to read this note
> This note holds the **stable intent**: the game the user wants and why. It changes rarely.
>
> - Exact numbers and rules the server enforces: [[Game Rules]], `shared/src/constants.ts`, `shared/src/roster.ts`, `shared/src/physics.ts`. If this note and the code disagree, the code wins and this note is updated.
> - What to build next, open tuning questions and the "better" checklist: [[Improvement Loop]].
> - Items marked **current design** are calls made while writing the design, not decisions the user stated. They stand until the user changes them.

## Identity

| Item       | Decision                                                                                                                                                                                                                                                             |
| ---------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Genre      | Arcade taxi driving, .io multiplayer                                                                                                                                                                                                                                 |
| Platform   | Web browser, desktop and mobile both first-class. No install.                                                                                                                                                                                                        |
| Session    | Drive within 5 s of landing into synchronized 3:00 (180 s) on-demand .io waves with ≤ 15 s join windows, Chaos Orbs, London Live Events (VIP Gatherings, Museum Heist, Hot Potato & Tourist Flood), Rush Hour climax, and synchronized finish + Next Round re-queue. |
| World      | One live city for everyone. Central London is the only city at release; other cities, weekly rotation and the city vote come after release.                                                                                                                          |
| Look       | Chunky low-poly, saturated colours, expressive characters, recognisable landmarks, dramatic camera, playful arcade UI, exaggerated speed effects                                                                                                                     |
| Score      | Pounds (£) earned in a shift: fares plus tips. Nothing else.                                                                                                                                                                                                         |
| Monetising | No real-money pay-to-win. Real-money items (planned) are cosmetics only; gameplay cabs & signature perks unlock strictly with earned Cab Coins.                                                                                                                      |

The storyboard loop is the whole game in nine panels: pick a city, hit the streets, find a passenger, race through traffic, pull off stunts, drop off at speed, collect the style reward.

## Pillars

1. **Every fare is a sprint.** A trip lasts from about 20 seconds to a couple of minutes, scaling with the driving route ([[Game Rules#Fare timer]]), and has a start, a route choice and a finish. Failure is cheap; the next customer is seconds away.
2. **Show-off driving pays.** Drifts, close shaves, big air and smashed stalls earn tips that grow with combos. Reckless driving is rewarded as long as the passenger arrives on time.
3. **Spectacle and joy.** Every action should look and sound bigger than real life: passengers leap into the cab, crowds cheer, the camera kicks, tips pop in loud type. A player who earns nothing should still grin.
4. **Crowded, not lonely.** The city is full of rivals going for the same customers. You race them to a fare, ram them to steal it, and chase the crown. Other players are the replay value the single-player genre never had.
5. **Know the real city.** The map is a real place. Learning that Waterloo Bridge beats Westminster Bridge from Soho to the South Bank is the skill ceiling, like a London cabbie's "The Knowledge". The day's events change which streets work, so the skill is never finished ([[#Daily city events]]).

## Anti-goals

- **No real-money pay-to-win.** Real-money purchases never make a player faster, tougher or richer per shift. Coin-earned cab upgrades sit on a bounded `+4.2% → +7.0%` performance-index band with specialist perks (`shared/src/roster.ts`).
- **No waiting in public play.** No lobbies, matchmaking screens, loading gates between shifts or forced tutorials in the public worlds. Private parties are the one opt-in exception: a group that chooses to play together waits in a party room ([[#Private parties]]).
- **No separate points system.** Style shows as louder tip popups and combos, always in £.
- **No grind.** Challenges reward style and variety, never hours played.
- **No griefing reward.** Ramming is a tool for stealing passengers, not for ruining someone's run: cab-vs-cab contact never resets a combo, and fresh pickups are briefly immune.
- **No licensed or derived material** (see [[#Legal]]).

## Reference images

Mood targets, not specs. They show the energy, palette and framing we want; HUD details in them are not requirements. Do not reproduce the "CRAZY DROP-OFF" text or the "I ♥ NYC" billboard, or any logo, brand or the storyboard's working title.

![[storyboard.png]]
The core loop in nine panels: city select, GO!, pickup, passenger hype, traffic weaving, big jumps, style popups, high-speed drop-off, rank card.

![[sf-big-air.png]]
San Francisco's signature (after release): hills that turn into jumps, coin trail and ring in the air, cheering crowd, air-time popup.

![[ny-downtown-rush.png]]
New York's signature (after release): dense traffic, hoops over the avenue, combo counter. The lap/position race HUD is a "maybe later" mode, not core (**current design**).

![[london-pickup.png]]
Our first city and the closest target: Westminster, the Eye, a double-decker, a passenger leaping into the cab, drift smoke, minimap.

![[sf-dropoff.png]]
Drop-off spectacle: glowing stop ring, passenger jumping out, combo burst, speed blur. Its nitro bar is built: hold the nitro control to burn for extra speed, and style driving refills the meter ([[Game Rules#Nitro]]).

Art detail: [[Art Direction]].

## Session flow and core loop

```mermaid
flowchart LR
  L[Home showroom: name, cab, persona, Drive] --> W[Join live wave <= 15 s in, or open fresh 180 s wave]
  W --> S[Synchronized 3:00 shift: 3-Act escalation]
  S --> F[Find a customer: colour and badge = passenger type]
  F --> P[Stop at the customer]
  P --> D[Drive to the landmark: tips, coins, rivals]
  D --> O{Stopped at the drop-off\nbefore the fare timer ends?}
  O -- yes --> R[Paid fare + additive bonus pool\nSpeed bonus: +30% + Nitro / +10% / +0%]
  O -- no --> X[Fare failed, tips lost]
  R --> F
  X --> F
  D -. rammed .-> Y[Passenger stolen]
  Y --> F
  S -. clock hits 0, no fare aboard .-> E[Synchronized Podium & Results card]
  S -. clock hits 0, fare aboard .-> L[Up to 5 s last-fare finish]
  L -. fare ends .-> E
  E -- Enter --> S
```

- **Land and drive in 5 seconds**, measured from page load to the cab moving. Brand-new visitors on a normal landing route (no stored session, no party invite, and first-time intro not yet completed) auto-drop into the 45 s **Rookie Intro** on `london-westminster` with a ~25 s scripted **Golden First Fare** (~36 m ahead) and non-blocking HUD cues (`SLOW DOWN IN RING TO PICK UP`, `HOLD SHIFT FOR NITRO!`, `BRAKE IN THE RING TO DROP OFF!`), while full `london` prefetches in the background so **Join Live London** is instant afterwards. Returning players and party invites land directly in the home showroom, where **Drive** holds focus alongside repeatable **Solo Practice** (90 s, **0 Cab Coins**). A new player wears a random persona built from free pieces.
- **Join.** The player goes into the fullest live wave within its 15 s join window (or opens a fresh wave), spawning into a **4–5 cluster Pack Start** around active corridor hubs already on shift. Late joiners (≥ 3 s in) replace an off-screen idle bot and get a Hot Drop full Nitro tank. A customer always waits close to the spawn.
- **Shift.** Public waves run a shared 180 s (3:00) clock with **Paired Active Corridors** and a choreographed event rhythm: **Chaos Orb #1** at `2:30` remaining (10 s telegraph, 15 s live), a **London Live Event** at `2:00` remaining (8 s telegraph, 35–40 s live — VIP Gatherings, Museum Heist, Hot Potato, or Tourist Flood), **Chaos Orb #2** at `0:45` remaining, and **Act-3 Rush Hour** over the final `0:30` (+50% fares & 1.5× tips). Speedy and Normal drop-offs pay **+30% (+ Nitro refill)** and **+10%** fare bonuses rather than adding personal time, and splashing hits the fare timer rather than the shared clock. The final **5 displayed seconds** stretch progressively across **7.0 real seconds** (`5 → 0`) before everyone finishes together on the exact same tick (`0:00 · TIME'S UP!`).
- **Results.** At zero, the camera glides up right beside the cab and accelerates gently like a chase drone down London's streets into the synchronized Westminster 3D podium / results card showing licence grade (E to S), money, fares, poaches and wave rank. Clicking **Next Round** re-queues into a fresh live wave so rewarded-ad viewers never hold back players starting immediately.
- **Leave.** Leaving is instant. A dropped connection gets a short grace period to resume the same cab.

This is the Crazy Taxi loop with one change that drives everything else: the city is shared, so the customer you are heading for can be taken, and the passenger you carry can be stolen.

## Fares, tips and combos

Design level only. Formulas, amounts and thresholds: [[Game Rules#Customers]], [[Game Rules#Fare timer]], [[Game Rules#Tips]], [[Game Rules#Combo]].

### Customers and fares

- Customers wait near roads, cluster at city **hotspots** (stations, squares, markets) and also appear near empty cabs, so nobody drives far to find work.
- Their **colour** and badge show their passenger type. Longer fares pay more and give more time.
- **Pickup and drop-off** need a near-stop inside a ring, on the ground. A near-stop rather than a full stop suits analogue physics and network latency. Drop-off rings are larger because landmarks have no single door.
- Every customer is visible to everyone. The first cab to stop gets them; on a tie, the slower cab wins.
- **Pay** = a base fare fixed by distance at pickup, plus tips earned on the way. Taking the long way never pays more.
- The **fare timer** routes a brisk human drive (`route / 12.5 + 7.5`) with 10 % to spare. Finishing with > 50 % left earns **Speedy** (+30 % fare + Nitro refill).

### Passenger types

Besides the regular passenger, five specialist customer kinds are open to every player from the start (no Rep-tier lock). Their kerb colour and badge show the kind, and the first pickup of each kind triggers a one-time `NEW!` pickup shout:

| Type          | Kerb Colour | What they want             | How it changes your driving                                                                                                 |
| ------------- | ----------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| In a Hurry    | Red         | A quick drop-off           | Less time on the fare timer, and the fare pays 2.5× base.                                                                   |
| VIP           | Gold        | A premium ride             | The fare pays double. Rivals see a crown on your cab and can steal the passenger with a softer hit.                         |
| Group         | Purple      | Several drop-offs in a row | Each drop-off is a fare, with a bonus at the last one.                                                                      |
| Wrecking Crew | Orange      | Smash traffic for bonus    | Touching traffic never resets your combo; traffic cars fling 1.5× harder (+£3/car + nitro) and props pay 3× Smash tips.     |
| Drift Sensei  | Cyan        | Turbo-drift combos         | Drift mini-turbos charge 35% faster with a slicker slide; each release stacks +20% fare (up to +100%) and slips tailgaters. |

Exact numbers: [[Game Rules#Passenger types]].

### Tips

Tips are the style reward. They pay only while carrying (except Poach), build up on the fare, and are lost if the fare fails or is stolen.

| Tip         | Earned by                                                                      |
| ----------- | ------------------------------------------------------------------------------ |
| Drift       | Kicking into and holding a slide (ticks bonus tips every 1.5 s on long drifts) |
| Close Shave | Passing very close to a car at speed without touching                          |
| Air Time    | Real air off a crest or ramp                                                   |
| Smash       | Breaking a food cart, bin or bollard                                           |
| Shortcut    | Running one of London's named shortcuts clean, with a fare aboard              |
| Slingshot   | Drafting behind a rival cab until the wind-tunnel launches                     |
| Poach       | Stealing a rival's passenger (see [[#Multiplayer (.io)]])                      |

- Labels come from `TIPS` in `shared/src/constants.ts`.
- With Wrecking Crew (`menace`), Smash tips pay triple and traffic hits advance your combo instead of breaking it.
- Air only pays when it comes from the world: a terrain crest or a ramp.
- **Combos:** tips close together raise a combo that multiplies each tip, capped. Hitting traffic, splashing, or the fare ending resets it. Walls and other cabs do not, so rivals cannot break your combo by bumping you.
- Style must be **visible**: every tip pops in loud type with its amount, the combo counter grows, the driver fist-pumps and crowds cheer. A bigger combo should look and sound bigger.

## Multiplayer (.io)

The city is crowded with real players who are always around and compete hard, like any .io game. Rules: [[Game Rules#Worlds]], [[Game Rules#Poaching]], [[Game Rules#Parcels and items]], [[Game Rules#Coins]], [[Game Rules#Visible rank]], [[Game Rules#Bots]].

| System           | Design intent                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Worlds           | Up to 60 humans per wave. On-demand waves group arrivals within a 15 s join window before opening the next wave, so everyone competes on a fair 3:00 scoreboard without lobby waiting.                                                                                                                                                                                                                                                                                                                                      |
| Shared customers | Racing a rival to the same green customer is the core multiplayer moment.                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Poaching         | Boost-ram, high-speed sideswipe, or Bash (`F` / `A` / `YOINK`, free when moving > 20 mph on a `3 s` cooldown) a VIP or Crown carrier to yoink their passenger straight into any of your 3 uniform seats (stacking behind an active fare as a queued leg, preserving momentum as you slice past). Bashing a regular rival shoves them hard out of your lane instead of paying out cash or coins. The poached victim loses tips, combo and a rank tier; fresh pickups, drop-off approaches, and recent victims stay shielded. |
| Slipstream       | Tailgating behind a moving cab for ~1 s (`4.5–34 m` wake cone) trickles free Nitro (+5% suction pull), builds a visible wind-tunnel cone & rising turbine hum, then launches a `2.6 s` **Slingshot** (+20% top speed, +45% accel) that resets Bash cooldown, extends Bash lock-on (+6 m), boosts lunge/shove, and arms boost-ram Yoinking.                                                                                                                                                                                  |
| Parcels          | Mystery parcels on the roads hold one of 12 items (Fare & Coin Magnet, Rocket Vault, Micro Cab, Oil Slick; Shockwave Blast, Overdrive Ghost, Midas Smash, Rocket Spring; Juggernaut Bus, Royal Escort, Tube Express, Drift Storm). The poorer you are in the world, the better your odds of a rare item: a catch-up tool.                                                                                                                                                                                                   |
| Coins            | Spinning Cab Coins in trails along roads and rings over ramps and bridges give every street a line worth taking. Collecting a whole trail or ring in one go pays a bonus.                                                                                                                                                                                                                                                                                                                                                   |
| Visible rank     | A streak of Speedy/Normal drop-offs upgrades your cab (`plain` → `chrome` +15% → `gold` +35% → `royal` +60% fare multiplier). A bad fare or a poach drops a tier. Others can see who is hot.                                                                                                                                                                                                                                                                                                                                |
| Crown            | The richest cab on shift wears a crown, visible on name tags and on the live board. Poaching the crown pays a bounty, so the leader is everyone's target.                                                                                                                                                                                                                                                                                                                                                                   |
| Live board       | Top 5 earners on shift in this world, plus your own "#rank of N", always on screen.                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Bots             | Bots fill every world to **60 cabs** (`WORLD_BOT_FILL = 60`), step aside off-screen first as humans join (including late arrivals), and a Rival Director matches bot routes, relocates distant idle bots toward active corridors, and pulls bots city-wide to Surges and Chaos Orbs. They carry a **BOT** tag and never appear on persistent boards.                                                                                                                                                                        |
| Traffic          | Shared AI traffic is the obstacle course and the Close Shave source. Hitting it resets your combo. It scales with the city's road length, keeps to one-way streets, queues behind slower cars, slows on climbs, crests and corners, and tilts with the road.                                                                                                                                                                                                                                                                |

> [!note] Coins: built
> Street coins pay **Cab Coins** into the **wallet** (see [[#Economy and metaprogression]]), not the shift score. Rules: [[Game Rules#Coins]], [[Game Rules#Wallet]].

## Private parties

A group of friends on a call, or in the same room, can play a private game together. One person creates a party and shares its code or link. Everyone gathers in a waiting room and plays the same rounds at the same time. Rules and numbers: [[Game Rules#Parties]]. Messages: [[Protocol#Parties]].

- **Who it's for.** Small groups who want to play together. Joining needs no account.
- **Flow.** **Play with friends** on the home screen creates a party. Opening the link joins it, after the usual name, car and persona step. The host sets the rounds, a district or Random for each round, the bots and the timer, then starts.
- **Rounds.** Everyone starts on the same countdown and drives the same district at the same time. The round ends when every driver's clock has run out, or at a hard cap. An interlude shows the standings and the next district. The winner is the player with the most money over all rounds.
- **Bots.** The host picks how many cabs fill the district: none, a few, or busy. Bots play the public rules.
- **Timer.** By default every driver has a personal clock that grows with each drop-off. The host can switch to one shared clock (1 to 5 minutes), so everyone stops together when the clock hits zero.
- **GPS.** The host can switch the route guidance off for the whole party, and each player can switch it off for themselves. The beacon and a straight-line distance stay on.
- **Two players minimum.** A party needs at least two humans to start. A solo party would be a way to farm Cab Coins, so a round that drops below two humans ends the game early.
- **Economy.** Party shifts pay the grade payout and street coins, as in public. They pay no placement bonus and stay off the public boards and personal bests.

## Driving School

Driving School is a solo mode that teaches the moves. It runs in the browser, so it needs nobody online and no server round trip per run. Rules and numbers: [[Game Rules#Driving School]].

- **Who it's for.** Players who want to learn the controls before a shift, with no other cabs on the road.
- **Lessons.** Three lessons, each rated in stars:
  - Drift Slalom: drift through ten gates in 40 seconds.
  - Bridge Jump: clear the water channel with a ramp jump in 30 seconds.
  - Three Fares: drop three passengers in 60 seconds.
- **Stars.** Each lesson keeps its best result as up to three stars. A star is a record. It is not a score and ranks nobody.
- **Pay.** Cab Coins are the only currency. Each new star pays 10 Cab Coins once. A replay that earns no new star pays nothing. There are no leaderboards.
- **Empty streets, simple fares.** A lesson has no other cabs. Three Fares shows a customer waiting at each pickup, riding in the cab and getting out at the drop-off. The three customers are fixed, the same on every run, not generated. Lessons pay no tips and no fare money.
- **Breakable yard.** Bins, bollards, stalls and the plaza furniture break in a lesson as they do in public play. Breaking them pays nothing and changes no score.
- **Optional.** Nothing in public play or shifts depends on stars, and no lesson is needed to start a shift.
- **Anti-goals.** Driving School respects both rules in [[#Anti-goals]]. It is opt-in, so it is not a forced tutorial. Its stars add no second score beside £, because a star only pays Cab Coins once.

## Cities

### One live city, rotating weekly

- Everyone plays the **same live city**. It rotates **weekly**, and the **community votes** on the next one. **After release.**
- A new city every week keeps "know the real city" fresh and gives returning players a reason to come back.
- Candidate cities from the references, after release: New York, San Francisco, Tokyo, Rio, Paris. London is the only city at release, and the only city the public worlds play. Its districts exist for private parties ([[#Districts]]).
- Decision 2026-12-07: London is the only city at release; other cities, rotation and the city vote come after release.

### Daily city events

- Each UTC day the server closes or clogs a few streets. The count follows the city's area, from 2 to 10 events. The picks are automatic and the same for everyone.
- Three kinds. **Protest** and **collapsed road** are shut: the street is closed across its full width with a barricade at each end. A protest has a crowd standing behind the barricades; a collapse has rubble between them. **Roadworks** clog one side with cones and barriers. Routes do not change; a cab can weave through or smash them.
- Everyone on the server shares the day. A world keeps the day it opened with. A player joins a world of the day their client loaded, and the server accepts today and yesterday. A party round uses the day current when the round opens.
- The player sees a `Today in <place>` line at shift start, shut streets on the minimap, a GPS route that avoids them, and no customers on a closed street that day.
- No weather: the day changes only the streets.
- Rules and numbers: [[City Pipeline#Daily events]], [[Server#City events]]. Design rationale: [[2026-12-06-daily-city-events-design]].

### Districts

Districts are compact parts of London for private parties ([[#Private parties]]). A small group keeps running into each other on a map this size. Each district is a runtime-derived playable zone over `london.json` (see `shared/src/districts.ts`), not a separate generated city file: roads, blockades and hoarding are derived in memory from the parent city, and districts skip daily events.

| District                   | Id                     | Size (approx.) |
| -------------------------- | ---------------------- | -------------- |
| Westminster & the Eye      | `london-westminster`   | ~1018 × 945 m  |
| Covent Garden & the Strand | `london-covent-garden` | ~969 × 890 m   |
| Soho & Piccadilly          | `london-soho`          | ~969 × 890 m   |
| All of Central London      | `london`               | 2215 × 1668 m  |

Districts are never in the public rotation. Details: [[City Pipeline#Districts]].

### Generator

Cities are data, never hand-built geometry. `tools/mapgen` turns an OpenStreetMap area plus real terrain elevation into one `CityData` file that server and client both load: roads with bridges, building footprints and heights, parks and water, landmarks, spawn points, ramps and smashable props. A new city is a config entry in `tools/mapgen/cities.ts` and `npm run mapgen -- <city>`. Details: [[City Pipeline]].

Real elevation is exaggerated so even gentle cities get drivable hills; a hilly city uses less exaggeration.

### Signature feature per city

Each city needs one feature that changes how it drives, so a week in it feels different:

| City              | Signature                                                        | Status        |
| ----------------- | ---------------------------------------------------------------- | ------------- |
| London            | The Thames and its bridges as chokepoints; the river as a hazard | Built         |
| San Francisco     | Steep hills that launch you into big air                         | After release |
| New York          | Dense traffic on a tight grid                                    | After release |
| Tokyo, Rio, Paris | To be chosen when the city is added                              | After release |

### Shortcuts

London has seven named shortcuts: two footbridges, routes through passages in buildings, a kicker ramp and a barrier slalom. Each has traffic cones at both gates and a dashed line on the minimap, so a player can learn them. A clean run with a fare aboard pays a Shortcut tip, once per customer and with a cooldown per cab. The rules and numbers are in [[Game Rules#Shortcuts]].

### What is generated and what is city-specific

| Generated for every city (from map data)         | City-specific (hand-made, optional)                                                                     |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| Roads, bridges, buildings, parks, water, terrain | Hero landmark models (London: Elizabeth Tower, Parliament, London Eye, Nelson's Column)                 |
| Landmarks as destinations, spawn points          | Flavour pack: traffic and props (London: double-decker buses, phone boxes), animals (Household Cavalry) |
| Ramps, smashable street props, coin sites        | Hotspot landmark ids (`CITY_HOTSPOTS`)                                                                  |
| Generic street life, crowds, traffic             | Per-region elevation attribution line                                                                   |

A city is **voteable before** its hero landmarks and flavour pack exist (**current design**). The generated city must already be fun on its own; the hand-made layer adds recognition and charm.

## Economy and metaprogression

Gameplay progression lets every player earn distinctive specialist cabs via Cab Coins while never selling power for real money.

### Two kinds of money

| Money       | What it is                                               | Lives     |
| ----------- | -------------------------------------------------------- | --------- |
| Shift money | The score: fares plus tips, in £                         | One shift |
| Wallet      | Persistent in-game currency, **Cab Coins**, for the shop | Account   |

### Wallet sources

- **Street coins** go to the wallet, not the score.
- **Shift placement**: rank and licence grade pay out at shift end (S best). Payouts were raised by half when shifts got longer, so shop progress per minute of play stays about the same. See [[Game Rules#Shift payout]].
- **Missions**: one goal per shift, picked at shift start and shown on the HUD. Completing it pays the wallet. See [[Game Rules#Missions]].
- **Challenges**: three daily and three weekly goals, the same for everyone. They reward style and variety, never grind (**current design**). City-specific challenges come after release. See [[Game Rules#Challenges]].
- **Driving School**: each new star pays 10 Cab Coins once. See [[Game Rules#Driving School]].

### What the wallet buys

- **Cabs:** seven coin-unlockable cabs, 240 to 1,200 Cab Coins each (see [[#Cars and drivers]]). Earned purely with Cab Coins (never real-money gated), sitting on a gentle `+4.2% → +7.0%` upgrade curve with specialist passives.
- **Cosmetics:** paint (with a gloss, metallic, pearl or matte finish), roof signs, trails, horns, persona pieces (hair, beards, hats, clothes), window and lamp tints, layered decals and a free vanity plate. The Hackney Classic also takes visual body-kit parts in the spirit of NFS: Most Wanted (2005): bumpers, skirts and bonnet. Rims, tyre profile, spoilers and exhaust tips fit every cab. Visual parts never change handling. Emotes are not built. Bought with the wallet only. See [[Cab Customisation]].
- **New garage content**, one line per kind: paint (six more colours), roof sign (two), trail (two), horn (two voices), window tint (one), lamp tint (one), decal band (one), decal stripe (two), decal graphic (three, Hackney Classic only), rims (Wire Wheels) and spoiler (Big Wing).
- **London black cab:** a free body choice for the Hackney Classic's handling, in a fixed black livery. It takes a roof sign, trail and horn, but no paint, decals or body kit.

### The garage showroom

The garage is where the wallet is spent, and it is the home screen. The cab sits on its stand in a bright workshop, and the home menu presents 5 focused hubs (**Drive**, **Solo Practice** with a **No coins** badge, **Garage**, **Play with friends**, **Rewards & Goals**) with notification dots when a cab is affordable, a free wheel spin is ready, or a challenge is completed. Opening **Garage** exposes **Cabs**, **Customise**, and **Driver Persona** tabs; **Customise** opens the category rail down the left and a bottom strip where each part is tried on live while the camera frames it. Opening **Rewards & Goals** houses **7-Day Streak**, **Daily Wheel**, **2× Coins Booster**, **Driving School**, **Challenges**, **Rush Pass**, **Hot Shift**, and **Leaderboard**. One action button on the info card buys, fits or removes the item.

### Real money and guests

- **Not built.** No premium currency and no real-money checkout exist yet. Both need a payment provider decision. The design intent is a **premium currency** that buys cosmetics only (**current design**).
- **Guests** earn, keep and spend Cab Coins, cabs and items under a guest id, for as long as their browser keeps its session (400 days, sliding). Registering or logging in moves it all to the account. The garage and persona editor invite them to register (**current design**).
- Shop prices and challenge rewards are tuning values in code. Open questions live in the [[Improvement Loop]], not here.

### Cars and drivers

Cars carry the handling and signature perks; the player's persona is cosmetic, and any persona drives any car. Eleven cabs, each with its own stats (`shared/src/roster.ts`). Four are free from the start: a balanced heavy cab that wins bumps (**Hackney Classic**), a fast but loose roadster (**Thames Roadster**), a steady cruiser (**Strand Cruiser**), and a quick, twitchy hatch for tight streets (**Soho Hopper**). Seven are bought purely with earned Cab Coins and add a specialist passive perk:

- **Dawn Float** (240): whisper-quiet launch — **Kerb Glide** (`1.4×` pickup radius + `+20%` extra Speed Bonus on fast drop-offs).
- **Hyde Park Cart** (320): nimble park shuttle — **Combo Caddy** (`+30%` bigger streak bonus + `1.5 s` longer combo window).
- **Brick Lane Tuk-Tuk** (400): agile alley crawler — **Alley Rat** (`2×` Shortcut tips + quickest reverse/turn).
- **Chelsea Cabrio** (550): roof down, razor grip — **Show-Off** (`+25%` on all stunt & style tips).
- **Camden Van** (700): wide-body panel van, born to slide — **Street Magnet** (`1.6×` street coin reach + nearby idle customers drift closer).
- **Shoreditch Volt** (850): stops on a sixpence — **Regen Drift** (`1.75×` Nitro refill from every stunt & style tip).
- **Big Tex** (1000): heavy bruiser — **Battering Ram** (yoink rivals at `25%` lower closing speed, `9 m/s`, `+2.5 m` Bash range, and `+20%` harder Bash shove).
- **Mayfair Stretch** (1200): fastest straight-line cab — **VIP Magnet** (`+25%` VIP & Group fare bonus + higher nearby VIP spawn bias).

Every coin-unlockable cab sits within a gentle `+4.2% → +7.0%` performance-index curve above the best free starter (test-enforced `<= bestFree * 1.085` in `shared/src/roster.test.ts`), rewarding earned unlocks and strategic switching without pay-to-win. The player's figure is built in [[Persona]].

### Persistent boards

Accounts appear on daily, weekly and all-time boards. Guests and bots show only on the in-world live board.

## Advertising

Cities carry ad surfaces that show in the world, never in menus or the HUD. See [[Advertising]] for the data and code.

- **Billboards** beside major roads, on a frame over the pavement.
- **Posts**: freestanding double-sided signs at road junctions and on pavements.
- **Wall murals**: painted faces on building walls that look onto a road.

Paid ads are live. Advertisers sign up in the advertiser portal, upload PNG creatives, run campaigns and top up through Stripe, and an admin approves each creative. Every surface without an eligible paid creative shows a **parody ad**, a fictional pun brand ([[Parody Ads]]). There are no house ads (Taxiworld self-promos) for the current go-to-market. Ads rotate every 3 minutes, and all worlds of a city show the same creative at the same time.

Content policy for paid ads (not yet enforced in code): no gambling, alcohol, tobacco or vaping, adult content, political content, weapons, or anything aimed at children. Players may be minors. The portal and payments are described in [[Portal]] and [[Advertising]]; see also [[2026-12-01-advertising-design|the advertising design spec]].

## Controls and platforms

Desktop and mobile web are both first-class (**current design**). Keyboard, gamepad and touch all work at once. Bindings: [[Client#Controls]].

| Action           | Role in play                                                                                                                          |
| ---------------- | ------------------------------------------------------------------------------------------------------------------------------------- |
| Throttle / brake | Analogue on gamepad and touch; brake turns into reverse                                                                               |
| Steer            | Analogue on gamepad and touch                                                                                                         |
| Handbrake        | Kicks into NFS-style drift mode (release to ride the slide with throttle & steer) or brakes hard in stop zones                        |
| Nitro            | Hold to burn for extra speed, paid from the nitro meter. Drifts, close shaves, air time and smashes refill it ([[Game Rules#Nitro]]). |
| Use item         | Fires the held parcel item                                                                                                            |
| Next shift       | Enter / Start / tap                                                                                                                   |
| Camera view      | Cycles Close, Far, Further, Hood and Cockpit (C, or View on a gamepad); the choice is kept on the device ([[Client#Chase camera]]).   |

- The Crazy Taxi gear-shifter tricks become buttons. The skill moves from input timing to choosing _when_ to burn nitro and drift.
- **Touch:** a floating stick on the left, DRIFT, NITRO and ITEM buttons in a thumb arc on the right, landscape and fullscreen on Drive.
- **Navigation:** a chevron ribbon on the road shows the planned road route, an optional guide arrow above the cab points straight at the destination (off by default, G or the pause menu turns it on), and a **minimap** shows roads, customers by colour, parcels, rivals, landmarks and the route. The small, medium and see-through discs turn with the driving direction and tilt away from the driver; full stays north-up. Ground beyond the city edge is hatched. **M** cycles its size (small, medium, full, see-through). See [[Navigation]].

## HUD and feel

The HUD is loud arcade: heavy italic type, slanted dark panels, big numbers, punchy popups, readable at a glance on a phone.

| Element             | Purpose                                                                                                                                                                                                  |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Shift clock         | Biggest number on screen; pulses red near zero; shows time bonuses (a punch and a "+Ns" chip, [[Game Feel#Clock bonus]]); triggers a top-center `5 → 0` finale countdown over the final 7.0 real seconds |
| Money and rank      | Shift money, "#rank of N", fares and poaches                                                                                                                                                             |
| Fare bar            | Time left on the current fare, coloured Speedy / Normal / Slow                                                                                                                                           |
| Tip stack and combo | Each tip with its amount; combo counter                                                                                                                                                                  |
| Live board          | Top 5, your row highlighted, crown holder, BOT badges                                                                                                                                                    |
| Item slot           | Held item                                                                                                                                                                                                |
| Minimap and route   | Where to go (guide arrow optional)                                                                                                                                                                       |
| Results card        | Grade letter slam, money, fares, poaches, rank; one key to go again                                                                                                                                      |
| Pause menu (Esc)    | How to play, controls, settings (camera, GPS, guide arrow, sound); the Driving School opens the same menu and stops the lesson clock                                                                     |

Feel targets: the passenger leaps into the cab and out at the drop-off, crowds cheer and leap clear of cars, the camera pulls back and the FOV opens with speed, a nitro ignition and landings kick the camera, speed lines appear near top speed, smashed props shatter. Colour is never the only signal: numbers back every colour cue. Reduced motion is respected.

Detail: [[Art Direction]], [[Game Feel]], [[UI and VFX]], [[Vehicles and Characters]], [[City and Landmarks]].

## Audio

- **Original music only.** No licensed tracks and no sound-alikes of specific songs or bands. The style is original instrumental British indie garage rock: cocky, deadpan, steady tempo. See [[Music Direction]].
- Music sits under the action and ducks for the big moments (pickup horn, drop-off ka-ching, GO!, grade slam).
- Every style action has a sound: engine, tyre screech on drifts, nitro whoosh, landing thud, coin ding rising with a streak, crunch on smashes, ka-ching on delivery.
- Current sound recipes: [[Game Feel#Audio]].

## Legal

> [!warning] Inspired by, not derived from
> Taxiworld is inspired by the Crazy Taxi series. Game mechanics are not protected; names, characters, art, music, logos and trade dress are.
>
> - No Sega names, characters, cab models, voice lines, music or UI art. Do not use the words "Crazy Taxi" in the product, store copy or marketing.
> - Do not use Sega's move or mode names (any "Crazy …" term) as in-game labels. The tip labels in code are already our own (`TIPS` in `shared/src/constants.ts`).
> - No unlicensed brands, logos or product markings as destinations or on props. Paid ads appear only on ad slots, only from advertisers who accepted our advertiser terms, and only after review. Public landmarks only, as stylised interpretations.
> - The reference images are mood targets. Their text ("CRAZY DROP-OFF", "I ♥ NYC") and any brand in them must not be reproduced.
> - OpenStreetMap data is ODbL: show the attribution in the client and keep derived city data under compatible terms.
> - Elevation data needs credit per region. Each new city must add its regional attribution line before it ships ([[City Pipeline#Elevation]]).

## Related

- [[Improvement Loop]] — backlog, roadmap and the "better" checklist
- [[Game Rules]] — what the server enforces, with numbers
- [[Crazy Taxi Analysis]] — research behind the core loop
- [[Art Direction]]
- [[City Pipeline]]
- [[index]]
