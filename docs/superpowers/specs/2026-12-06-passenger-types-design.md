# Passenger types — design

Ledger: [[passenger-types]]. Branch `feat/passenger-types`.

## Goal

Today a customer's colour only says how far they want to go. Every fare is driven the same way. Passenger types give each fare a personality that changes how the player should drive. Colour keeps meaning distance; the type is a second, independent signal.

## Roster

| Kind        | Label         | Pitch (shown to the player)         | Share | Rule in one line                                                                                          |
| ----------- | ------------- | ----------------------------------- | ----- | --------------------------------------------------------------------------------------------------------- |
| `regular`   | Regular       | (none)                              | 44    | Today's behaviour, unchanged.                                                                             |
| `impatient` | In a Hurry    | Short timer, double fare            | 12    | Fare timer ×0.7, base fare ×2.                                                                            |
| `thrill`    | Thrill-Seeker | Tips doubled                        | 12    | Every style tip earned while carrying pays ×2.                                                            |
| `nervous`   | Nervous       | Clean ride bonus. No stunt tips     | 10    | No style tips. Starts with a calm bonus equal to the base fare; each scare removes a quarter. Timer ×1.2. |
| `group`     | Group         | Several drop-offs                   | 8     | 2 or 3 drop-offs in a row, each paid as its own fare, plus a bonus at the last.                           |
| `tourist`   | Tourist       | Pass landmarks for sightseeing tips | 8     | Timer ×1.6. Each landmark passed close by pays a sightseeing tip, up to 4.                                |
| `vip`       | VIP           | Triple fare. Easy to steal          | 6     | Base fare ×3. Rivals see the VIP on your cab and poach it with a softer ram.                              |

Shares are weights (sum 100), rolled per spawned customer.

## Shared contract (`shared/src/passengers.ts`, exported from the `shared` index)

```ts
export const PASSENGERS = {
  regular: { label: "Regular", pitch: "", share: 44, timeFactor: 1, fareFactor: 1, tipFactor: 1 },
  impatient: {
    label: "In a Hurry",
    pitch: "Short timer, double fare",
    share: 12,
    timeFactor: 0.7,
    fareFactor: 2,
    tipFactor: 1,
  },
  thrill: {
    label: "Thrill-Seeker",
    pitch: "Tips doubled",
    share: 12,
    timeFactor: 1,
    fareFactor: 1,
    tipFactor: 2,
  },
  nervous: {
    label: "Nervous",
    pitch: "Clean ride bonus. No stunt tips",
    share: 10,
    timeFactor: 1.2,
    fareFactor: 1,
    tipFactor: 0,
  },
  group: {
    label: "Group",
    pitch: "Several drop-offs",
    share: 8,
    timeFactor: 1,
    fareFactor: 1,
    tipFactor: 1,
  },
  tourist: {
    label: "Tourist",
    pitch: "Pass landmarks for sightseeing tips",
    share: 8,
    timeFactor: 1.6,
    fareFactor: 1,
    tipFactor: 1,
  },
  vip: {
    label: "VIP",
    pitch: "Triple fare. Easy to steal",
    share: 6,
    timeFactor: 1,
    fareFactor: 3,
    tipFactor: 1,
  },
} as const;
export type PassengerKind = keyof typeof PASSENGERS;
export const PASSENGER_KINDS: readonly PassengerKind[]; // in the key order above; index = wire value

export const NERVOUS = { calmShare: 1, scareShare: 0.25, scareCooldownSeconds: 1.5 } as const;
export const TOURIST = { sightRadius: 45, sightTip: 2.5, maxSights: 4 } as const;
export const GROUP = {
  minStops: 2,
  maxStops: 3,
  legMinDistance: 150,
  legMaxDistance: 700,
  bonusPerStop: 4,
} as const;
export const VIP = { closingSpeedFactor: 0.5, pickupImmunitySeconds: 1 } as const;

/** roll in [0, 1). Walks PASSENGER_KINDS in order by cumulative share / total share. roll >= 1 or NaN returns "regular". */
export function pickPassenger(roll: number): PassengerKind;
/** FARE_BASE + distance * FARE_PER_METER, not rounded. */
export function baseFare(distance: number): number;
```

### Protocol (`shared/src/protocol.ts`)

The discriminator of `GameEvent` is `kind`, so the passenger kind is always carried in a field named `passenger`.

- `CustomerView` gains `passenger: PassengerKind` and `stops: number` (number of drop-offs; 1 for every kind but `group`).
- `CustomerTuple` becomes `[id, x, y, color, destination] | [id, x, y, color, destination, passenger: number, stops: number]`. Encode the 5-tuple when `passenger === "regular" && stops === 1`, the 7-tuple otherwise. Decode: missing or unknown passenger index → `"regular"`; missing stops → `1`.
- `CarView` gains `vip: boolean`; `CAR_FLAGS.vip = 32`.
- `SelfState.fare` gains `passenger: PassengerKind`, `bonus: number` (money: nervous calm bonus left, tourist sightseeing earned so far, else 0) and `stopsLeft: number` (drop-offs after the current one; 0 unless a group has more).
- `GameEvent`:
  - `pickup` gains `passenger: PassengerKind`.
  - `dropoff` gains `passenger: PassengerKind`, `bonus: number` (kind bonus included in `earned`), `stopsLeft: number`.
  - new `{ kind: "scare"; net: number; bonus: number }` — a nervous passenger was scared; `bonus` is the calm bonus left.
  - new `{ kind: "sight"; net: number; landmark: number; amount: number; bonus: number }` — a tourist saw landmark index `landmark`; `bonus` is the sightseeing total so far.

## Server rules

Money is rounded to cents with the existing `roundCents` wherever it is stored or sent.

1. **Spawn.** `CustomerPool.spawnAt` rolls `pickPassenger(random())`. `Customer` gains `passenger: PassengerKind` and `later: Leg[]` (`Leg = { destination: Landmark; destinationIndex: number; distance: number }`, empty unless group).
2. **Group legs.** A group wants `GROUP.minStops + floor(random() * (maxStops - minStops + 1))` drop-offs. The first leg is chosen as today. Each later leg is a random landmark that has a drop-off point, is not already in this group's legs, and whose drop-off is between `GROUP.legMinDistance` and `GROUP.legMaxDistance` (straight line) from the previous leg's drop-off; its `distance` is that straight-line distance. When no candidate exists the group stops growing. A group that ends with no later leg becomes `regular`.
3. **Colour.** `color = tierColor(total)` where total is the sum of all leg distances (for non-groups this is today's value).
4. **View.** `view()` sends `passenger` and `stops = 1 + later.length`.
5. **Pickup.** `Fare` gains `passenger`, `bonus`, `later`, `stops` (total drop-offs), plus whatever private state rules 7 and 8 need. Fresh customer: `timeLimit = fareTimeFor(customer) * timeFactor`. Carried (poached) customer: keeps the carried `timeLimit` and `timeLeft` with no factor applied again. `bonus` starts at `roundCents(baseFare(distance) * NERVOUS.calmShare)` for nervous, else 0.
6. **Tips.** Every style tip paid while carrying (drift, close shave, hop, air, smash) is multiplied by the fare's `tipFactor` and rounded to cents; the `tip` event carries the multiplied amount. With `tipFactor` 0 nothing is paid: no tip event, no combo step, no nitro refill, no tip stats. The Poach tip (paid to the attacker's money) is never multiplied.
7. **Scares (nervous only).** A scare happens on a tick where the cab touched traffic or another cab, hit a wall (`StepResult.hitWall`), splashed, or landed with `airTime >= TIPS.air.minAirSeconds`. At most one scare per `NERVOUS.scareCooldownSeconds`. A scare while `bonus > 0` lowers `bonus` by `roundCents(baseFare(distance) * NERVOUS.scareShare)`, floored at 0, and emits `scare`. With `bonus` already 0 nothing happens.
8. **Sights (tourist only).** Each tick, every landmark whose `position` is within `TOURIST.sightRadius` of the cab, that is not the fare's current destination and was not already seen on this fare, counts once: `bonus += TOURIST.sightTip`, emit `sight`. At most `TOURIST.maxSights` per fare.
9. **Drop-off pay.** `fareMoney = roundCents(baseFare(distance) * fareFactor + tips + bonus)`. On a group's last drop-off, `bonus` is `GROUP.bonusPerStop * stops`. Overtime cut, time bonus, streak and rating work as today on every drop-off. The `dropoff` event carries `passenger`, `bonus` and `stopsLeft`.
10. **Group continues.** If `later` is not empty after paying (and the cab is not in shared-clock overtime): the fare stays, takes the next leg (`destination`, `destinationIndex`, `distance`), gets `timeLimit = timeLeft = fareTimeLimit(graph, previous drop-off point, next drop-off point)`, `tips = 0`, `bonus = 0`. The combo is not reset. `stats.fares` and the mission check count only the last drop-off; `stats.speedy` counts every speedy leg. In shared-clock overtime a group drop-off ends the fare: `stopsLeft` 0, no group bonus.
11. **Failure.** Timer at 0 fails the whole fare as today; unpaid legs are lost.
12. **Poach.** The released customer keeps `passenger` and the unpaid `later` legs (`Release` gains both). `bonus` and seen sights start fresh at the next pickup.
13. **VIP.** While the victim carries a VIP: the ram threshold is `POACH.minClosingSpeed * VIP.closingSpeedFactor` and pickup immunity is `VIP.pickupImmunitySeconds` instead of `POACH.pickupImmunitySeconds`. Shield, double-decker and victim cooldown still protect. `CarView.vip` is true while a cab carries a VIP.
14. **Self state.** `passenger`, `bonus`, `stopsLeft = later.length`.
15. **Bots.** A bot's drop-off goal follows the fare's current leg: when `destinationIndex` changes mid-fare the bot re-plans to the new drop-off.

## Client

**World (T3).** A waiting customer of any kind but `regular` shows a kind emblem (a billboard disc with a glyph) above the existing cone marker, visible whenever the cone marker is visible. Glyphs are drawn, not emoji: stopwatch (impatient), lightning bolt (thrill), heart (nervous), three heads (group), camera (tourist), crown (vip). A rival cab with `vip` true shows the crown emblem above its roof.

**HUD and presentation (T4).**

- Pickup: the pickup callout adds the label and pitch for a non-regular passenger. The fare quote uses `baseFare(distance) * fareFactor`.
- Fare meter: a chip with the label, and one readout line:

| Kind      | Readout                                        |
| --------- | ---------------------------------------------- |
| impatient | `Short timer, double fare`                     |
| thrill    | `Tips doubled`                                 |
| nervous   | `Calm bonus {money}`                           |
| group     | `{n} more stops` / `1 more stop` / `Last stop` |
| tourist   | `Sightseeing {money}`                          |
| vip       | `Triple fare. Easy to steal`                   |

- `scare`: bad toast `Careful! Calm bonus down to {money}.`; when `bonus` is 0: `Your passenger is rattled. Calm bonus gone.`
- `sight`: good toast `Sightseeing +{money}: {landmark name}`.
- `dropoff` with `stopsLeft > 0`: the usual drop-off show, then a toast `Next stop: {landmark name}`.
- Drop-off breakdown: a row for `bonus > 0` labelled `Smooth ride` (nervous), `Sightseeing` (tourist) or `Group bonus` (group); the `Fare` row is gross − tips − bonus.
- How to play: a "Passengers" block listing every non-regular kind with its label and pitch, read from `PASSENGERS`.

## Out of scope

Persistence and leaderboards (no new columns), challenges, new 3D models, sounds.
