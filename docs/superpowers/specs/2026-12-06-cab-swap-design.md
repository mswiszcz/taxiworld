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

The user asked to remove the Double Decker and add four cabs: an electric car in the style of a modern electric car maker, a cabriolet, a limousine and an American pickup. The roster goes from seven cabs to ten. The three free cabs stay free; every other cab is bought with Cab Coins and is a sidegrade.

## Non-goals

- No brand names, logos or badge shapes of any real maker on any model, name or text.
- No migration for stored `bus` rows: the game is not released, the server ignores unknown car ids in stored rows, and the client falls back to the default cab.
- No new garage items. Rims, tyres, spoilers and exhausts fit the new cabs as they fit every cab.

## Contract

### Roster (`shared/src/roster.ts`)

`CAR_IDS`, in this order:

`["cabbie", "roadster", "hatch", "float", "tuktuk", "icecream", "ecar", "cabrio", "limo", "pickup"]`

`bus` is removed everywhere as a playable cab. The traffic bus, the `bus` horn voice and the Double-Decker pickup effect are other things and stay.

Stats as tuned by task T6. Performance index: ecar 14.974, cabrio 14.965, limo 14.483, pickup 14.408 (free cabs 13.980 to 15.172).

| id     | name            | tagline                                        | color   | price | maxSpeed | reverseSpeed | acceleration | braking | turnRate | grip | driftGrip | mass | radius | dashImpulse |
| ------ | --------------- | ---------------------------------------------- | ------- | ----- | -------- | ------------ | ------------ | ------- | -------- | ---- | --------- | ---- | ------ | ----------- |
| ecar   | Shoreditch Volt | Silent, instant, and it stops on a sixpence.   | #d5dae2 | 800   | 39       | 9            | 16.5         | 33.5    | 2.5      | 8    | 2.8       | 1.7  | 2.1    | 12          |
| cabrio | Chelsea Cabrio  | Roof down, glued to the road.                  | #e63946 | 650   | 40       | 10           | 15           | 31      | 2.6      | 9.5  | 3.6       | 1.2  | 2.1    | 12          |
| limo   | Mayfair Stretch | Fast in a straight line. Corners by committee. | #20222b | 1200  | 44       | 8            | 13.5         | 25      | 2.0      | 8    | 3.0       | 2.0  | 2.5    | 15          |
| pickup | Big Tex         | Heavy, loud, and it hits like a freight train. | #2f6fde | 900   | 40       | 9            | 12.5         | 24      | 2.3      | 8    | 3.6       | 2.6  | 2.4    | 17          |

Characters (each pinned by a test computed from `CARS`):

- Dawn Float: lowest top speed, highest acceleration (unchanged).
- Brick Lane Tuk-Tuk: lightest, narrowest, highest turn rate (unchanged).
- Ninety-Nine Van: highest drift grip (unchanged).
- Shoreditch Volt: highest braking.
- Chelsea Cabrio: highest grip.
- Mayfair Stretch: lowest turn rate, widest (radius 2.5).
- Big Tex: heaviest, highest dash impulse, slowest acceleration.

The sidegrade rule and the radius cap are unchanged. A paid cab can earn every school star and clear every jump the free cabs can.

Plates (`PLATES` in `client/src/render/models/car.ts`): the bus's `TXW-04` goes away; the new cabs take the next free numbers in roster order.

### Art

Four GLBs in `client/public/models/`: `ecar.glb`, `cabrio.glb`, `limo.glb`, `pickup.glb`. `bus.glb` is deleted. Root node named after the id, +X forward, origin on the ground at the centre. Every cab is a taxi: roof sign (`sign_#…`), checker band, plate, `paint_*` slots over the main body, the kit nodes (`rims_0..3_<corner>`, `spoiler_1`, `spoiler_3`, `exhaust_0`, `exhaust_1`).

| id     | look                                                                                                                                                                                                                                 | length × width × height (m) |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------- |
| ecar   | angular electric saloon: a low wedge of flat brushed-steel panels with sharp creases, no grille, a full-width light bar front and rear, a dark glass roof, flush door handles, smooth disc wheels, empty stock exhaust (`exhaust_0`) | 4.6 × 2.0 × 1.5             |
| cabrio | two-door convertible, roof down, folded soft top behind the rear seats, low windscreen with a frame, open cabin with driver and rear passenger in view; the taxi sign sits on the windscreen frame                                   | 4.4 × 1.9 × 1.35            |
| limo   | stretched saloon, long row of dark side windows, long bonnet, chrome trim, boot aerial; the taxi sign on the roof                                                                                                                    | 6.0 × 2.0 × 1.5             |
| pickup | full-size American pickup: tall square bonnet, chrome bull bar, big wheels, crew cab, open load bed with a toolbox; the taxi sign on the cab roof                                                                                    | 5.4 × 2.2 × 2.1             |

All four are in the `car` family in `tools/art/budgets.json`. The electric car's `exhaust_0` is an empty node and its `exhaust_1` is the oval tip, as on the Dawn Float. The vehicles-and-characters group limit rises from 1,572,864 to 2,097,152 bytes (seven cabs become ten), and the total model limit from 3,145,728 to 3,670,016 bytes.

### Open cabs

The cabrio shows its driver and its fare. The pickup's fare rides in the cab, not the bed.

## Approaches

1. **Swap in place (chosen).** Remove `bus` from the roster and add four ids at the end. Car ids travel and are stored as names, so nothing renumbers.
2. Keep `bus` hidden. Rejected: dead content, and the user asked to get rid of it.

## Lead's calls

- Ids, names, taglines, colours, prices and starting stats above.
- "Tesla-like" is read as a look (angular, steel, electric), not a brand. The user corrected an early reading: it is a car, not a bike.
- The limo is 6 m, not a real limo's 8 m: the collision shape is a circle of radius 2.5 m at most.
- The group byte limit goes up by 512 KiB.
