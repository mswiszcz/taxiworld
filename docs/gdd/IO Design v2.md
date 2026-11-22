---
title: IO Design v2
tags:
  - gdd
  - design
---

# Taxiworld v2 — .io design

Extends [[Game Design Document]]. Where they conflict, this note wins. Numeric rules land in `shared/src/constants.ts`; [[Game Rules]] documents what the server enforces.

> [!summary] Pillars
> Drive within 5 seconds. Other cabs matter. Your run visibly grows. One key to go again.

## Session flow

1. Landing screen: name field (prefilled from last time) + car + driver + **Drive**. No account needed.
2. Join the fullest world of the city with a free slot (cap **100** humans). You spawn on a road, already on shift.
3. A shift is a run. Clock hits zero → results card (money, fares, poaches, run rank in this world, licence grade) → **Enter** starts the next shift at a fresh spawn.
4. Leaving is instant. A disconnected cab stays parked for **10 s** (reconnect grace) and then disappears; its shift is banked if it had earned money.

Accounts are optional: register/login from the landing screen to keep scores on the leaderboards. Guests show on the in-world live board, never on persistent boards.

## Clock

| Rule                           | Value                              |
| ------------------------------ | ---------------------------------- |
| First shift of a session       | 90 s                               |
| Following shifts               | 60 s                               |
| Speedy / Normal / Slow dropoff | +5 / +2 / +0 s                     |
| Splash                         | −3 s                               |
| First customer of a shift      | spawned within 150 m of the player |

## Customers

- Live count = clamp(12 + 0.6 × cabs-in-world, 12, 120), cabs include bots.
- 50% spawn at **hotspots** (stations, Trafalgar Square, Leicester Square, Covent Garden, Waterloo — landmark ids listed per city), 25% within 250 m of an empty cab, 25% anywhere.
- Destination ≥ 150 m away; colour tier by distance as before.

## Poaching

Ram a cab that carries a passenger and steal them.

- Trigger: collision between attacker and carrier with closing speed ≥ **12 m/s**, carrier not shielded, carrier's passenger aboard for ≥ **3 s** (pickup immunity).
- Effect: passenger jumps out 4 m from the carrier as a waiting customer keeping destination and remaining fare time. Carrier loses fare tips and combo. Attacker gets a **Poach** tip (£3 × combo) and 1.5 s priority on that customer (others can't pick them up).
- A cab can be poached at most once per 6 s.

## Power-ups ("Parcels")

Mystery parcels sit on roads across the map, respawning 20 s after pickup. Count = clamp(20 + 0.4 × cabs, 20, 80). Drive through to collect; one held item; **Q** / gamepad Y to use. Roll is weighted by run rank: the poorer you are in this world, the stronger the odds of top-tier items.

| Item              | Tier     | Effect                                                                                                                                 |
| ----------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **Turbo Tea**     | common   | 2.5 s boost: max speed ×1.3, acceleration ×2                                                                                           |
| **Oil Slick**     | common   | Drops a slick behind (radius 4 m, lasts 15 s). Cars driving over lose grip and spin for 1.2 s                                          |
| **Hail Horn**     | common   | 4 s: pickup radius ×3 and nearest waiting customer within 60 m walks to you                                                            |
| **Brolly Shield** | uncommon | 6 s immune to poaching, slicks and pigeons                                                                                             |
| **Pea-Souper**    | uncommon | Fog cloud on all rivals within 80 m for 5 s: their guide arrow and minimap hide                                                        |
| **Pigeon Strike** | rare     | Homing flock to the nearest rival cab ahead (≤ 150 m) at 45 m/s; on hit: spin 1.5 s, carrier drops passenger (counts as poach for you) |
| **Double-Decker** | rare     | 5 s: mass ×4, immune to bumps, any ram poaches regardless of speed                                                                     |

## Coins

Spinning gold £ coins give every street a reason to pick a line, like the coin rows and hoops in `docs/art/reference/hero-jump.jpg` and `street-chase.jpg`. Pocket money, never a replacement for fares.

- **Trails**: 5–9 coins, 6 m apart, along the centre line of main and side roads.
- **Rings**: 8 coins in a hoop hung 5 m past every kicker ramp (fly through it) and at the middle of each bridge (hop through it for the top coins).
- **Pay**: £0.20 per coin straight into shift money. Collecting a whole trail or ring in one run, without anyone else taking a coin and without a gap over 2 s, pays a **TRAIL BONUS** of £1.
- Only cabs on shift collect, airborne too when the coin is within reach of the body. Bots collect whatever they drive through.
- A collected coin comes back after **25 s** (per world).
- Active trails and rings: clamp(30 + 0.8 × cabs, 30, 120), picked weighted: rings ×3, main roads ×2, side roads ×1, and ×3 within 250 m of a hotspot.
- Shattered street furniture (trees, lamps, phone boxes…) is cosmetic and pays nothing; the server's smashables keep their **Smash** tip.

Numbers live in `COINS` (`shared/src/constants.ts`); exact rules in [[Game Rules#Coins]].

## Visible rank (in-run growth)

Cab tier rises with consecutive Speedy/Normal fares (streak); a Slow, a failure or being poached drops it one tier.

| Streak | Tier   | Visual                        |
| ------ | ------ | ----------------------------- |
| 0–1    | Plain  | —                             |
| 2–3    | Chrome | chrome trim                   |
| 4–6    | Gold   | gold body sheen + light trail |
| 7+     | Royal  | gold + glow + particle trail  |

The richest cab in the world on its current shift wears a **crown**. Poaching the crown cab pays a **£10 bounty**.

## Bots

Fill each world to **20** cabs; one bot leaves per human that joins above that. Bots are marked **BOT** on their name tag and never appear on leaderboards. Behaviour: path along the road graph (A*) to the nearest waiting customer, then to the destination; use items with simple rules; drive slightly below max speed; poach at most once per 30 s.

## Terrain and stunts

- **Hills from real elevation**: city generator samples a terrain-elevation dataset into a height grid; heights are exaggerated **×3** around the city's lowest point so central London's ~25 m relief becomes drivable hills. Water and riverbanks stay at river level; bridges are flat decks at bank height.
- Cars feel slopes: downhill accelerates, uphill slows; driving off a crest at speed launches the car (real air time).
- **Stunt props** generated into the city data: ramps in plazas and parks (aligned with the longest axis), kicker ramps at some road ends, smashable street furniture (market stalls, bins, bollards) that slow you slightly and pay a tiny **Smash** tip while carrying.
- **Air Time** tip pays for real jumps (≥ 0.5 s airborne after leaving the ground via terrain or ramp). Hop-only air still pays only when clearing a car.

## Live world board

HUD shows the top 5 money earners of the current shifts in this world plus your own position ("#7 of 63"). Persistent boards (accounts only): daily, weekly, all-time.

## Licence grade per shift

E < £100, D £100, C £200, B £350, A £500, S £750+.

## Out of scope for this iteration

Binary protocol, multi-process sharding and hosting, cosmetics unlocks, chat. Tracked in the roadmap of [[Game Design Document]].
