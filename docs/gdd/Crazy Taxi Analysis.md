---
title: Crazy Taxi Analysis
tags:
  - gdd
  - research
  - reference
aliases:
  - CT Analysis
created: 2026-11-22
---

# Crazy Taxi Analysis

Design teardown of **Crazy Taxi** (Sega/Hitmaker, 1999 arcade, 2000 Dreamcast) and **Crazy Taxi 3: High Roller** (2002 Xbox, 2003 arcade). Crazy Taxi 2 (2001) is covered where it introduced a mechanic that CT3 inherited. This note feeds [[Game Design Document]].

> [!info] How to read this note
> Every section separates **Fact** (stated by the official manual, Wikipedia, or several independent guides) from **Inference** (our design reading). Fan guides disagree on details; disagreements are called out. Source numbers in brackets refer to [[#Sources]].

## Core loop

**Fact.** Find a customer, stop in their zone, drive them to their destination before their personal timer runs out, stop in the destination zone, get paid. Repeat until the global game clock reaches zero. The game is a score attack ranked by total earnings. [1][2][4]

**Inference.** The loop is roughly 10-40 seconds long and fully self-contained. Each fare is a micro-race with its own start, route choice, and finish line, so failure is cheap and the next attempt is seconds away. That is the main reason the game is described as "addictive" [1] despite having almost no content progression.

```mermaid
flowchart LR
  A[Spot $ marker] --> B[Stop in pickup zone]
  B --> C[Fare timer starts\nArrow points to destination]
  C --> D[Drive + stunts for tips]
  D --> E{Stopped in zone\nbefore timer ends?}
  E -- yes --> F[Fare + tips paid\nTime bonus by rating]
  E -- no --> G[Customer jumps out\nNo pay]
  F --> A
  G --> A
```

## Shift timer and time-bonus economy

**Fact.**

- Arcade Rules start the game clock at a short value and extend it with time bonuses. Wikipedia says one minute [1]; one GameFAQs guide says 50 seconds [5]. The value likely differs between arcade and console versions or difficulty settings.
- On delivery, the remaining customer timer determines the rating. The official Dreamcast manual [4] lists:

| Rating | Customer timer colour at arrival | Time added to game clock | Pay                      |
| ------ | -------------------------------- | ------------------------ | ------------------------ |
| Speedy | Green                            | +5 s                     | Fare + tips + bonus fare |
| Normal | Yellow                           | +2 s                     | Fare + tips + bonus fare |
| Slow   | Red                              | 0 s                      | Fare + tips              |
| Bad    | Purple (timer hit 0)             | 0 s                      | Nothing, customer leaves |

- The manual also says a **bonus fare** "is converted from any time left over from the initial customer time limit" [4]. So leftover customer time pays twice: once as money and once as clock time.
- Picking up a customer also adds some time to the game clock [2][5]. No source gives the exact amount.
- A Crazy Taxi 2 guide gives rough CT2 thresholds: more than 9 s left = Speedy, 5-8 s = Normal, 0-5 s = Slow [6]. That suggests absolute-second thresholds, not fractions of the fare timer.
- The 3/5/10-minute modes ("Work for N minutes") have a fixed clock and **no time bonuses** [4].
- The game clock keeps running while customers get in and out of the cab, and the player cannot drive during that animation [4].

**Inference.**

- The time economy is the real difficulty curve. Short red fares are cheap clock refills (+5 s for a few seconds of driving) [6][9]. Long green fares pay more money but risk a Slow rating and no time. Good players balance "time farming" against "money farming".
- Producer Kenji Kanno described the time extension as a break from the arcade norm of "100 yen for three minutes" [1]. A skilled player buys a longer game with the same coin. In a browser game without coins, the clock still works as a skill-based session length.

## Customers: colour coding, fare timers, stop zones

**Fact.**

- Customers wait with a `$` icon over their head. Its colour shows distance to destination. The official manual lists five colours, near to far: **Red, Orange, Yellow, Yellow-Green, Green** [4]. Wikipedia simplifies this to red/yellow/green [1][2].
- The **size of the stop zone** around the customer shows the relative difficulty of getting there [4]. The manual's graphic places "EASY" at the red end and "HARD" at the green end. It does not say outright whether the zone gets larger or smaller.
- Each customer has a personal countdown (the "customer time limit") shown above their head once aboard [4].
- To pick up or drop off, the cab must **come to a complete stop** inside the circular zone [4].

**Inference.** Colour is a fast risk/reward read: you can judge a fare at speed without reading text. Stop-to-pickup forces a deliberate braking moment, which is the skill counterweight to high-speed driving. It is also why the [[#Crazy techniques (inputs)|Crazy Stop]] technique exists.

## Fare money

**Fact.** The manual defines three income sources [4]:

- **Base fare.** Set by destination distance when the customer gets in, shown in the HUD.
- **Tips.** Paid for "crazy" manoeuvres during the trip, added to the fare.
- **Bonus fare.** Converted from leftover customer time on arrival.

A GameFAQs guide states `Total = Base fare + Tips + Time bonus` [5]. No source gives the exact per-metre rate.

**Inference.** Base fare is fixed at pickup (distance to destination, not distance driven), so taking the long way never pays more. Speed always wins.

## Tips and combos

**Fact (CT1).** The manual lists three tip actions [4]:

| Tip           | Trigger                                                    |
| ------------- | ---------------------------------------------------------- |
| Crazy Jump    | Get airborne off ramps, elevated ground, obstacles         |
| Crazy Drift   | Sustain a sliding drift while turning                      |
| Crazy Through | Pass close to other vehicles at speed without hitting them |

- Tips earned in succession build a **combo counter**. "The more combos accumulated, the higher the tip value becomes." Colliding with another vehicle resets the counter to zero [4].
- Fan sources say only **vehicle** contact breaks the combo. Walls, boxes and phone booths do not [8][10]. One guide says any hit breaks it [3].
- Fan sources describe bronze/silver/gold tip coins worth about $0.25 to $15.00 as the combo grows [8]. This is not confirmed officially.

**Fact (CT2/CT3).**

- **Crazy Hop** (introduced in CT2, kept in CT3) is a jump button. The developers added it because New York's flat streets offered no natural jumps, so the hop let players use rooftops as shortcuts [2][7].
- **Group fares.** Several passengers with different destinations ride together under one timer. More passengers raise stunt tips. The fare is paid only if the last passenger is dropped off in time [2][7].
- CT3 rebuilt the West Coast map to suit hop and group fares [2].

**Inference.** The combo rewards a driving style (weaving through traffic) instead of a single trick. Resetting only on vehicle contact keeps that style rewarding without punishing the wall bumps that wild driving makes inevitable. Group fares add a routing puzzle (drop-off order) on top of the race.

## Crazy techniques (inputs)

The original arcade cabinet had a wheel, two pedals, and a Drive/Reverse shifter. The techniques are input tricks on that shifter. They are a hidden skill layer, not explained in-game beyond the manual.

| Technique        | Input (official manual [4] unless noted)                                       | Effect                              |
| ---------------- | ------------------------------------------------------------------------------ | ----------------------------------- |
| Crazy Dash       | Release accelerator and brake, shift into Drive, press accelerator             | Burst of forward speed              |
| Crazy Drift      | While moving forward, quickly shift to Reverse and back to Drive while turning | Sliding drift                       |
| Crazy Back Dash  | Shift into Reverse just after a Crazy Dash                                     | Fast backwards thrust               |
| Crazy Back Drift | While moving forward, shift to Drive then Reverse while turning                | 180° spin, then continue in reverse |
| Crazy Stop       | Crazy Dash, then hold reverse and brake (fan guide [3])                        | Very short stopping distance        |
| Limit Cut        | Chained dash/drift/dash (fan guides disagree on the exact input [3][11])       | Higher top speed than normal        |

**Inference.** These techniques separate casual and expert play, and expert players chain them constantly (dash out of every stop, drift into every corner). On a gamepad or keyboard the shifter-timing trick does not translate well. A dedicated **dash** button and **handbrake** keep the effect and drop the obscure input.

## Navigation UX

**Fact.** A large green arrow on the HUD points in the **general direction** of the destination, not along a route [1][2]. Near the destination, a picture of the location and a distance counter appear [4]. A "destination reminder" button shows the destination image again [4].

**Inference.** The direct arrow is deliberate. It keeps the HUD readable at speed and makes knowledge of the map a skill: the arrow tells you _where_, learning the city tells you _how_. The cost is frustration when the arrow points across water or through a building block. CT1 limits this with a mostly grid-like hilly map. Wikipedia notes the Dreamcast "Original" map was made larger to create a sense of "being lost" [1].

## Map design

**Fact.**

- **CT1 Arcade/West Coast**: sunny California coast with steep San Francisco-like hills [1]. Destinations include generic places (police station, rail terminal, lookout point) and real chains (KFC, Pizza Hut, Tower Records, FILA, Levi's). Later releases replaced the chains with generic businesses. The placement is a well-known case of product placement [1].
- **CT1 Original** (Dreamcast): a larger, specially designed map [1][4]. It includes a beach and ocean; one Crazy Box challenge fails you for "falling into the ocean" [4].
- **CT3 West Coast**: remake of the arcade map, rebuilt for hop and group fares [2].
- **CT3 Small Apple**: from CT2, New York-like, now at night [2]. Reviews were mixed: "endless buildings" [12], "only marginal improvements" [13].
- **CT3 Glitter Oasis**: new, Las Vegas-like. Reviewers called it "a bit too busy" (GameSpot), "flat and boring" (IGN), "the most frustrating" (GameFAQs), and it had slowdown [2][12][13].

**Inference.** What makes a map fun, judging from what reviewers praised (West Coast) and criticised (Glitter Oasis):

1. **Vertical relief.** Hills make natural jumps and sight lines. A flat map needs an artificial jump (the hop) to compensate.
2. **Readable landmarks as destinations.** "Take me to the police station" is a goal the player can learn and recognise.
3. **Shortcuts and off-road freedom.** Driving across beaches, parks, and plazas rewards map knowledge.
4. **Density in moderation.** Too much traffic and visual clutter (Glitter Oasis) turns flow into frustration and hurts performance.

## Traffic as obstacles

**Fact.** Traffic is the source of Crazy Through tips and the only thing that breaks a combo [4][8]. A Crazy Box challenge, "Crazy Jam", is built around "heavily congested traffic" [4].

**Inference.** Traffic does two jobs: it is a hazard and also a tip source. Its density is a tuning knob between flow and challenge.

## Driver roster

**Fact.** CT1 has four drivers (Axel, B.D. Joe, Gena, Gus), each with their own cab [1]. No official stats are published. Fan consensus [14]: Axel balanced, Gena best acceleration and brakes but twitchy, B.D. Joe best top speed but poor grip, Gus heavy and stable in traffic. One reviewer says the differences are small enough to pick on taste [14]. CT2 added four drivers. CT3 added Angel, Bixbite, Mrs. Venus and Zax for 12 in total. All drivers can eventually be played on any map [15].

**Inference.** In CT, the driver _is_ the car. Personality sells a stat archetype. Small stat gaps keep every choice viable.

## Game modes and meta

**Fact.**

- **Arcade Rules**: short clock extended by time bonuses [1][4].
- **Work for 3/5/10 minutes**: fixed clock, no time bonuses [4].
- **Crazy Box** (CT1 console): 16 mini-games in a grid, e.g. Crazy Jump (land past the K point), Crazy Balloons (burst all balloons in time), Crazy Drift (15+ drift combos), Crazy Jam (three deliveries through heavy traffic), Crazy Bowling [4][16]. Clearing all of them unlocks a bicycle/pedicab [16]. The team narrowed more than 100 mini-game ideas down to this set [1].
- **Crazy X** (CT3): the same idea in three levels testing steering, Crazy Dash and Crazy Drift. Rewards: destination/shortcut maps, joke vehicles (stroller, bike, carriage), and any-driver-on-any-map [2].
- **End-of-game licence** (Arcade Rules only): grades S, A, B, C, D, E, No License [4]. Fan guides give money bands: E $0.01-999, D $1,000+, C $2,000+, B $3,000+, A $4,000+, S $5,000+, then "Awesome" $10,000+ and "Crazy" $20,000+ [9][17]. An S rank plays the ending credits [4].

**Inference.** Crazy Box is effectively the tutorial for the hidden techniques. Each challenge isolates one skill the main mode needs. The licence grade is the progression system: a clear, memorable target that is reachable without unlocks.

## Reception

| Aspect         | Praise                                                            | Criticism                                                                                                                                  |
| -------------- | ----------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| Core loop      | "I can't stress enough how addictive this game is" (IGN, CT1) [1] | "pure repetition" (Wired), shallow and short-lived [1]                                                                                     |
| Session length | Pick-up-and-play, arcade length                                   | Little to do after a few hours; CT3 "hasn't aged well" (IGN) [2]                                                                           |
| Music          | Licensed punk (The Offspring, Bad Religion) defined the tone [1]  | Some found the tracks repetitive; Glitter Oasis music repetitive (GameSpot) [1][2]; later ports lost the licence and swapped the music [1] |
| Brands         | Real shops made the city feel real                                | Seen as blatant product placement; removed in later releases [1]                                                                           |
| Maps (CT3)     | Returning West Coast "as fun to play as ever" [2]                 | Glitter Oasis busy, flat, frustrating; slowdown [2][12][13]                                                                                |
| Tech           | Dreamcast: 90% average, Game of the Month and an AIAS award [1]   | Later ports: dated models, frame-rate problems (PC 56%) [1]; CT3 pop-in and slowdown [2]                                                   |

Aggregate scores: CT1 Dreamcast 90% (GameRankings), CT2 82/100, CT3 Xbox 69/100 (Metacritic) [1][2][7].

**Inference.** The series peaked on its first, tightest map. Sequels added mechanics (hop, groups) and maps but did not fix the depth problem, and the new map was the weakest part. Licensed music and brands were a strength on release and a liability for re-releases.

## CT1 vs CT3 comparison

| Feature     | Crazy Taxi (1999/2000)                         | Crazy Taxi 3: High Roller (2002)                                  |
| ----------- | ---------------------------------------------- | ----------------------------------------------------------------- |
| Platforms   | Arcade (NAOMI), Dreamcast, later PS2/GC/PC     | Xbox, PC, arcade (Chihiro)                                        |
| Maps        | Arcade (West Coast), Original (DC)             | West Coast (remake), Small Apple (night), Glitter Oasis (new)     |
| Drivers     | 4                                              | 12 (4 new + 8 returning)                                          |
| Jump        | Ramps and hills only (Crazy Jump tip)          | Crazy Hop button + ramps                                          |
| Passengers  | One at a time                                  | Single and group fares (paid on last drop)                        |
| Tips        | Jump, Drift, Through; combo, reset by car hit  | Same plus hop-driven air; group size raises tips                  |
| Techniques  | Dash, Drift, Back Dash, Back Drift via shifter | Same, mapped to a gamepad                                         |
| Mini-games  | Crazy Box (16)                                 | Crazy X (3 levels, unlocks maps/vehicles/any-driver-any-map)      |
| Modes       | Arcade Rules, 3/5/10 min                       | Same structure                                                    |
| Time of day | Day                                            | Day and night (headlight toggle on Small Apple and Glitter Oasis) |
| Multiplayer | None                                           | None (online play cut with Crazy Taxi Next)                       |
| Reception   | 90% DC                                         | 69/100                                                            |

> [!tip] Takeaway for Taxiworld
> Crazy Taxi Next planned online multiplayer and day/night, and both were cut [2]. Shared-city multiplayer is the obvious unexplored space, and it addresses the "repetition" criticism with other people instead of more content. See [[Game Design Document#Multiplayer design]].

## Sources

1. Wikipedia, "Crazy Taxi (video game)". <https://en.wikipedia.org/wiki/Crazy_Taxi_(video_game)>
2. Wikipedia, "Crazy Taxi 3: High Roller". <https://en.wikipedia.org/wiki/Crazy_Taxi_3:_High_Roller>
3. adam3k3, Crazy Taxi Guide (Arcade/DC), GameFAQs. <https://gamefaqs.gamespot.com/arcade/575469-crazy-taxi/faqs/37349>
4. Sega, _Crazy Taxi_ Dreamcast instruction manual (US), via DigitPress. <https://www.digitpress.com/library/manuals/dreamcast/crazy_taxi.pdf>
5. Mr_Black, Crazy Taxi Guide and Walkthrough (DC), GameFAQs. <https://gamefaqs.gamespot.com/dreamcast/196990-crazy-taxi/faqs/8654>
6. Freeola Retro Game Walkthroughs, Crazy Taxi 2 (DC). <https://walkthrough.freeola.com/game/1614/dc/crazy-taxi-2.html>
7. Wikipedia, "Crazy Taxi 2". <https://en.wikipedia.org/wiki/Crazy_Taxi_2>
8. crazytaxi.net, "General Rules of the Game" and "The 5 Skills". <http://www.crazytaxi.net/rules.html>, <http://www.crazytaxi.net/skills.html> (cited through search excerpts; the site refused direct connections)
9. Steam Community, "Crazy Taxi: License and Money Guide". <https://steamcommunity.com/sharedfiles/filedetails/?id=347041412>
10. Ikillkenny, Crazy Taxi 2 FAQ, GameFAQs. <https://gamefaqs.gamespot.com/dreamcast/459969-crazy-taxi-2/faqs/12006>
11. AndroidAyuda, "Drift techniques in Crazy Taxi". <https://en.androidayuda.com/games/Tutorials/drift-crazy-taxi/>
12. GameFAQs reader reviews of Crazy Taxi 3 (BigCj34, Mr_Pibb). <https://gamefaqs.gamespot.com/xbox/558595-crazy-taxi-3-high-roller/reviews/99439>
13. Gaming Target, Crazy Taxi 3 review. <https://www.gamingtarget.com/article.php?artid=1773>
14. Crazy Taxi Wiki (Fandom), "Drivers", and GameFAQs Dreamcast board thread "Which driver do you pick". <https://crazy-taxi.fandom.com/wiki/Drivers>, <https://gamefaqs.gamespot.com/boards/916412-dreamcast/69035183>
15. Sega Wiki (Fandom), "Crazy Taxi 3: High Roller". <https://sega.fandom.com/wiki/Crazy_Taxi_3:_High_Roller>
16. StrategyWiki, "Crazy Taxi/Crazy Box"; The Cutting Room Floor. <https://strategywiki.org/wiki/Crazy_Taxi/Crazy_Box>, <https://tcrf.net/Proto:Crazy_Taxi_(Dreamcast)/October_30,_1999/Crazy_Box>
17. MKim, Crazy Taxi FAQ (Arcade), GameFAQs. <https://gamefaqs.gamespot.com/arcade/575469-crazy-taxi/faqs/494>

> [!warning] Source quality
> GameFAQs, StrategyWiki, Steam and crazytaxi.net pages blocked direct fetching. Their content is cited from search-result excerpts and cross-checked against the official manual [4] where possible. Treat fan-guide numbers (tip coin values, licence money bands, CT2 rating thresholds) as approximate.
