---
title: Cab swap — design
tags:
  - spec
status: approved
updated: 2026-12-06
---

# Cab swap — design

Follows [[2026-12-06-cab-shop-design]]. Everything there still holds unless this page says otherwise.

## Intent

The user asked to remove the Double Decker and add four cabs: an electric motorbike in the style of a modern electric car maker, a cabriolet, a limousine and an American pickup. The roster goes from seven cabs to ten. The three free cabs stay free; every other cab is bought with Cab Coins and is a sidegrade.

## Non-goals

- No brand names, logos or badge shapes of any real maker on any model, name or text.
- No migration for stored `bus` rows: the game is not released, the server ignores unknown car ids in stored rows, and the client falls back to the default cab.
- No new garage items. Rims, tyres, spoilers and exhausts fit the new cabs as they fit every cab.

## Contract

### Roster (`shared/src/roster.ts`)

`CAR_IDS`, in this order:

`["cabbie", "roadster", "hatch", "float", "tuktuk", "icecream", "ebike", "cabrio", "limo", "pickup"]`

`bus` is removed everywhere as a playable cab. The traffic bus, the `bus` horn voice and the Double-Decker pickup effect are other things and stay.

Stats below are the starting point. Task T6 retunes them; the table is updated from its result.

| id     | name            | tagline                                        | color   | price | maxSpeed | reverseSpeed | acceleration | braking | turnRate | grip | driftGrip | mass | radius | dashImpulse |
| ------ | --------------- | ---------------------------------------------- | ------- | ----- | -------- | ------------ | ------------ | ------- | -------- | ---- | --------- | ---- | ------ | ----------- |
| ebike  | Shoreditch Volt | Two wheels, no noise, no mercy from buses.     | #d5dae2 | 600   | 42       | 7            | 18.5         | 28      | 2.9      | 6.5  | 3.0       | 0.45 | 1.2    | 9           |
| cabrio | Chelsea Cabrio  | Roof down, glued to the road.                  | #e63946 | 800   | 40       | 10           | 15           | 31      | 2.6      | 9.5  | 3.6       | 1.2  | 2.1    | 12          |
| limo   | Mayfair Stretch | Fast in a straight line. Corners by committee. | #20222b | 1200  | 44       | 8            | 13.5         | 25      | 2.0      | 8    | 3.2       | 2.0  | 2.5    | 15          |
| pickup | Big Tex         | Heavy, loud, and it hits like a freight train. | #2f6fde | 900   | 40       | 9            | 12.5         | 24      | 2.3      | 8    | 3.6       | 2.6  | 2.4    | 17          |

Characters (each pinned by a test computed from `CARS`):

- Dawn Float: lowest top speed, highest acceleration (unchanged).
- Brick Lane Tuk-Tuk: highest turn rate; lighter and narrower than every four-wheeled cab.
- Ninety-Nine Van: highest drift grip (unchanged).
- Shoreditch Volt: lightest and narrowest of all.
- Chelsea Cabrio: highest grip.
- Mayfair Stretch: lowest turn rate, widest (radius 2.5).
- Big Tex: heaviest, highest dash impulse, slowest acceleration.

The sidegrade rule and the radius cap are unchanged. A paid cab can earn every school star and clear every jump the free cabs can.

Plates (`PLATES` in `client/src/render/models/car.ts`): the bus's `TXW-04` goes away; the new cabs take the next free numbers in roster order.

### Art

Four GLBs in `client/public/models/`: `ebike.glb`, `cabrio.glb`, `limo.glb`, `pickup.glb`. `bus.glb` is deleted. Root node named after the id, +X forward, origin on the ground at the centre. Every cab is a taxi: roof sign (`sign_#…`), checker band, plate, `paint_*` slots over the main body, the kit nodes (`rims_0..3_<corner>`, `spoiler_1`, `spoiler_3`, `exhaust_0`, `exhaust_1`).

| id     | look                                                                                                                                                                                                                                                                                                   | length × width × height (m) |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------- |
| ebike  | angular electric motorbike: flat brushed-steel panels, a solid battery block where an engine would be, no exhaust, a full-width light bar front and rear, a long flat seat for rider and pillion, the taxi sign on a short mast behind the pillion seat. The rider (the player's persona) sits in view | 2.3 × 0.8 × 1.3             |
| cabrio | two-door convertible, roof down, folded soft top behind the rear seats, low windscreen with a frame, open cabin with driver and rear passenger in view; the taxi sign sits on the windscreen frame                                                                                                     | 4.4 × 1.9 × 1.35            |
| limo   | stretched saloon, long row of dark side windows, long bonnet, chrome trim, boot aerial; the taxi sign on the roof                                                                                                                                                                                      | 6.0 × 2.0 × 1.5             |
| pickup | full-size American pickup: tall square bonnet, chrome bull bar and grille, big wheels, crew cab, open load bed with a toolbox; the taxi sign on the cab roof                                                                                                                                           | 5.4 × 2.2 × 2.1             |

The bike is its own family `bike` in `tools/art/budgets.json`: the `car` rules with only `wheel_fl`/`steer_fl` (front) and `wheel_rl` (rear), both on the centre line, kit rims at `fl` and `rl`. Its `exhaust_0` is an empty node and `exhaust_1` is the oval tip, as on the Dawn Float. The vehicles-and-characters group limit rises from 1,572,864 to 1,835,008 bytes (seven cabs become ten).

### Two wheels in the client

- Axles: front and rear from the two wheels' x; the track is a nominal narrow one so the ground tilt still pitches and banks with the road.
- Lean: the bike rolls into a turn, by an angle that grows with speed × steering and is capped (about 30°). Upright when stopped or going straight. No other cab leans.
- The rider sits on `driver_seat` in a riding pose that reaches the bars; the fare sits behind on a pillion `passenger_seat`. Both lean with the bike.
- Chase camera, name tag, bubble and preview fit the bike through the existing size functions; the three free cabs keep today's numbers.

### Open cabs

The cabrio shows its driver and its fare. The pickup's fare rides in the cab, not the bed.

## Approaches

1. **Swap in place (chosen).** Remove `bus` from the roster and add four ids at the end. Car ids travel and are stored as names, so nothing renumbers.
2. Keep `bus` hidden. Rejected: dead content, and the user asked to get rid of it.

## Lead's calls

- Ids, names, taglines, colours, prices and starting stats above.
- "Tesla-like" is read as a look (angular, steel, electric), not a brand.
- The limo is 6 m, not a real limo's 8 m: the collision shape is a circle of radius 2.5 m at most.
- The group byte limit goes up by 256 KiB.
