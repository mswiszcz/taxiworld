# 10-Passenger Kerb Rework & Open Availability — Design Spec

Target baseline: `main` (and forward-compatible with `feat/gameplay-pass2` where Hot Potato lives as a London Live Event).

## Goals & Design Principles

1. **Eliminate boring/passive kerb archetypes:** Cut `nervous` (anti-pillar punishment that disabled combos/tips), `thrill` (passive `2× tips` overlapped by active stunt passengers), and `tourist` (wandering detour loop replaced by active route/risk types).
2. **Every passenger changes how you drive:** Each of the 6 new passengers hooks into an existing Taxiworld thrill—speed floors, drift mini-turbos, big air, Speed Cameras, traffic bowling, and rival ambush—at PEGI-12 / Poki clarity.
3. **Remove Rep-tier passenger gating in shared worlds:** In a 30-cab wave, hiding T2–T5 kerb passengers from T1 players splits the shared world and starves new Poki testers of variety during their critical first 3–5 minutes. Every kerb passenger is visible and pickupable by everyone in live waves.

---

## Availability & Onboarding (No Rep Gating)

- **Shared Worlds (`server/src/game/snapshots.ts`, `server/src/game/simulation.ts`):**
  - Remove `isPassengerUnlocked(entry.passenger, tier)` snapshot filtering and `takeNearest` tier filtering so all 10 `PASSENGER_KINDS` spawn, render, and board identically for every cab in the room (humans and bots alike).
  - Keep `PASSENGER_UNLOCK_TIER` and `unlockedPassengersForTier` removed or simplified to `1` across the board (`shared/src/passengers.ts`), keeping `GARAGE_TIERS` / Street Rep strictly for garage prestige cosmetics, titles, and Rush Pass progression.
- **Rookie Intro (`client/src/game/soloSession.ts`):**
  - Keep the 45 s Rookie Intro clean with the scripted `"regular"` Golden First Fare so brand-new visitors learn pickup → nitro → brake-in-ring without rule clutter.
- **First-Pickup Discovery (`client/src/ui/passengerIntro.ts`, `client/src/play/match.ts`):**
  - Replace post-shift `NEW PASSENGER UNLOCKED!` tier-gate modals (`pendingPassengerIntros`) with a non-blocking **one-time `NEW!` pickup shout + 1-line rule pitch** the very first time a player picks up each non-regular passenger kind (persisted in `localStorage`).
  - Keep `How to Play` (`client/src/ui/howToPlay.ts`) listing all 9 specialist kerb passengers from `PASSENGERS` with zero lock badges.

---

## Complete 10-Type Kerb Roster (`shared/src/passengers.ts`)

Weights (`share`) sum to **100**:

| # | `id` (`PassengerKind`) | Label | Kerb Hex | Colorblind Hex | Canvas Emblem | `share` | `timeFactor` | `fareFactor` | `tipFactor` | One-Line Pitch / Core Hook |
| - | ---------------------- | ----- | -------- | -------------- | ------------- | ------- | ------------ | ------------ | ----------- | -------------------------- |
| 1 | `regular` | Regular | `#22c55e` | `#38bdf8` | *(none)* | **30** | `1.0` | `1.0` | `1.0` | Standard baseline fare. |
| 2 | `impatient` | In a Hurry | `#ff3b30` | `#ff5a8a` | Stopwatch | **10** | `0.7` | `2.5` | `1.0` | Short timer, big pay. |
| 3 | `vip` | VIP | `#ffd60a` | `#ffd60a` | Crown | **6** | `1.0` | `2.0` | `1.0` | Double fare. Crown on roof, easy to steal. |
| 4 | `group` | Group | `#a855f7` | `#c084fc` | Three heads | **8** | `1.0` | `1.0` | `1.0` | 2–3 sequential stops, keeps combo, `+£4 × stops` bonus. |
| 5 | `redline` | No-Brakes | `#ff5722` | `#fb923c` | Speedometer needle | **8** | `1.1` | `1.0` | `1.0` | Stay above 55% speed for 3× nitro & ticking cash—slow down and FOAM POP! |
| 6 | `hunter` | Beef-Starter | `#e11d48` | `#f43f5e` | Crosshair | **7** | `1.15` | `1.0` | `1.0` | Marks nearest rival: 2× shakedown cash + steals 50% nitro + +30% fare/hit! |
| 7 | `drifter` | Drift Sensei | `#06b6d4` | `#22d3ee` | Tire-angle curve | **8** | `1.1` | `1.0` | `1.0` | Faster drift turbo & slicker angle; each mini-turbo release adds +20% fare! |
| 8 | `skydiver` | Send-It | `#6366f1` | `#818cf8` | Wings / Up-chevron | **7** | `1.2` | `1.0` | `1.0` | Big ramp lift & hangtime! 3× Air & Jump-Shortcut tips + nitro on landing. |
| 9 | `streamer` | Clout Chaser | `#ec4899` | `#f472b6` | Camera / Live dot | **8** | `1.15` | `1.0` | `1.0` | Hype drains when driving safe—stunts & Speed Cameras spike up to 2.8× fare! |
| 10 | `menace` | Wrecking Crew | `#84cc16` | `#a3e635` | Hard-hat / Impact star | **8** | `1.1` | `1.0` | `1.0` | Traffic bumps BUILD combo, fling cars 1.5× farther (+£3/car) & 3× Smash tips! |

`PASSENGER_KINDS` wire order:
`["regular", "impatient", "vip", "group", "redline", "hunter", "drifter", "skydiver", "streamer", "menace"]`

---

## Detailed Rules & Tuning Constants (`shared/src/passengers.ts`)

### 1. `redline` — **No-Brakes**

```ts
export const REDLINE = {
  graceSeconds: 2.5,
  speedShare: 0.55,
  smoothOperatorSpeedShare: 0.44, // 20% lower floor with Dawn Float
  nitroRegenMultiplier: 3,
  bonusPerSecond: 1.5,
  dropGraceSeconds: 1.5,
  popSpinSeconds: 0.5,
  popCooldownSeconds: 3.0,
  dropoffSafePad: 10, // safe inside DROPOFF_RADIUS + 10 m so braking to deliver never pops
} as const;
```

- **Speed Floor:** After `graceSeconds` (`2.5 s`) aboard, `floor = cab.spec.maxSpeed * speedShare` (or `smoothOperatorSpeedShare` for Dawn Float).
- **Above Floor:** Passive nitro regeneration runs at `3×` normal rate (`NITRO.regenPerSecond * 3`), and `fare.bonus` increases by `£1.50/s` (accumulated continuously, rounded at drop-off).
- **Drop & Foam Pop:** Outside `DROPOFF_RADIUS + dropoffSafePad` (`24 m`) from the destination, if speed `< floor` continuously for `dropGraceSeconds` (`1.5 s`) and cooldown has elapsed:
  - Triggers a confetti-foam pop: applies `spin` for `popSpinSeconds` (`0.5 s`), halves `fare.bonus = roundCents(fare.bonus * 0.5)`, resets the drop timer, sets `popCooldownSeconds` (`3.0 s`), and emits `{ kind: "redlinePop", net, bonus }`.
- **Fare Readout:** `Speed floor {mph} mph · +{money(bonus)}` (colour turns warning amber while below floor).

### 2. `hunter` — **Beef-Starter**

```ts
export const HUNTER = {
  acquireRadius: 150,
  leashRadius: 220,
  shakedownMultiplier: 2,
  nitroStealShare: 0.5,
  fareBonusPerHit: 0.3,
  maxStacks: 3, // max +90% base fare
} as const;
```

- **Target Acquisition:** At pickup and on each tick while `targetNet === null` or target cab is `> leashRadius` (`220 m`) away / off-shift / parked, pick the nearest on-shift, non-parked rival cab within `acquireRadius` (`150 m`).
- **On Boost-Shakedown or Poach vs `targetNet`:**
  - Doubles shakedown cash (`POACH.shakedownMoney * 2 = £24`) and steals `50%` of the target cab's current `nitro` (`transferred = victim.nitro * 0.5`).
  - Increments `stacks = min(maxStacks, stacks + 1)` and sets `fare.bonus = roundCents(baseFare(fare.distance) * fareBonusPerHit * stacks)`.
  - Emits `{ kind: "targetHit", net, target: targetNet, stacks, bonus }` and immediately re-acquires a new `targetNet`.
- **Client UI:** Target rival gets a bold `#e11d48` `TARGET` world chevron + minimap pulse; fare readout shows `Hunt target · +{stacks * 30}%` (or `Cruise for target` if none within 150 m).

### 3. `drifter` — **Drift Sensei**

```ts
export const DRIFTER = {
  driftChargeMultiplier: 1.35,
  driftGripMultiplier: 0.9,
  fareBonusPerRelease: 0.2,
  maxStacks: 5, // max +100% base fare
  sparkRadius: 6,
  sparkCooldownSeconds: 2.0,
} as const;
```

- **Deterministic Physics (`applyPassengerPhysics` in `shared/src/physics.ts`):** Applies `driftChargeFactor = (spec.driftChargeFactor ?? 1) * 1.35` and `driftGrip = spec.driftGrip * 0.90` on both server and client `CarPredictor`.
- **Mini-Turbo Stacking:** Every time `stepCar` triggers a Tier-1 or Tier-2 Drift Mini-Turbo release while carrying `drifter`, increment `stacks = min(maxStacks, stacks + 1)` and set `fare.bonus = roundCents(baseFare(fare.distance) * fareBonusPerRelease * stacks)`.
- **Rear-Spark Slip:** On Tier-1/Tier-2 release, rival cabs within `sparkRadius` (`6 m`) behind the cab (with `sparkCooldownSeconds` per victim) receive a brief `0.35 s` `soapy` micro-slip.
- **Fare Readout:** `Drift boost ×{stacks} · +{money(bonus)}`.

### 4. `skydiver` — **Send-It**

```ts
export const SKYDIVER = {
  rampLaunchBoost: 1.35,
  launchedGravityFactor: 0.72,
  airTipMultiplier: 3,
  landingNitroBonus: 0.25,
} as const;
```

- **Deterministic Physics (`applyPassengerPhysics` in `shared/src/physics.ts`):** While carrying `skydiver`:
  - `rampLaunchFactor` multiplies ramp launch `vz` by `1.35×`.
  - When `car.launched` is true, `gravityFactor` scales by `0.72×` for hangtime off ramps and terrain crests.
- **Tip & Landing Payoff:**
  - `air` tips and jump-shortcut tips (`jubilee-leap`, `temple-leap`, `mall-leap`, `duck-island-leap`, `embankment-steps`) pay `3×` (`airTipMultiplier = 3`).
  - Every clean landing with `airTime >= TIPS.air.minAirSeconds` (`0.5 s`) awards an extra `+0.25` nitro (`landingNitroBonus`).
- **Client Cue:** Highlights nearby ramps and jump shortcuts (`#6366f1`) on the minimap while aboard.

### 5. `streamer` — **Clout Chaser**

```ts
export const STREAMER = {
  startHype: 50,
  maxHype: 100,
  drainPerSecond: 6,
  smoothOperatorDrainFactor: 0.7, // 30% slower drain with Dawn Float
  stuntHypeGain: 18, // drift, close shave, air, shortcut, shakedown, poach, drift mini-turbo
  cameraHypeGain: 45, // London Speed Camera trigger (>= 65 mph)
  maxBonusShare: 1.8, // up to +180% base fare (2.8x total) at Hype >= 85
  peakHypeThreshold: 85,
} as const;
```

- **Live Hype Meter (`0–100`):** Starts at `50`. Drains `6/s` while driving normally (`0` drain during the first `1.5 s` after pickup).
- **Spiking Hype:** Any style tip, Drift Mini-Turbo release, shakedown, or poach adds `+18` hype (capped at `100`). Blasting past an authoritative London Speed Camera (`>= 65 mph`) spikes `+45` hype, snaps a `"VIRAL SPIKE!"` Polaroid (`client/src/game/shiftPhotos.ts`), and emits `{ kind: "viralFlash", net, cameraId, mph, hype }`.
- **Settlement Bonus:** `hypeRatio = clamp(hype / peakHypeThreshold, 0, 1)`; `fare.bonus = roundCents(baseFare(fare.distance) * maxBonusShare * hypeRatio)`. If Hype hits `0`, bonus is `£0` ("Chat Left!"—and can still be recovered before drop-off by chaining stunts or hitting a Speed Camera).
- **Fare Readout:** `Hype {Math.round(hype)}% · +{money(bonus)}`.

### 6. `menace` — **Wrecking Crew**

```ts
export const MENACE = {
  knockMoney: 3,
  knockNitroRefill: 0.1,
  knockFlingMultiplier: 1.5,
  smashTipMultiplier: 3,
  knockCooldownSeconds: 1.0,
} as const;
```

- **Combo Inversion:** While carrying `menace`, **touching AI traffic never resets the combo** (`Simulation` skips the traffic combo-reset branch).
- **Traffic Bowling:** Every knocked AI traffic car (once per car per `knockCooldownSeconds = 1.0 s`):
  - Applies `1.5×` `TRAFFIC_FLING` velocity boost (`capped at TRAFFIC_FLING.maxSpeed * 1.25`).
  - Pays `£3` directly into `fare.bonus` (`roundCents`), increments combo, refills `+0.10` nitro, and emits a `tip` or `smash` style popup (`"BOWLED! +£3"`).
- **3× Smash Tips:** Bins, bollards, stalls, and ad slots pay `3×` `TIPS.smash.amount` (`£1.50` base before combo).

---

## Supporting Shared Subsystems

### Authoritative Speed Cameras (`shared/src/speedCameras.ts`)

- Move `speedCameraSites(city, world)` and `SpeedCameraTracker` site math out of `client/src/game/speedCameras.ts` into `shared/src/speedCameras.ts` (mirroring `shared/src/coins.ts` and `shared/src/dropoff.ts`), leaving mesh placement (`speedCameraView.ts`) and Polaroid capture (`shiftPhotos.ts`) on the client.
- `createCityRuntime` computes `speedCameras` once per city; `Simulation` tracks per-cab crossings at `SPEED_CAMERA_THRESHOLD_MPH` (`65 mph`) so `streamer` Viral Spikes and future speed-camera tips/stats are 100% server-authoritative.

### Deterministic Passenger Physics (`shared/src/physics.ts`)

- Add `applyPassengerPhysics(spec: CarSpec, passenger: PassengerKind | null | undefined): CarSpec` (composed cleanly alongside `applyEffects` and `applyMoodPhysics`):
  - `drifter`: multiplies `driftGrip * DRIFTER.driftGripMultiplier` (`0.90`) and `driftChargeFactor * DRIFTER.driftChargeMultiplier` (`1.35`).
  - `skydiver`: sets `rampLaunchFactor = SKYDIVER.rampLaunchBoost` (`1.35`) and `launchedGravityFactor = SKYDIVER.launchedGravityFactor` (`0.72`).
- Both `server/src/game/simulation.ts` and client `CarPredictor` call `applyPassengerPhysics` with the active fare's `passenger`, guaranteeing zero prediction desync.

### Cab Perk Reworks (`shared/src/roster.ts`)

Replace the two perks that referenced removed passenger types:

| Cab | Old Perk | New Perk (`id`) | New Effect |
| --- | -------- | --------------- | ---------- |
| `float` (**Dawn Float**, `240`) | `silentSneak` | **`smoothOperator`** (`Smooth Operator`) | `1.4×` pickup radius + `20%` lower No-Brakes speed floor + `30%` slower Clout Chaser hype drain. |
| `cart` (**Hyde Park Cart**, `320`) | `sightseer` | **`comboCaddy`** (`Combo Caddy`) | `+30%` bigger streak fare bonus + `+1.5 s` combo decay window (`6.5 s` vs `5.0 s`). |

---

## Protocol & Binary Snapshot (`shared/src/protocol.ts`, `shared/src/binarySnapshot.ts`)

- **Replace `GameEvent` variants:**
  - Remove `{ kind: "scare" }` and `{ kind: "sight" }`.
  - Add:
    - `{ kind: "redlinePop"; net: number; bonus: number }`
    - `{ kind: "viralFlash"; net: number; cameraId: number; mph: number; hype: number }`
    - `{ kind: "targetHit"; net: number; target: number; stacks: number; bonus: number }`
  - `scare` / `sight` visibility checks in `server/src/game/snapshots.ts` (`eventVisible`) become `redlinePop` / `viralFlash` / `targetHit` (own-cab only).
- **Extend `SelfState.fare` (optional fields, zero overhead when unused):**
  - `meter?: number` — `redline` below-floor grace progress (`0..1`) or `streamer` Hype (`0..100`).
  - `stacks?: number` — `hunter` (`0..3`) or `drifter` (`0..5`) stack count.
  - `targetNet?: number` — `hunter` marked rival `net` id.
  - Encode/decode via optional bitflags in `binarySnapshot.ts`.

---

## Client Presentation (`client/`)

- **Kerb & Emblem Assets:**
  - `PASSENGER_HEX` & `PASSENGER_FACE` in `client/src/render/models/people.ts`
  - `COLORBLIND_PASSENGER_HEX` & `customerMarkerShape` in `client/src/game/colorblind.ts`
  - 6 new 128×128 canvas glyphs in `client/src/render/passengerEmblems.ts` (speedometer needle, crosshair, tire-angle curve, wings, live camera, impact star)
  - 6 matching 24×24 SVG paths in `client/src/ui/icons.ts`
  - HUD accents in `client/src/styles.css` (`[data-passenger="..."]`)
- **HUD & Copy (`client/src/game/passengerCopy.ts`, `presentation.ts`, `hud.ts`):**
  - Dynamic `fareReadout` lines for all 6 new kinds + `"Smooth ride"` / `"Sightseeing"` bonus labels replaced by `"No-Brakes bonus"`, `"Bounty hunt"`, `"Drift bonus"`, `"Big air bonus"`, `"Viral hype"`, `"Wrecking bonus"`.
  - Speedometer speed-floor arc/marker when `fare.passenger === "redline"`.
  - Target rival chevron & minimap pulse when `fare.passenger === "hunter"`.
- **Speech (`client/src/game/speech.ts`):**
  - Replace `REACTION_SPEECH.scare` and `REACTION_SPEECH.sight` with `redlinePop`, `viralFlash`, and `targetHit` rider reactions, plus themed hail/board/thanks lines.

---

## Verification & Rollout Plan

1. **Shared tests:** Update `shared/src/passengers.test.ts` (weights sum to 100, open availability), `shared/src/roster.test.ts` (`smoothOperator` / `comboCaddy` perks), `shared/src/physics.test.ts` (`applyPassengerPhysics` determinism for `drifter` and `skydiver`), `shared/src/speedCameras.test.ts`, `shared/src/protocol.test.ts`, and `shared/src/binarySnapshot.test.ts`.
2. **Server tests:** Rewrite `server/src/game/passengers.test.ts` and `fares.test.ts` for all 6 new passenger mechanics + open availability; update `server/src/game/customers.test.ts`, `poaching.test.ts`, `shortcutTip.test.ts`, `simulation.test.ts`, and `server/src/http/shop.test.ts` (removing Rep-tier snapshot hiding and testing `smoothOperator` / `comboCaddy`).
3. **Client tests:** Update `passengerCopy.test.ts`, `presentation.test.ts`, `passengerEmblems.test.ts`, `colorblind.test.ts`, `passengerIntro.test.ts` (non-blocking first-pickup shout), `speech.test.ts`, and `speedCameras.test.ts`.
4. **Docs sync:** Update `docs/architecture/Game Rules.md`, `docs/architecture/Protocol.md`, `docs/gdd/Game Design Document.md`, and `docs/art/UI and VFX.md` in the implementation PR.
