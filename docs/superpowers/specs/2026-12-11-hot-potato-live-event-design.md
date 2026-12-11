# Hot Potato Live Event — Design Spec

Target worktree / branch: `.claude/worktrees/gameplay-pass2` (`feat/gameplay-pass2`).
Integrates directly into the London Live Events architecture (`shared/src/liveEvents.ts`, `server/src/game/liveEvents.ts`, `server/src/game/simulation.ts`, `server/src/game/poaching.ts`, `shared/src/protocol.ts`, `shared/src/binarySnapshot.ts`).

## Goal & Design Intent

Hot Potato is a **1-per-wave global `.io` tug-of-war event** open to every player in the lobby (no Street Rep gating). It turns the back half of a 3:00 wave into a chaotic, lobby-wide chase over an escalating cash jackpot—delivering the same peak Discord/TikTok energy as Museum Heist without colliding with Chaos Orbs or parcel superpowers.

- **PEGI-12 / Poki-safe theme:** An overstuffed, sparking **Confetti Briefcase** (or **Hot Bag**) that whistles hotter every time it changes cabs.
- **Zero tier lock:** Every cab in the 30–60 cab world sees the telegraph, sees the carrier's live beacon, and can poach or deliver the Hot Potato.
- **Mutual exclusion with Chaos Orbs:** Managed by `LiveEventDirector` alongside `royalWedding`, `diplomaticDelegation`, `redCarpet`, `westEndGala`, and `museumHeist` (respecting `LIVE_EVENT_CONFIG.orbStaggerGapSeconds` and private-party `liveEvents` setting).

---

## Registry & Schedule (`shared/src/liveEvents.ts`)

Extend the Live Event types and catalog:

```ts
export const LIVE_EVENT_KINDS = [
  "royalWedding",
  "diplomaticDelegation",
  "redCarpet",
  "westEndGala",
  "museumHeist",
  "hotPotato",
] as const;

export const CUSTOMER_ROLES = ["eventVip", "robber", "hotPotato"] as const;
export const FARE_ROLES = ["eventVip", "robber", "arrested", "hotPotato"] as const;
export type LiveEventCategory = "vipGathering" | "heist" | "hotPotato";
```

### Rebalanced `LIVE_EVENTS` Weights (Sum = 100)

| Kind                   | Category       | Weight | Title / Short                            | Landmarks                                                                                                |
| ---------------------- | -------------- | ------ | ---------------------------------------- | -------------------------------------------------------------------------------------------------------- |
| `royalWedding`         | `vipGathering` | 10     | Royal Wedding / `ROYAL WEDDING`          | `westminster-abbey`, `st-martin-in-the-fields`, `st-paul-s-church`                                       |
| `diplomaticDelegation` | `vipGathering` | 10     | Diplomatic Delegation / `VIP DELEGATION` | `london-waterloo`, `downing-street`, `palace-of-westminster`                                             |
| `redCarpet`            | `vipGathering` | 10     | Red Carpet Premiere / `RED CARPET`       | `leicester-square`, `bfi-imax`, `national-theatre`                                                       |
| `westEndGala`          | `vipGathering` | 10     | West End Gala / `WEST END GALA`          | `covent-garden-market`, `trafalgar-square`, `piccadilly-circus`                                          |
| `museumHeist`          | `heist`        | 30     | Museum Heist / `MUSEUM HEIST`            | `national-gallery`, `royal-academy`, `london-transport-museum`, `burlington-arcade`                      |
| `hotPotato`            | `hotPotato`    | 30     | Hot Potato / `HOT POTATO`                | `trafalgar-square`, `piccadilly-circus`, `leicester-square`, `parliament-square`, `covent-garden-market` |

- `LIVE_EVENTS.hotPotato`:
  - `id: "hotPotato"`
  - `category: "hotPotato"`
  - `title: "Hot Potato"`
  - `short: "HOT POTATO"`
  - `icon: "🔥"`
  - `color: "#ff5722"`
  - `weight: 30`
  - `landmarks: ["trafalgar-square", "piccadilly-circus", "leicester-square", "parliament-square", "covent-garden-market"]`
  - `calloutSub: "Grab the Hot Bag — every poach adds +£25 to the jackpot!"`

### `LIVE_EVENT_CONFIG` Additions

```ts
hotPotatoDurationSeconds: 40,
hotPotatoMinDistance: 600,
hotPotatoFareMultiplier: 2.5,
hotPotatoBaseBounty: 25,
hotPotatoPassBonus: 25,
hotPotatoMaxPasses: 8,
hotPotatoPassTimeTopUp: 5,
hotPotatoClosingFactor: 0.6,
hotPotatoPickupImmunitySeconds: 1,
hotPotatoCarrierShakedownMoney: 15,
hotPotatoCarrierShove: 14,
botHotPotatoDelaySeconds: 6,
```

---

## Event Lifecycle (`server/src/game/liveEvents.ts` & `simulation.ts`)

1. **Telegraph (`8 s`):**
   - `LiveEventDirector` rolls `"hotPotato"` using `pickLiveEventKind`.
   - Emits `{ kind: "liveEventStarted", event: "hotPotato", landmark }`.
   - Clients render a pulsing `#ff5722` sky beacon at the event landmark, pulsing minimap flame/bag marker, and HUD alert banner: `"🔥 HOT POTATO AT <LANDMARK> IN 8s"`.

2. **Active Kerb Window (`40 s`):**
   - Spawns **1** Hot Potato customer at a stop within `vipRadius` (`85 m`) of the event landmark (with fallback to nearest free stop), `role: "hotPotato"`, `passenger: "vip"` (or `"regular"` with `role: "hotPotato"`—note: `role: "hotPotato"` is the authoritative discriminator so it behaves cleanly even alongside the kerb rework).
   - Destination is chosen at least `hotPotatoMinDistance` (`600 m`) away from the spawn stop using the existing long-distance landmark picker pattern (`pickHeistEscapeLandmark` / filtered drop-offs).
   - On pickup, `Fare` opens with:
     - `role: "hotPotato"`
     - `bonus: LIVE_EVENT_CONFIG.hotPotatoBaseBounty` (`£25`)
     - `hotPotatoPasses: 0` (new field on `Fare` / `LiveEventState`, or tracked in `LiveEventDirector`)
   - **Carry Past Window End:** Once boarded, the Hot Potato fare stays active until it is **delivered**, **fails its fare timer**, or the **shift clock ends**—even if the `40 s` kerb pickup window expires. If nobody picks up the kerb customer before the `40 s` window ends, the unboarded customer despawns cleanly.

3. **Carrier Visibility & Wire Protocol (`shared/src/protocol.ts` & `shared/src/binarySnapshot.ts`):**
   - Extend `LiveEventView` (mirroring `fugitives?: FugitiveView[]`) with:
     ```ts
     export interface HotPotatoCarrierView {
       net: number;
       x: number;
       y: number;
       passes: number;
       jackpot: number;
     }
     ```
     and optional `hotPotato?: HotPotatoCarrierView` on `LiveEventView` / `LiveEventTuple` (binary flag `EVENT_HAS_HOT_POTATO = 4` in `binarySnapshot.ts`).
   - While any cab carries the `hotPotato` fare (active or queued), the server broadcasts `hotPotato` in `Snapshot.liveEvent` (even if the kerb window already transitioned off) so every cab in the world sees:
     - Live minimap target dot + pulsing ring on the carrier.
     - Roof emblem + floating `"🔥 £<jackpot>"` tag over the carrier cab.
   - `SelfState.fare.bonus` mirrors the current Hot Potato jackpot for the carrier (`baseBounty + passes * passBonus`, max `£225`).

---

## Poaching, Escalating Jackpot & Carrier Counterplay (`server/src/game/poaching.ts` & `simulation.ts`)

1. **Always Poachable (`isPoachable` / `ramPoaches`):**
   - Carrying `role === "hotPotato"` (active or queued) makes a cab **always poachable** (same privilege as `vip` or `crown`), using:
     - Closing speed factor: `LIVE_EVENT_CONFIG.hotPotatoClosingFactor` (`0.6×` of `POACH.minClosingSpeed`, i.e., `7.2 m/s`, or scaled chase/sideswipe thresholds).
     - Pickup immunity: `LIVE_EVENT_CONFIG.hotPotatoPickupImmunitySeconds` (`1 s`).
   - Standard protections still apply: Brolly Shield / Juggernaut / Tube Express / `3 s` drop-off approach shield / `6 s` victim cooldown (`POACH.victimCooldownSeconds`).

2. **Instant-Yoink Priority & Escalation:**
   - When a boost-ram (or Shockwave) poaches the Hot Potato fare:
     - If `cause === "ram"` and the attacker has shift time left:
       - If the attacker has an empty seat, Hot Potato transfers immediately (`instant: true`).
       - If the attacker already carries a non-VIP, non-Hot-Potato fare and has `< CAB_SEATS` total occupied seats, **Hot Potato swaps into the active seat** and pushes the old fare to `fareQueue` so the attacker can immediately drive the Hot Potato to its drop-off.
       - If all 3 seats are full, Hot Potato ejects `4 m` toward the attacker with `1.5 s` priority (existing ejection flow).
     - **Jackpot Escalation:**
       - `passes = min(hotPotatoMaxPasses, passes + 1)`
       - `jackpot = hotPotatoBaseBounty + passes * hotPotatoPassBonus` (starts at `£25`, scales up to `£225` at 8 passes).
       - `fare.bonus = jackpot`.
       - **Timer Top-Up:** `fare.timeLeft = min(fare.timeLimit, fare.timeLeft + LIVE_EVENT_CONFIG.hotPotatoPassTimeTopUp)` (`+5 s`), keeping multi-pass chases alive without stalling forever.
     - Broadcast a room-wide `GameEvent`:
       ```ts
       | {
           kind: "hotPotatoPassed";
           net: number;
           victim: number;
           passes: number;
           jackpot: number;
         }
       ```
       Client displays a loud HUD banner (`"🔥 <Attacker> YOINKED THE HOT POTATO! JACKPOT £<jackpot>!"`) and plays a rising siren/tick audio cue.

3. **Offensive Carrier Counterplay (Boost-Ram Shakedown):**
   - While a cab holds `hotPotato` in its active seat and lands a valid boost-ram against a rival cab (that does _not_ steal Hot Potato from them):
     - The carrier **keeps** Hot Potato.
     - Pays an empowered shakedown: `LIVE_EVENT_CONFIG.hotPotatoCarrierShakedownMoney` (`£15`) + `POACH.shakedownCoins` (`5` Cab Coins), full nitro refill, and applies `LIVE_EVENT_CONFIG.hotPotatoCarrierShove` (`14 m/s`) lateral shove to the hit rival.

4. **Drop-Off Settlement (`server/src/game/fares.ts`):**
   - `baseFare(distance) * LIVE_EVENT_CONFIG.hotPotatoFareMultiplier * pooledBonus + fare.tips + jackpot`
   - Plus standard `event: "hotPotato"` and `role: "hotPotato"` metadata on the `dropoff` event so `resultsCard` / `presentation` labels the bonus row `"Hot Potato Jackpot"`.

---

## Bots, Client UI/VFX & Speech

- **Bots (`server/src/game/bots.ts`):**
  - After `botHotPotatoDelaySeconds` (`6 s`), idle bots within `botPullRadius` (`420 m`) prioritize the unboarded Hot Potato customer (`0.35×` distance weight) or chase the Hot Potato carrier if within `100 m` and poach-ready.
- **Client Visuals (`worldView.ts`, `minimap.ts`, `hud.ts`, `callouts.ts`):**
  - Unboarded Hot Potato kerb customer gets an orange-red `#ff5722` pulsing ring + flame/bag badge.
  - Carrier cab gets a spinning flame-bag roof emblem (`passengerEmblems.ts` / `worldView.ts`), live countdown spark particles scaling with `passes`, and a live `HOT POTATO · £<jackpot>` fare readout.
  - Minimap draws a pulsing `#ff5722` ring around the landmark (telegraph/active kerb) or moving carrier.
- **Speech Lines (`client/src/game/speech.ts`):**
  - Hail/board/poach/thanks quips for Hot Potato (`"HOT POTATO! Don't drop the confetti briefcase!"`, `"Pass the bag or bank it!"`, `"BOING! +£25 on the jackpot!"`).

---

## Verification Plan

- **`server/src/game/liveEvents.test.ts`:** `pickLiveEventKind` weights sum to 100; Hot Potato telegraph → active kerb spawn (`>= 600 m` destination); active fare persists past 40 s window end; clearing on drop-off or failure.
- **`server/src/game/poaching.test.ts`:** `0.6×` closing speed & `1 s` pickup immunity; pass count escalation (`+£25` up to 8 passes = `£225`), `+5 s` capped timer top-up, active-seat swap on multi-seat cab, and empowered carrier shakedown (`£15` + `14 m/s` shove).
- **`server/src/game/fares.test.ts`:** `2.5×` fare multiplier + pooled multipliers + `jackpot` bonus row.
- **`shared/src/protocol.test.ts` & `shared/src/binarySnapshot.test.ts`:** Round-trip encode/decode of `LiveEventView.hotPotato` and `hotPotatoPassed` event.
