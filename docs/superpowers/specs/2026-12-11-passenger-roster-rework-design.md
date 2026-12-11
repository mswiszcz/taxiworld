# 6-Passenger Kerb Rework & Open Availability — Design Spec

Target baseline: `main` (and forward-compatible with `feat/gameplay-pass2` where Hot Potato lives as a London Live Event).

## Goals & Design Principles

1. **Eliminate boring/passive kerb archetypes:** Cut `nervous` (anti-pillar punishment that disabled combos/tips), `thrill` (passive `2× tips` overlapped by active stunt passengers), and `tourist` (wandering detour loop).
2. **Keep kerb readability at 80+ mph:** Six unmistakable primary kerb colours (`Green`, `Red`, `Gold`, `Purple`, `Orange`, `Cyan`) instead of 10 overlapping hues, so drivers decide _"brake or skip?"_ in under 0.5 seconds.
3. **Every specialist changes how you drive:** The two new kerb types (`menace` Wrecking Crew and `drifter` Drift Sensei) hook directly into existing Taxiworld thrills—traffic flinging + combo protection, and Drift Mini-Turbo stacking—with zero new HUD clutter.
4. **Hold extra concepts for post-launch city drops:** Save **Clout Chaser** (`streamer`) for **New York** (Times Square billboards & speed traps) and **Send-It** (`skydiver`) for **Rio / San Francisco** (beach ramps & hills).
5. **Remove Rep-tier passenger gating in shared worlds:** Every kerb passenger is visible and pickupable by everyone in live waves (bots and humans alike), replacing post-shift unlock modals with a non-blocking one-time `NEW!` pickup shout.

---

## Availability & Onboarding (No Rep Gating)

- **Shared Worlds (`server/src/game/snapshots.ts`, `server/src/game/simulation.ts`):**
  - Removed `PASSENGER_UNLOCK_TIER` and `isPassengerUnlocked` snapshot/pickup filtering so all 6 `PASSENGER_KINDS` spawn, render, and board identically for every cab in the room.
  - `GARAGE_TIERS` / Street Rep stays strictly for garage prestige cosmetics, titles, and Rush Pass progression.
- **Rookie Intro (`client/src/game/soloSession.ts`):**
  - Keeps the 45 s Rookie Intro clean with the scripted `"regular"` Golden First Fare.
- **First-Pickup Discovery (`client/src/app/storage.ts`, `client/src/play/match.ts`):**
  - Replaced post-shift `NEW PASSENGER UNLOCKED!` tier-gate modals (`passengerIntro.ts`) with `claimFirstPassengerPickup(kind)`: a non-blocking one-time `NEW! <LABEL>` pickup shout + 1-line pitch the first time a player boards each specialist kind.
  - `How to Play` (`client/src/ui/howToPlay.ts`) lists all 5 specialist kerb passengers from `PASSENGERS` with zero lock badges.

---

## Complete 6-Type Kerb Roster (`shared/src/passengers.ts`)

Weights (`share`) sum to **100**:

| #   | `id` (`PassengerKind`) | Label         | Kerb Hex  | Colorblind Hex | Canvas Emblem | `share` | `timeFactor` | `fareFactor` | `tipFactor` | One-Line Pitch / Core Hook                                                  |
| --- | ---------------------- | ------------- | --------- | -------------- | ------------- | ------- | ------------ | ------------ | ----------- | --------------------------------------------------------------------------- |
| 1   | `regular`              | Regular       | `#22c55e` | `#38bdf8`      | _(none)_      | **38**  | `1.0`        | `1.0`        | `1.0`       | Standard baseline fare.                                                     |
| 2   | `impatient`            | In a Hurry    | `#ff3b30` | `#ff5a8a`      | Stopwatch     | **14**  | `0.7`        | `2.5`        | `1.0`       | Short timer, big pay.                                                       |
| 3   | `vip`                  | VIP           | `#ffd60a` | `#ffd60a`      | Crown         | **8**   | `1.0`        | `2.0`        | `1.0`       | Double fare. Crown on roof, easy to steal.                                  |
| 4   | `group`                | Group         | `#a855f7` | `#c084fc`      | Three heads   | **10**  | `1.0`        | `1.0`        | `1.0`       | Several drop-offs (`2–3` stops), keeps combo, `+£4 × stops` bonus.          |
| 5   | `menace`               | Wrecking Crew | `#ff7a1a` | `#fb923c`      | Impact burst  | **15**  | `1.1`        | `1.0`        | `1.0`       | Smash traffic for combo & bonus (`1.5×` fling, `+£3`/car, `3×` Smash tips). |
| 6   | `drifter`              | Drift Sensei  | `#06b6d4` | `#2dd4bf`      | Drift curve   | **15**  | `1.1`        | `1.0`        | `1.0`       | Turbo drifts stack `+20%` fare (up to `+100%`) + rear-spark slip.           |

`PASSENGER_KINDS` wire order:
`["regular", "impatient", "vip", "group", "menace", "drifter"]`

---

## Rules & Tuning Constants (`shared/src/passengers.ts`)

### `menace` — **Wrecking Crew**

```ts
export const MENACE = {
  knockMoney: 3,
  knockNitroRefill: 0.1,
  knockFlingMultiplier: 1.5,
  smashTipMultiplier: 3,
  knockCooldownSeconds: 1,
} as const;
```

- **Combo Inversion:** While carrying `menace`, touching AI traffic never resets the combo.
- **Traffic Bowling (`shared/src/trafficSim.ts` & `server/src/game/simulation.ts`):** Every hit on an AI traffic car applies `1.5×` fling velocity (or `16 m/s` outward fling on low-kick touches). Once per `knockCooldownSeconds` (`1 s`) per traffic car, `fare.bonus` increases by `+£3`, combo increments (`advanceCombo`), nitro refills by `+0.10`, and `{ kind: "wreck", net, amount, bonus, combo }` is emitted.
- **3× Smash Tips:** Bins, bollards, stalls, and ad slots pay `3×` `TIPS.smash.amount` before combo.

### `drifter` — **Drift Sensei**

```ts
export const DRIFTER = {
  driftChargeMultiplier: 1.35,
  driftGripMultiplier: 0.9,
  fareBonusPerRelease: 0.2,
  maxStacks: 5,
  sparkRadius: 6,
  sparkSoapySeconds: 0.35,
  sparkCooldownSeconds: 2,
} as const;
```

- **Deterministic Physics (`applyPassengerPhysics` in `shared/src/passengers.ts`):** Applies `driftGrip * 0.9` and `driftChargeFactor * 1.35` identically in `server/src/game/simulation.ts`, `client/src/net/prediction.ts`, and `client/src/game/soloSession.ts`.
- **Mini-Turbo Stacking:** Each Tier-1 or Tier-2 Drift Mini-Turbo release increments `driftStacks` (capped at `5`), sets `fare.bonus = roundCents(baseFare(fare.distance) * 0.2 * stacks)` (up to `+100%`), and emits `{ kind: "driftStack", net, stacks, bonus }`.
- **Rear-Spark Slip:** On mini-turbo release, solid on-shift non-unstoppable rivals within `6 m` behind the cab (`dot(toRival, -heading) >= 0`, `2 s` per-victim cooldown) receive `0.35 s` of `soapy`.

---

## Cab Perk Reworks (`shared/src/roster.ts`)

| Cab                                | Old Perk      | New Perk (`id`)                  | New Effect                                                                      |
| ---------------------------------- | ------------- | -------------------------------- | ------------------------------------------------------------------------------- |
| `float` (**Dawn Float**, `240`)    | `silentSneak` | **`kerbGlide`** (`Kerb Glide`)   | `1.4×` pickup radius + `+20%` extra Speed Bonus on Speedy & Normal drop-offs.   |
| `cart` (**Hyde Park Cart**, `320`) | `sightseer`   | **`comboCaddy`** (`Combo Caddy`) | `+30%` bigger streak bonus + `+1.5 s` longer combo window (`6.5 s` vs `5.0 s`). |

---

## Protocol & Client UI

- **Protocol (`shared/src/protocol.ts`, `server/src/game/snapshots.ts`):** Replaced `scare` and `sight` `GameEvent` variants with `wreck` and `driftStack` (own-cab only in `eventVisible`).
- **HUD & Speech (`client/src/game/passengerCopy.ts`, `speech.ts`, `styles.css`, `passengerEmblems.ts`, `icons.ts`):** Added `Wrecking +£X` / `Drift bonus +£X` readouts, `"Wrecking bonus"` / `"Drift bonus"` drop-off breakdown rows, `wreck` / `driftStack` rider quips, 128×128 burst & drift emblems, and matching SVG icons.
