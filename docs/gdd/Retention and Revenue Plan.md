---
title: Retention and Revenue Plan ($100k–$150k Roadmap)
tags:
  - gdd
  - retention
  - monetization
  - backlog
  - plan
aliases:
  - 100k Plan
  - Retention Backlog
  - Monetization Plan
status: active
updated: 2026-12-10
---

# Retention & Revenue Plan ($100k–$150k Roadmap)

> [!important] Purpose of this document
> Pre-release engineering, gameplay, economy, and distribution backlog designed to lift **Click-to-Play (C2P)**, **average session playtime**, **Day-1 / Day-7 retention**, and **monetization** to reach **$100,000–$150,000+ USD net**. Every task below (`R0-01` through `R4-04`) is scoped so an AI coding agent or engineer can pick it up, verify the exact files, implement it safely, run tests, and tick it off.

Related source-of-truth notes: [[Game Design Document]], [[Game Rules]], [[Improvement Loop]], [[Poki]], [[Launch Plan]], [[Distribution Platforms]], [[Chromebook Performance]], [[Performance Report]], [[Instant Load]], [[Advertising]].

---

## 1. Executive Summary & KPI Target Gates

Web portals ([[Poki]], [[Distribution Platforms]]) and PC storefronts (Steam) reward multiplicative funnel health:
$$\text{Net Revenue} \propto \text{C2P Conversion} \times \text{Avg Playtime} \times \text{D1/D7 Retention} \times \text{ARPDAU}$$

A **2×** improvement across load rate, playtime, and retention unlocks **homepage/category featuring**, which drives **10×–100× organic traffic** at $0 user-acquisition cost.

### Target KPI Gates (Player Fit / Web Fit / Scaling)

| Metric                     | Danger Zone ($0–$20k)                                                          | Solid ($40k–$100k)      | $150k+ Trajectory                          | Where Measured                               |
| -------------------------- | ------------------------------------------------------------------------------ | ----------------------- | ------------------------------------------ | -------------------------------------------- |
| **Click-to-Play (C2P)**    | `< 65%` (`> 10s` load)                                                         | `75%–82%` (`5–7s` load) | **`> 85%` (`< 4s` cold load to movement)** | Poki Web Fit + `client_metrics` `FirstDrive` |
| **Avg Session Playtime**   | `< 8 min` _(Poki Player Fit floor is `> 3 min` avg & `≥ 25%` plays `> 3 min`)_ | `11–15 min`             | **`16–22+ min`**                           | Poki Player Fit + `shift_metrics`            |
| **Day 1 Retention**        | `< 12%`                                                                        | `16%–22%`               | **`25%+`**                                 | Server owner session telemetry (`R3-03`)     |
| **Rewarded Ads / Session** | `< 0.4`                                                                        | `0.8–1.2`               | **`1.5–2.2+`**                             | Wallet ledger + `R3-03` telemetry            |

### Codebase Audit Snapshot (`2026-12-10` · `5250af27`)

| Business Criterion             | Score      | Verified Reality in Code                                                                                                                                                                                                       | Key Gap / Next Task                                                                                                                                |
| ------------------------------ | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Core Loop & Arcade Feel**    | `9.0 / 10` | 3:00 3-act `.io` waves, 5 Chaos Orbs, 2-tier drift mini-turbo, 7 rank-unlocked passenger types, 11+ perked cabs, Westminster 3D podium, 45 s Rookie Intro, `WORLD_BOT_FILL = 30` / `MAX_PLAYERS_PER_WORLD = 60` (`R0-10` done) | Speed cameras & drop-off postcards (`R1-07`)                                                                                                       |
| **Cold Load & C2P (<4–5 s)**   | `7.5 / 10` | Dedicated cropped `london-westminster` `.twcity.br` (`4.15–5.91 MB`), gzipped starter packs bundled into Poki zip, off-district landmark & solo traffic GLBs deferred (`R0-09` done)                                           | Pack/obfuscate Poly Pro `.glb` models (license + HTTP waterfall) and verify `< 4 s` C2P on Poki Inspector                                          |
| **Chromebook / Low-End Reach** | `7.0 / 10` | `selectQuality()` detects `CrOS`, software renderers, low-end integrated GPUs, and `<= 4 GB` / `<= 2`-core laptops + runtime `FpsGuardrail` (`p95 > 28 ms` for 5 s, `R0-01` done)                                              | Deeper Chromebook/GPU perf pass (`low` `507k–552k` tris → `<= 400k`, `BatchedMesh` spatial split, indexed `pointInPolygon`) & mid-range phone pass |
| **D1 / D7 Retention Meta**     | `6.0 / 10` | Daily Wheel (`wheel.ts`), Daily/Weekly Challenges, 7-day Streak, Rush Pass, Hot Shift, 1 city (`london`)                                                                                                                       | City #2 (`R2-04`)                                                                                                                                  |
| **Monetization & Channels**    | `7.0 / 10` | 4 Poki RV placements including Podium Boost (`R1-04`) + midgames (`poki.ts`, `adBreak.ts`), `0` coins on Solo                                                                                                                  | 5th RV placement (bonus daily challenge/reroll), Poki launch (`R4-01`), then non-Poki fallback (`R4-02`) / post-validation non-AI Steam (`R4-03`)  |
| **Telemetry & Unit Economics** | `7.5 / 10` | `npm run metrics` tracks session duration, `firstDrive` by quality, Rookie→Live, D1/D7 & RV conversions (`R3-03` done); `STORAGE_MODE=lean`, binary snapshots, and Poki-CDN bundled packs shipped                              | Deterministic client traffic (`R3-01`) & Cloudflare R2 CDN (`R3-02`) before 5,000+ CCU                                                             |

### How Agents Should Work This Backlog

1. **Pick one unchecked `- [ ]` task ID** in priority order (`R0` → `R1` → `R2` → `R3` → `R4`), respecting any listed **Dependencies**.
2. **Read the listed target files first**, plus any relevant tests and `[[Game Rules]]` sections.
3. **Implement only within scope** and respect the task's **Guardrails / Anti-Goals** (keep `[[Game Design Document#Anti-goals]]`: no pay-to-win stats on real-money purchases, server stays authoritative, shared `shared/src/` constants and zod schemas stay synchronized).
4. **Update source-of-truth docs in the same change** whenever numeric constants, rules, or platform hooks change (`[[Game Rules]]`, `[[Game Design Document]]`, `[[Poki]]`, `[[Launch Plan]]`).
5. **Run verification** from the repo root:
   - `npm run test:related -- <changed files>` (or `npm test`)
   - `npm run typecheck`
   - `npm run lint`
   - Or `npm run remote:gate` per `CLAUDE.md`.
6. **Tick `- [x]`** in both the **Master Progress Tracker** and the task's detail block, and append a row to the **Completion Log** at the bottom with the commit SHA and measured before/after metrics.

---

## 2. Master Progress Tracker

| ID      | Phase               | Task                                                                                   | Primary Metric Impact          | Effort | Deps                      | Status                |
| ------- | ------------------- | -------------------------------------------------------------------------------------- | ------------------------------ | ------ | ------------------------- | --------------------- |
| `R0-01` | P0 · Pre-Player-Fit | Fix Chromebook & Low-End Desktop Quality Detection                                     | C2P, FPS on Chromebooks        | `S`    | —                         | [x] done (`7ea790d2`) |
| `R0-02` | P0 · Pre-Player-Fit | Instant-Drop Compact First Shift (<4s Cold Load & 4× Rival Density)                    | C2P, Shift-1 density           | `M`    | `R0-01`                   | [x] done (`79f3eada`) |
| `R0-03` | P0 · Pre-Player-Fit | Scripted First 25 Seconds ("Golden First Fare") & Shift-1 Rookie Shield                | Shift-1→2 replay rate          | `M`    | `R0-02`                   | [x] done (`79f3eada`) |
| `R0-04` | P0 · Pre-Player-Fit | Overhaul Mobile Touch Controls & Forgiving Drift-Stop                                  | Mobile session length          | `M`    | —                         | [x] done (`40bdf0be`) |
| `R0-05` | P0 · Pre-Player-Fit | Fix Double-Lock Bait-and-Switch Bug & Early Cab Unlock Pacing                          | RV trust, Shift-2 unlock       | `S`    | —                         | [x] done (`57b7e2a4`) |
| `R0-06` | P0 · Pre-Player-Fit | Declutter Home Showroom & Results Card + Fix Stale Launch Docs                         | UX clarity, RV CTR             | `S`    | `R0-05`                   | [x] done (`a002fa50`) |
| `R0-07` | P0 · Pre-Player-Fit | Replace Distance Colours with Passenger-Type Colours                                   | Readability, smaller wire      | `S`    | —                         | [x] done              |
| `R0-08` | P0 · Pre-Player-Fit | Progressive Passenger Type Unlocks by Rank + Rank-Up Intro Spotlight                   | Onboarding, rank motivation    | `M`    | `R0-07`                   | [x] done              |
| `R0-09` | P0 · Pre-Player-Fit | Bake True Compact `london-westminster` Pack & Trim Cold-Load Assets                    | C2P (`<4–5 s` cold load)       | `M`    | `R0-02`                   | [x] done (`31546d47`) |
| `R0-10` | P0 · Pre-Player-Fit | Fix 11 Failing Render/Chatter Tests on `main` & Tune Public Bot Density                | Visual stability, `.io` pace   | `S`    | —                         | [x] done (`39ae8697`) |
| `R1-01` | P1 · Core Addiction | Drift Mini-Turbo (2-Tier Arcade Boost on Drift Release)                                | Driving feel, playtime         | `M`    | —                         | [x] done              |
| `R1-02` | P1 · Core Addiction | Signature Passive Abilities on Every Unlockable Cab                                    | Cab chase, Test Drive RV       | `M`    | `R0-05`                   | [x] done (`6d6dbe17`) |
| `R1-03` | P1 · Core Addiction | Synchronized 3:00 .io Waves (`<=15 s` Join), Rebalanced Clocks, Streaks & 3-Act Shifts | Fair .io rank, tension, eCPM   | `L`    | —                         | [x] done (`90e23e8c`) |
| `R1-04` | P1 · Core Addiction | Podium High-Intent Rewarded Boost ("Next Round 2× Coins + Superpower" / Solo Overtime) | RV/session (+40–80%)           | `M`    | `R1-03`                   | [x] done (`a9ebada7`) |
| `R1-05` | P1 · Core Addiction | Cut Tuning Sidegrades (Keep Garage Purely Visual)                                      | Coin sink satisfaction         | `S`    | —                         | [x] cut               |
| `R1-06` | P1 · Core Addiction | Top-3 3D Podium Between Synchronized Waves                                             | Cosmetic sink, RV CTR, replay  | `M`    | `R1-03`                   | [x] done              |
| `R1-07` | P1 · Core Addiction | London Speed Cameras ("Photo Radar") & Landmark Drop-Off Postcards                     | Clippability, charm            | `S`    | `R1-06`                   | [x] done              |
| `R1-08` | P1 · Core Addiction | Quake-Style Landmark Chaos Orbs (Server-Wide Events)                                   | .io convergence, chaos, replay | `M`    | `R1-03`                   | [x] done (`91167d1e`) |
| `R2-01` | P2 · D1–D30 Meta    | 7-Day Login Streak Calendar                                                            | D1 & D7 retention              | `M`    | —                         | [x] done              |
| `R2-02` | P2 · D1–D30 Meta    | 30-Tier Seasonal Track ("London Rush Pass")                                            | D7–D30 retention, IAP          | `L`    | `R0-05`                   | [x] done              |
| `R2-03` | P2 · D1–D30 Meta    | Daily Seeded "Hot Shift" Mode                                                          | Daily habit, D7 retention      | `M`    | —                         | [x] done              |
| `R2-04` | P2 · Post-Release   | City #2 (Month +1) — New York (High-Speed Grid & Billboard Chaos)                      | Poki Re-Feature #1, US eCPM    | `L`    | `R4-01`                   | [ ] todo              |
| `R2-05` | P2 · Post-Release   | City #3 (Month +2) — Rio de Janeiro (Tropical Beach Stunt Playground)                  | Poki Re-Feature #2, LatAm/BR   | `L`    | `R2-04`                   | [ ] todo              |
| `R3-01` | P3 · Scale & Margin | Deterministic Client Traffic + Delta-Only Knocked Snapshots                            | −50–65% WS bandwidth           | `L`    | —                         | [ ] todo              |
| `R3-02` | P3 · Scale & Margin | Zero-Egress CDN & Low-Egress Game Server Deployment                                    | Gross-to-net margin            | `M`    | —                         | [ ] todo              |
| `R3-03` | P3 · Scale & Margin | Funnel & Monetization Telemetry Dashboard (`npm run metrics`)                          | Measurability                  | `S`    | —                         | [x] done (`7ea790d2`) |
| `R4-01` | P4 · Distribution   | Poki Player Fit & Web Fit Execution + Contract Guardrails                              | $75k–$150k+ web track          | `M`    | `R0-*`, `R1-*`            | [ ] todo              |
| `R4-02` | P4 · Distribution   | Non-Poki Web Portal Fallback Stack + Discord Activities IAP                            | Diversified web + IAP          | `L`    | `R4-01`                   | [ ] todo              |
| `R4-03` | P4 · Distribution   | Steam PC Release (_Taxiworld: Street Rush_, $9.99–$12.99)                              | $65k–$100k PC track            | `L`    | `R2-02`, `R2-04`, `R2-05` | [ ] todo              |
| `R4-04` | P4 · Distribution   | Strategic Freeze on Advertiser Portal (`portal/`) Until 50k+ DAU                       | Focus & ROI discipline         | `S`    | —                         | [ ] todo              |

---

## 3. Phase 0 (`R0-*`) — Pre-Player-Fit Critical Funnel & Bug Fixes

> [!warning] Ship Gate
> Complete **all `R0-*` items** before uploading a build to Poki for Player Fit or any external playtest. Today's build drops 40–60% of cold-start and Chromebook/mobile visitors before they experience the core loop.

### - [x] **R0-01 · Fix Chromebook & Low-End Desktop Quality Detection** (`7ea790d2`)

- **Problem (Evidence):**
  - `selectQuality(device)` in `client/src/render/quality.ts` routes every `!device.coarsePointer` device unconditionally to `PROFILES.desktop` (19 MB pack, 2048px shadow map, 4× MSAA + 13-pass bloom, `maxPixelRatio: 1.75`, `anisotropy: 16`).
  - `[[Chromebook Performance]]` measured **14.2–25.4s** cold load to reveal and **9.8–13 callbacks/s** (`p95` 116–150 ms) under 6× CPU throttling because Chromebooks have trackpads (`coarsePointer === false`).
- **Target Files:**
  - `client/src/render/quality.ts`
  - `client/src/render/stage.ts` / `client/src/play/levelScene.ts` (for runtime frame-time auto-downgrade)
  - `client/src/render/quality.test.ts` (create if absent)
- **Exact Changes:**
  1. Extend `DeviceTraits` in `client/src/render/quality.ts` to capture `cores`, `memoryGb`, `userAgent` (detect `CrOS` / ChromeOS), and optional `renderer` string via WebGL `WEBGL_debug_renderer_info` (`UNMASKED_RENDERER_WEBGL`, catching `SwiftShader`, `llvmpipe`, Intel `UHD 600` / `HD 500` / `Celeron`, or software rasterizers).
  2. Update `selectQuality()`:
     - ChromeOS (`CrOS`), software renderers, or non-coarse devices with `cores <= 4` or `memoryGb <= 4` select `PROFILES.low` or `PROFILES.phone` (specifically `low` when `cores <= 2` or `memoryGb <= 4` or software renderer; `phone` for mid-tier integrated laptops).
     - Disable `antialias` on `low` (already `false`), and evaluate `phone` with `antialias: false` when `devicePixelRatio >= 2`.
  3. Add a lightweight runtime **adaptive FPS guardrail**: if rolling `p95` frame interval exceeds `28 ms` for 5 consecutive seconds during driving, automatically step down DPR (`adaptiveDpr`) and disable bloom/shadows without reloading the match.
- **Guardrails:**
  - Preserve deterministic `PROFILES` names (`desktop`, `phone`, `low`) so `.twcity` pack requests (`shared/src/cityPack.ts`) stay valid.
  - High-end desktop GPUs (`!coarsePointer` with `cores > 4` and hardware GPU) must still resolve to `PROFILES.desktop`.
- **Verification:**
  - Add unit tests in `client/src/render/quality.test.ts` covering Chromebook (`CrOS`, 2 cores, 4 GB, trackpad), budget Windows laptop (4 cores, 4 GB), desktop GPU, iOS/Android phone, and weak phone.
  - Run `npm run test:related -- client/src/render/quality.ts`, `npm run typecheck`, `npm run lint`.

---

### - [x] **R0-02 · Instant-Drop Compact First Shift (<4s Cold Load & 4× Rival Density)** (`79f3eada`)

- **Problem (Evidence):**
  - Full `london` `.twcity.br` packs are **19 MB** (`desktop`), **15 MB** (`phone`), **13 MB** (`low`), plus 23 MB in `client/public/` and 8 MB audio (`client/src/audio/`).
  - Public `london` is `2215 × 1668 m` (**3.7 km²**) with `WORLD_BOT_FILL = 20` (`shared/src/constants.ts`) — ~1 cab per 185,000 m² (~400 m average spacing), starving early shifts of `.io` competition.
  - Meanwhile `london-westminster` `.twcity.br` is already baked at **2.6–3.3 MB** (**~6× smaller** and **~4× denser** with Big Ben, Parliament, and the London Eye!).
  - New players (`client/src/main.ts`) also land on the 9-button garage showroom before driving a single metre.
- **Target Files:**
  - `client/src/main.ts`
  - `client/src/play/preloader.ts`
  - `client/src/play/match.ts`
  - `shared/src/constants.ts`
  - `server/src/game/world.ts`, `server/src/game/lobby.ts`
- **Exact Changes:**
  1. **Compact Starter World / Public District Support:** Allow public worlds on `london-westminster` (or an iconic ~1.1×1.1 km Westminster+Soho starter cut `≤ 4 MB .br`) for Shift #1 / fast-entry worlds, while background-prefetching full `london` + extra car GLBs in `preloader.ts` during gameplay so Shift #2+ can seamlessly enter full London (or keep compact high-density public arenas rotating).
  2. **Zero-Friction First-Ever Entry:** On a brand-new visitor (`!loadSession()` and no `party` invite route), skip the multi-tab showroom wait or auto-launch directly into Shift 1 (with an immediate 1-tap full-bleed `DRIVE` overlay only if browser audio/gesture requires it; on Poki, `gameplayStart` begins on first movement).
  3. **Area-Scaled Bot Density:** Ensure `WORLD_BOT_FILL` (e.g., 16–20 cabs inside `london-westminster` or 28–32 cabs in full `london`) keeps nearest-rival spacing around `100–150 m` so contested pickups happen every ~15–20 seconds.
- **Guardrails:**
  - Respect `CLAUDE.md` pitfall: do not pin exact prop counts or break `school.json` placement rules.
  - Ensure `Match` and `LevelScene` disposal cleanly release the starter pack if transitioning to full `london` on Shift 2.
  - Keep Poki's `"no preroll ad before first gameplayStart"` rule intact (`[[Poki]]`).
- **Verification:**
  - Measure cold-start `FirstDrive` timing under 25 Mbit/s throttle (target `≤ 4.0–5.0 s`).
  - Run server lobby/world tests (`npm run test:related -- server/src/game/lobby.ts server/src/game/world.ts client/src/main.ts`) + `npm run typecheck`.

> [!note] Split Status (`79f3eada` → `R0-09` / `R0-10`)
> Commit `79f3eada` shipped the instant-drop 45 s client-local Rookie Intro & 90 s Solo Practice runner on `london-westminster` with background `london` prefetching. However, `levelDataId("london-westminster")` still aliases to the full **13–19 MB** `"london"` `.twcity.br` pack and `library.ts` still eagerly fetches all shared GLBs; finishing the cold-load byte reduction and public-room `WORLD_BOT_FILL` tuning is tracked in **`R0-09`** and **`R0-10`** below.

---

### - [x] **R0-03 · Scripted First 25 Seconds ("Golden First Fare") & Shift-1 Rookie Shield** (`79f3eada`)

- **Problem (Evidence):**
  - New players spawn at a random road point (`server/src/game/simulation.ts`), may miss the nearest customer behind/beside them, don't immediately intuit brake-in-ring vs. driving through, and can be poached by bots on Shift 1 before earning £1.
- **Target Files:**
  - `server/src/game/simulation.ts`
  - `server/src/game/customers.ts`
  - `server/src/game/bots.ts`
  - `server/src/game/poaching.ts`
  - `shared/src/protocol.ts`
  - `client/src/ui/hud.ts`, `client/src/play/match.ts`
- **Exact Changes:**
  1. Detect Shift 1 on the server (e.g., `progress.shifts === 0` or `isFirstShift` flag passed via owner loadouts).
  2. At Shift 1 join: spawn a guaranteed **highlighted starter customer** `30–45 m` directly ahead along the cab's initial spawn road heading, paired with a short (`180–280 m`) iconic landmark destination (e.g., Big Ben or London Eye) and generous timer.
  3. Add **Shift-1 Rookie Poach Immunity**: bots never target/poach a player on Shift 1 (`bots.ts` / `poaching.ts`), and fresh-pickup immunity on Shift 1 is extended (e.g., `8 s` instead of `3 s`).
  4. On client (`hud.ts` / `match.ts`), show at most **one** non-blocking contextual diegetic callout per step during Fare #1 only:
     - Approaching starter customer: `"SLOW DOWN IN RING TO PICK UP"`
     - Carrying Fare #1 (before first nitro burn): `"HOLD SHIFT / NITRO FOR SPEED"` (or touch label)
     - Within 60 m of destination: `"BRAKE IN THE RING TO DROP OFF!"`
     - Dismiss permanently once Fare #1 completes.
- **Guardrails:**
  - Respect `[[Game Design Document#Anti-goals]]`: **no forced modal tutorial or input lock** — the player drives freely at 0.0s.
  - Bots and veteran players (Shift 2+) stay under standard rules.
- **Verification:**
  - Server unit tests verifying Shift-1 straight-ahead customer spawn and bot-poach protection.
  - Client test verifying Shift-1 prompt transitions and permanent dismissal after first drop-off.

---

### - [x] **R0-04 · Overhaul Mobile Touch Controls & Forgiving Drift-Stop** (`40bdf0be`)

- **Problem (Evidence):**
  - `client/src/input/touchPad.ts` (`joystickAxes`, lines 30–43) maps a single floating left-thumb joystick to **both** steering (`-sx`) and throttle/reverse (`-sy`). Steering hard left/right unintentionally cuts throttle or reverses.
  - `client/src/ui/touchControls.ts` (lines 63–69) displays a hard-blocking `"Rotate your phone · Taxiworld plays in landscape"` overlay on portrait phones.
  - `STOPPED_SPEED = 4.5 m/s` (`shared/src/constants.ts`) feels punishing on touch screens where braking precisely inside a ring is harder than on keyboard.
- **Target Files:**
  - `client/src/input/touchPad.ts`
  - `client/src/ui/touchControls.ts`
  - `client/src/game/menuContext.ts` (control settings toggle)
  - `client/src/styles.css`
  - `shared/src/constants.ts`, `server/src/game/simulation.ts`
- **Exact Changes:**
  1. Implement **Arcade Touch Layout (new default on mobile/tablet)**:
     - **Auto-Accelerate** is ON while driving (unless Brake/Reverse is held).
     - **Left thumb:** Clean Left / Right steering buttons (or horizontal-only thumb steer rail — zero vertical throttle axis interference).
     - **Right thumb:** `BRAKE / REV`, `DRIFT`, `NITRO`, and `ITEM` in an ergonomic thumb arc.
     - Keep `"Floating Stick"` selectable in the Pause/Settings menu (`menuContext.ts`) for players who prefer manual stick throttle.
  2. **Forgiving Arcade Drift-Stop:** In `server/src/game/simulation.ts` pickup & drop-off checks (and client prediction/HUD feedback), allow pickup/drop-off when speed `< 7.5 m/s` if `handbrake` (drift) is held inside the ring, snapping the cab cleanly to a heroic screech-stop on delivery.
  3. **Portrait Handling:** Audit `rotateOverlay` for phones — either support a responsive portrait HUD layout (camera FOV adjusted, touch controls docked cleanly in lower third) OR make the rotate prompt dismissible if the user's iframe/browser locks orientation (common in mobile webviews and Poki portrait embeds).
- **Guardrails:**
  - Server remains authoritative; `DriveInput` schema (`shared/src/protocol.ts`) stays unchanged (client `TouchPad.poll()` outputs standard `throttle`, `steer`, `handbrake`, `nitroHeld`).
- **Verification:**
  - Update `client/src/input/touchPad.test.ts` to test auto-accelerate, brake-to-reverse override, pure horizontal steer, and stick fallback mode.
  - Add server test in `server/src/game/` confirming drift-stop pickup/drop-off threshold at `4.5–7.5 m/s` with `handbrake: true` vs `false`.

---

### - [x] **R0-05 · Fix Double-Lock Bait-and-Switch Bug & Early Cab Unlock Pacing** (`57b7e2a4`)

- **Problem (Evidence):**
  - `doubleCoinsGoalLabel()` in `client/src/game/nextCab.ts` checks only `nextCab(balance, owned)` (price vs. balance) and prints `"Double coins (+N) · Unlocks Dawn Float!"` without checking `unlockStatus()` from `shared/src/progression.ts`.
  - Meanwhile `ITEM_UNLOCKS` in `shared/src/progression.ts` locks `float` behind `tier(2)` (`250 Rep`), and `server/src/http/shop.ts` (`POST /api/shop/buy`) returns `403 Locked: Tier 2 · Cruiser`. A Shift-1 player who watches a 30s rewarded ad to reach 400 coins is **still blocked from buying the cab they were promised**, destroying ad trust.
  - Additionally, `Dawn Float` (`400` coins) takes 3–5 shifts to afford, missing an early dopamine unlock on Shift 2.
- **Target Files:**
  - `shared/src/progression.ts`
  - `shared/src/roster.ts`
  - `client/src/game/nextCab.ts`
  - `client/src/ui/resultsCard.ts`
  - `server/src/http/shop.ts`
- **Exact Changes:**
  1. Remove Street Rep `tier(...)` gates from **unlockable Cabs** in `shared/src/progression.ts` (`float`, `tuktuk`, `cabrio`, `icecream`, `ecar`, `pickup`, `limo`) so Cabs are unlocked directly with Cab Coins (or keep at most 1–2 prestige milestone cars clearly badged, never advertised prematurely). Keep Street Rep tiers & skill milestones gating **prestige wraps, chameleon/chrome finishes, widebody kits, underglows, and spoilers**.
  2. Update `nextCab()` and `doubleCoinsGoalLabel()` in `client/src/game/nextCab.ts` to accept `progress` and filter through `unlockStatus(car, progress, owned).unlocked` so the Results Card **never** promises `"Unlocks <Item>!"` unless buying it will actually succeed immediately.
  3. Adjust starter-progression cab prices in `shared/src/roster.ts` so the first paid cab (`float`) costs **`240` Cab Coins** (achievable right after Shift 2 with `firstShiftBonus: 100` + Double Coins or shift payout), followed by a smooth curve (`240 → 400 → 550 → 700 → 850 → 1000 → 1200`).
- **Guardrails:**
  - Keep `shared/src/roster.test.ts` performance-index balance invariants passing.
  - Update `[[Game Rules#Wallet]]` / `[[Poki#Rewarded placements]]` if price tables are documented there.
- **Verification:**
  - Update/add unit tests in `shared/src/progression.test.ts`, `client/src/game/nextCab.test.ts`, `server/src/http/shop.test.ts` verifying every cab advertised by `doubleCoinsGoalLabel` can actually be purchased via `/api/shop/buy`.

---

### - [x] **R0-06 · Declutter Home Showroom & Results Card + Fix Stale Launch Docs** (`a002fa50`)

- **Problem (Evidence):**
  - `HOME_ENTRIES` in `client/src/game/garageMenu.ts` presents **9 top-level menu buttons** (`drive`, `friends`, `school`, `cabs`, `customise`, `persona`, `challenges`, `passport`, `leaderboard`), plus perks, name input, and tools — overwhelming casual portal players.
  - `resultsView()` in `client/src/ui/resultsCard.ts` stacks 10+ sections including **2 competing orange `.btn-reward` buttons** (`Double coins` + `Free test drive`) on small 720p/mobile viewports.
  - Stale documentation drift: `docs/distribution/Distribution Platforms.md` line 42 still says `"Our first shift is 210 s (next shifts 180 s)"`, and `docs/gdd/Game Design Document.md` still mentions `210 s / 180 s`, whereas `shared/src/constants.ts` enforces `FIRST_SHIFT_SECONDS = 90` and `NEXT_SHIFT_SECONDS = 90`.
- **Target Files:**
  - `client/src/game/garageMenu.ts`, `client/src/ui/garage.ts`, `client/src/ui/garageLabels.ts`, `client/src/ui/garage.css`
  - `client/src/ui/resultsCard.ts`, `client/src/styles.css`
  - `docs/gdd/Game Design Document.md`, `docs/distribution/Distribution Platforms.md`
- **Exact Changes:**
  1. Collapse Home menu into **4 clean top-level hubs** (`DRIVE`, `GARAGE` [subtabs: Cabs, Customise, Driver Persona], `PLAY WITH FRIENDS`, `REWARDS & GOALS` [Daily Wheel, Challenges, Passport, Leaderboard, Driving School]) with small notification dots whenever a free spin, completed challenge, or affordable cab is waiting.
  2. Redesign `resultsView()` layout so everything fits cleanly above the fold at `1280×720` and `844×390` mobile landscape:
     - Hero Licence Grade + Score + **Near-Miss callout** (`"Only £24 away from Grade A!"` or `"NEW BEST!"`).
     - Single closest Goal/Unlock progress bar (`Next Cab` or `Next Tier`).
     - Primary **`NEXT SHIFT`** CTA + **at most 1** high-intent Rewarded CTA (show `Double Coins` when doubling unlocks a cab or `payout.total >= 30`; otherwise offer `Free Test Drive`).
  3. Update `docs/gdd/Game Design Document.md` and `docs/distribution/Distribution Platforms.md` to reflect `90 s` shifts + `+12 / +6 / +2 s` bonuses (`[[Game Rules#Shifts]]`).
- **Guardrails:**
  - Preserve full keyboard/gamepad navigation (`ArrowUp/Down/Left/Right`, `Enter`, `Esc`) and accessibility attributes in `garage.ts` and `resultsCard.ts`.
  - Keep Poki's rule that the primary continue action is equal to or larger than any `.btn-reward` button (`[[Poki#Rewarded placements]]`).
- **Verification:**
  - Run `client/src/game/garageMenu.test.ts` and `client/src/ui/resultsCard.test.ts`.
  - Capture/inspect 1280×720 and 844×390 screenshots via `npm run remote:capture` or local browser check.

---

### - [x] **R0-07 · Replace Distance Colours with Passenger-Type Colours**

- **Problem (Evidence):**
  - Previously, kerbside customers used a 5-step distance colour (`CUSTOMER_TIERS`: `red` short → `green` long) layered on top of a floating passenger-type emblem and passport badge, forcing players at 60+ mph to decode multiple conflicting visual cues (`red` felt like danger/rush rather than "short trip").
- **Implemented Changes (`2dc9b6de`):**
  1. Removed `CUSTOMER_TIERS`, `CustomerColor`, `CUSTOMER_COLORS` (`shared/src/constants.ts`), `CustomerView.color` and the wire `color` field in `CustomerTuple` (`shared/src/protocol.ts`), plus `tierColor` / `tripColor` / `Customer.color` (`server/src/game/customers.ts`).
  2. Mapped kerb ring, floating pin, minimap dot, boarding rider tint, and HUD objective colour directly to `PASSENGER_HEX[passenger]` in `client/src/render/models/people.ts` (`regular: #22c55e`, `impatient: #ff3b30`, `thrill: #ff7a1a`, `nervous: #38bdf8`, `group: #a855f7`, `tourist: #14b8a6`, `vip: #ffd60a`).
  3. Updated `client/src/ui/howToPlay.ts` and synced `[[Game Rules]]`, `[[Protocol]]`, `[[Client]]`, and `[[Game Design Document]]`.
- **Verification:**
  - `npm run typecheck`, ESLint & Prettier across all 25 touched files, and 378 targeted Vitest tests (`shared` 65, `client` 116, `server` 197) passed before squash-merging to `main`.

---

### - [x] **R0-08 · Progressive Passenger Type Unlocks by Rank + Rank-Up Intro Spotlight**

- **Problem (Evidence):**
  - Exposing all 7 passenger archetypes (`regular`, `impatient`, `vip`, `thrill`, `tourist`, `group`, `nervous`) on Shift 1 overloads casual portal players, while Street Rep rank-ups (`GARAGE_TIERS` in `shared/src/progression.ts`) currently unlock only shop cosmetics rather than exciting new street gameplay variety.
- **Rank-to-Passenger Unlock Schedule** (aligned with `GARAGE_TIERS` in `shared/src/progression.ts`):
  - **Tier 1 (`T1 · Rookie`, `0 Rep`):** `regular` (Green), `impatient` (_In a Hurry_, Red — short timer, 2.5× pay), `vip` (_VIP_, Gold — double fare, poachable) — 3 instantly intuitive core types.
  - **Tier 2 (`T2 · Cruiser`, `250 Rep`):** Unlocks **`thrill` (_Thrill-Seeker_, Orange)** — 2× style tips.
  - **Tier 3 (`T3 · Tuner`, `800 Rep`):** Unlocks **`tourist` (_Tourist_, Teal)** — sightseeing landmark tips.
  - **Tier 4 (`T4 · Outlaw`, `2000 Rep`):** Unlocks **`group` (_Group_, Purple)** — multi-stop chain fares.
  - **Tier 5 (`T5 · Most Wanted`, `4500 Rep`):** Unlocks **`nervous` (_Nervous_, Sky Blue)** — smooth-ride calm bonus, no stunt tips.
- **Target Files:**
  - `shared/src/passengers.ts`, `shared/src/progression.ts`
  - `server/src/game/customers.ts`, `server/src/game/simulation.ts`, `server/src/game/snapshots.ts`
  - `client/src/ui/resultsCard.ts`, `client/src/ui/passengerIntro.ts` (new), `client/src/play/match.ts`, `client/src/ui/garage.ts`, `client/src/ui/howToPlay.ts`
  - `docs/architecture/Game Rules.md`, `docs/gdd/Game Design Document.md`
- **Exact Changes:**
  1. **Shared Unlock Table & Weighted Picker (`shared/`):**
     - Add `PASSENGER_UNLOCK_TIER: Record<PassengerKind, GarageTier>` and `unlockedPassengersForTier(tier)` in `shared/src/passengers.ts`.
     - Update `pickPassenger(roll, allowedKinds?)` to renormalize `share` weights cleanly across the player's unlocked kinds.
  2. **Shared-World Multiplayer Consistency (`server/`):**
     - Pass each cab's `GarageTier` (derived from `OwnerProgress.rep`) into the world session; bots mimic the median/unlocked pool of active humans.
     - Empty-cab view & top-up spawns (`CustomerPool.refresh`) roll exclusively from that cab's unlocked `PassengerKind[]`, guaranteeing `>= 4` eligible fares near every player at all times.
     - World-wide pool refills weight across the unlocked kinds of active humans in the world.
     - Per-player snapshot filtering (`snapshots.ts`) & pickup eligibility (`simulation.ts`): hide waiting kerb customers whose `passenger` exceeds the receiving cab's tier (and block pickup if out-of-tier) so lower-tier players never encounter unexplained mechanics before their rank-up intro. Private Parties bypass rank gating and enable all 7 types by default.
  3. **Rank-Up Intro Spotlight (`client/`):**
     - When `shiftOver` reports `tierAfter > tierBefore`, inspect all `PassengerKind` entries newly unlocked in `(tierBefore, tierAfter]`.
     - Present a celebratory **New Passenger Unlocked!** spotlight modal (`client/src/ui/passengerIntro.ts`) immediately after/above the Results Card (or upon advancing from the Tier-Up celebration), featuring:
       - Theme accent matching `PASSENGER_HEX[kind]`, floating emblem icon, and kerb character preview.
       - Headline (`"NEW PASSENGER UNLOCKED: THRILL-SEEKER!"`), rank badge (`"Tier 2 · Cruiser Reward"`), concise 1-line rule & payout pitch (`"Every drift, close shave & jump tip pays DOUBLE!"`), and a quick visual cue showing their colour/icon on the road & minimap.
       - Single primary CTA (`"Got it — Let's Drive!"`), queued sequentially if a player jumps multiple tiers in a single shift.
     - Track seen intro IDs in `localStorage` (plus server tier baseline) so each spotlight plays once per unlock, show a subtle `"NEW!"` tag on the player's very first pickup of that passenger type, and badge locked types in `How to Play` with their unlock tier (`"Unlocks at Tier 2 · Cruiser"`).
- **Guardrails:**
  - Never display a blocking modal mid-shift (show only post-shift on rank-up).
  - Keep Private Parties ungated (all 7 types available) and bots/poached passengers behaving consistently.
  - Maintain full keyboard/gamepad dismissal (`Enter` / `Esc`), accessibility attributes, and `prefers-reduced-motion` support.
- **Verification:**
  - Add unit tests in `shared/src/passengers.test.ts` (tier mapping & renormalized weights), `server/src/game/customers.test.ts` & `simulation.test.ts` (per-tier spawns, snapshot filtering, pickup guard, party bypass), and `client/src/ui/` (spotlight queue & one-time persistence).
  - Update `[[Game Rules]]` and `[[Game Design Document]]` in the same commit.

---

### - [x] **R0-09 · Bake True Compact `london-westminster` Pack & Trim Cold-Load Assets** (`31546d47`)

- **Problem (Evidence):**
  - `levelDataId("london-westminster")` in `shared/src/districts.ts` maps `"london-westminster"` to `"london"`, and `tools/citybake/index.ts` only bakes `london` (`13–19 MB .twcity.br`) and `school` (`306–618 KB .twcity.br`).
  - On top of the pack + `1.0 MB` `london.json`, `loadLibrary()` in `client/src/render/models/library.ts` eagerly loads all 24 `SHARED_MODEL_FILES` (`client/public/models` is `15 MB` total), alongside `12 MB` textures and `8 MB` audio (`client/dist` is `40 MB`).
  - Consequently, even a brand-new visitor auto-dropping into the 45 s Rookie Intro downloads ~25–35+ MB before moving, blowing past the `< 4–5 s` Web Fit C2P gate.
- **Target Files:**
  - `shared/src/districts.ts`, `shared/src/cityPack.ts`
  - `tools/citybake/index.ts`
  - `client/src/play/levelScene.ts`, `client/src/play/preloader.ts`, `client/src/render/models/library.ts`
- **Exact Changes:**
  1. Decouple pack lookup for `london-westminster` so `tools/citybake/index.ts` emits a dedicated cropped **`london-westminster` baked pack (`<= 3.5 MB .twcity.br`)** and matching cropped city JSON slice (~300 KB).
  2. Defer non-starter GLBs (`SHARED_MODEL_FILES` far LODs / secondary traffic variants / unused hero cars) and non-essential music stems until after first drivable frame (`scene.warm()`), keeping only the active car, close pedestrian variants, and core SFX on the critical path.
- **Verification:**
  - Measure first-time Rookie Intro transferred bytes and cold-start load time under 25 Mbps throttle (target `< 8 MB` critical transfer, `<= 4.5 s` to movement).
  - Verify seamless handoff when clicking **Join Live London** after background `prefetchLevel("london")`.

---

### - [x] **R0-10 · Fix 11 Failing Render/Chatter Tests on `main` & Tune Public Bot Density** (`39ae8697`)

- **Problem (Evidence):**
  - Running the full client test suite on `main` (`79f3eada`) fails 52 assertions across 11 files (`src/play/chatter.test.ts`, `src/render/cityGeometry.test.ts`, `cityPack.test.ts`, `crowd.test.ts`, `junctionFurniture.test.ts`, `roadSink.test.ts`, `scatter.test.ts`, `scatterBenches.test.ts`, `streetMarkings.test.ts`, `streetSurface.test.ts`, `walkers.test.ts`), indicating drifted test expectations or visual/geometry regressions around junctions, crossings, and rider chat bubble offsets.
  - Meanwhile, public `london` (`3.7 km²`) defaults to `WORLD_BOT_FILL = 20` (`shared/src/constants.ts`), leaving low-player Player Fit rooms noticeably sparse (~1 cab per 185,000 m²).
- **Target Files:**
  - Failing test suites / render modules under `client/src/render/` and `client/src/play/chatter.ts`
  - `shared/src/constants.ts` (`WORLD_BOT_FILL`)
- **Exact Changes:**
  1. Audit and resolve all 11 failing client test files so the full `npm test` suite passes green before Poki submission.
  2. Raise or area-scale public `WORLD_BOT_FILL` (e.g., `28–32` bots in full `london`) and run a GPU visual capture check of central junctions/zebras.
- **Verification:**
  - `cd client && npx vitest run` exits `0` (293/293 files), `npm run typecheck`, `npm run lint`.
  - **Resolved (`39ae8697`, verified `2026-12-10`):** `WORLD_BOT_FILL = 30` and `MAX_PLAYERS_PER_WORLD = 60` are live in `shared/src/constants.ts`, and all 11 listed client render/chatter test files pass (`11/11` files, `501/501` tests).

---

## 4. Phase 1 (`R1-*`) — Core Gameplay Addiction & High-eCPM Rewarded Monetization

> [!info] Goal
> Push **average session playtime from ~6–8 min to 16–22+ min** and **rewarded ads/session from ~0.4 to 1.5–2.2+**.

### - [x] **R1-01 · Drift Mini-Turbo (2-Tier Arcade Boost on Drift Release)**

- **Problem (Evidence):**
  - `shared/src/physics.ts` applies `DRIFT_SPEED_RETENTION = 0.5` while drifting, slowing the cab down without a payoff burst on exit. Driving between fares lacks tactile skill expression.
- **Target Files:**
  - `shared/src/physics.ts`
  - `shared/src/physics.test.ts`
  - `client/src/play/cabFeel.ts`, `client/src/render/vfx/cabEffects.ts`, `client/src/audio/sound.ts`
- **Exact Changes:**
  1. Add deterministic `driftCharge` (seconds spent actively drifting at speed `>= DRIFT_MIN_SPEED`) to `CarState` in `shared/src/physics.ts` (or track inside `stepCar` cleanly without breaking snapshot compatibility).
  2. On exiting a drift cleanly (without hitting a wall or spinning):
     - **Tier 1 (`0.8s <= driftCharge < 1.6s`):** cyan rear-wheel sparks during charge; on release grant a short speed surge (`+4 m/s` capped at `maxSpeed * 1.15`) + `+0.10` nitro.
     - **Tier 2 (`driftCharge >= 1.6s`):** gold/orange sparks during charge; on release grant a punchy mini-turbo (`+7 m/s` capped at `maxSpeed * 1.25`) + `+0.20` nitro + mini-camera kick.
  3. Trigger spark color shift and turbo pop sound on client via `cabFeel.ts` / `cabEffects.ts`.
- **Guardrails:**
  - `stepCar` must remain 100% deterministic between `server/` and `client/` prediction (`CarPredictor`).
  - Does not stack infinitely or break `CarState` tests.
- **Verification:**
  - Add deterministic unit tests in `shared/src/physics.test.ts` for Tier 1 and Tier 2 drift release boosts and wall-hit cancellation.

---

### - [x] **R1-02 · Signature Passive Abilities on Every Unlockable Cab** (`6d6dbe17`)

- **Problem (Evidence):**
  - `shared/src/roster.ts` strictly keeps all 7 paid cabs inside the free starter cabs' performance band (`Dawn Float` has `maxSpeed: 33.5`, slower than free cabs at `38` and `46`). Players have weak gameplay motivation to unlock or test-drive new cabs.
- **Target Files:**
  - `shared/src/roster.ts`, `shared/src/roster.test.ts`
  - `server/src/game/simulation.ts`, `server/src/game/poaching.ts`, `server/src/game/coins.ts`, `server/src/game/customers.ts`
  - `client/src/ui/garage.ts`, `client/src/ui/garageLabels.ts`, `client/src/ui/resultsCard.ts`
- **Exact Changes:**
  1. Add a structured `perk: { id, name, description }` field to `CarSpec` in `shared/src/roster.ts` while keeping raw speed/acceleration inside the `roster.test.ts` fair band:
     - `float` (Dawn Float): **Silent Sneak** — Nervous passengers never scare + `1.4×` pickup radius.
     - `tuktuk` (Brick Lane Tuk-Tuk): **Alley Rat** — `2×` Shortcut tip payout + sharper reverse/U-turn flick.
     - `icecream` (Camden Van): **Street Magnet** — `1.6×` street coin pickup reach + nearby idle customers drift slowly closer.
     - `ecar` (Shoreditch Volt): **Regen Drift** — `1.75×` nitro refill from all style events.
     - `cabrio` (Chelsea Cabrio): **Show-Off** — `+25%` style tip multiplier on every tip.
     - `pickup` (Big Tex): **Battering Ram** — Poaches rivals at `25%` lower closing speed (`9 m/s` instead of `12 m/s`).
     - `limo` (Mayfair Stretch): **VIP Magnet** — `+25%` VIP/Group fare bonus + higher VIP spawn bias nearby.
  2. Enforce every perk authoritatively in `server/src/game/*.ts`.
  3. Surface the perk badge & description in the Garage Cab Picker and on Results Card Test Drive CTAs (`"Free Test Drive: Big Tex · Battering Ram"`).
- **Guardrails:**
  - Respect `[[Game Design Document#Anti-goals]]`: **cabs are unlocked purely with earned Cab Coins (never real-money exclusive power)**, and raw top speed stays within `roster.test.ts` bounds.
- **Verification:**
  - Add per-perk unit tests in `server/src/game/` and `shared/src/roster.test.ts`.

---

### - [x] **R1-03 · Synchronized 3:00 On-Demand `.io` Waves, Rebalanced Fare Clocks, Streak Multipliers & 3-Act Shifts** (`90e23e8c`)

- **Problem (Evidence):**
  - Personal staggered 90 s shifts (`FIRST_SHIFT_SECONDS = 90`, `NEXT_SHIFT_SECONDS = 90`) only allow ~2–3 rides per shift — too short to reach `royal` streak (7 fares), sustain Revenge arcs, or justify a Poki midgame ad every round.
  - Because each cab's personal clock starts when that player clicks Drive, the live `.io` leaderboard compares players 75 s into a shift against players 5 s into a shift, undermining competitive rank meaning and preventing synchronized climax/podium moments.
  - `FARE_TIME` (`cruiseSpeed: 8.8`, `overheadSeconds: 11` in `server/src/game/fareTime.ts`) is currently so generous (~62 s for 400 m) that slow bots hit `"speedy"` (`> 50%` left) on most trips.
  - `CAB_TIERS` (`plain`, `chrome`, `gold`, `royal`) currently only alter cab appearance, giving players zero economic incentive to protect a streak or poach a Royal rival.
- **Target Files:**
  - `shared/src/constants.ts`, `shared/src/protocol.ts`, `shared/src/progression.ts`
  - `server/src/game/lobby.ts`, `server/src/game/world.ts`, `server/src/game/simulation.ts`, `server/src/game/fareTime.ts`, `server/src/game/fares.ts`, `server/src/game/surge.ts`
  - `client/src/play/match.ts`, `client/src/ui/hud.ts`, `client/src/ui/resultsCard.ts`, `client/src/audio/musicDirector.ts`
  - `docs/architecture/Game Rules.md`, `docs/architecture/Protocol.md`, `docs/gdd/Game Design Document.md`, `docs/distribution/Distribution Platforms.md`
- **Exact Changes:**
  1. **On-Demand Synchronized 3:00 `.io` Waves (`lobby.ts`, `world.ts`, `simulation.ts`):**
     - Set public rounds to `PUBLIC_ROUND_SECONDS = 180` (**3:00**) with `PUBLIC_ROUND_JOIN_WINDOW_SECONDS = 15` (**`< 15 s` join window**) and `PUBLIC_ROUND_OVERTIME_SECONDS = 15` (finish-your-last-fare cap at `0:00`, mirroring existing `PartyRound` shared-clock behavior).
     - Update `Lobby.join()` so incoming players drop immediately (**0 s wait**) into the fullest non-full public world whose round elapsed time is `<= 15 s`; if every active room is `> 15 s` elapsed (or full), open a fresh bot-filled round at `t = 0` immediately. Under steady concurrency, this organically yields staggered ~15–30 s waves without burning idle instances when traffic is light.
     - Grant late joiners arriving `3–15 s` into an active wave full nitro + a quick `"HOT DROP!"` HUD callout.
     - **Synchronized Podium & Decoupled Re-Queue:** At round end (`0:00` + carried-fare grace), everyone in the room sees the Synchronized Podium (`#1 / #2 / #3` + Rank-Up Spotlight + Results Card) and triggers the Poki `commercialBreak` simultaneously. Players who skip optional rewarded ads click **Next Round** and land together in the same fresh `< 15 s` wave; players who watch a 30 s rewarded ad (`Double Coins` / `Test Drive` / `Next-Round Boost`) never stall the room and drop cleanly into the freshest `< 15 s` wave when they return.
  2. **Rebalanced Passenger Clock & Shared-Clock Speed Bonus (`fareTime.ts`, `fares.ts`, `constants.ts`):**
     - Tighten `FARE_TIME` (`cruiseSpeed: ~13.5`, `overheadSeconds: ~7`) so hitting `"speedy"` (`> 50%` time remaining) genuinely requires drift mini-turbos, nitro management, clean lines, and shortcuts.
     - On synchronized shared-clock rounds, replace personal `+12 / +6 / +2 s` time extensions with **Speed Bonus cash** (`SPEED_BONUS`: `speedy: +30%`, `normal: +10%`, `slow: 0%` + instant Nitro refill on Speedy drop-offs!).
     - Keep `Freeze Clock` superpower freezing the **passenger's fare timer** (protecting Speedy cash bonuses) + `2×` stunt tips without extending or desyncing the shared lobby clock.
     - Recalibrate `LICENCE_GRADES` thresholds (`E`–`S`) for 3:00 rounds (~6–8 fares).
  3. **Meaningful `CAB_TIERS` Streak Multipliers & 3-Act Escalating Rounds (`constants.ts`, `simulation.ts`, `surge.ts`, `hud.ts`, `musicDirector.ts`):**
     - Attach Streak Fare Bonuses to `CAB_TIERS` (`plain: +0%`, `chrome: +15%`, `gold: +35%`, `royal: +60%`) and display a spring-animated streak multiplier badge on the HUD (`GOLD +35%`), plus tier-up / tier-drop feedback.
     - Structure each 3:00 round as a 3-Act arc:
       - **Act 1 (`3:00 → 1:45`):** Build streaks & rivalries.
       - **Act 2 (`1:45 → 0:30`):** Mid-round **Golden Mega-Surge (`3×` fare, global beacon)** pulling the room into a chaotic city-center convergence.
       - **Act 3 (`0:30 → 0:00` · "RUSH HOUR!"):** Final **30 s** (`RUSH_START_SECONDS = 30`) grants **`+50%` fares & tips**, triggers a spring HUD banner, amber vignette pulse, and music speed/intensity lift (`musicDirector.ts`), creating dramatic buzzer-beater leaderboard swings right into the shared podium.
     - Use a bounded additive bonus pool (`1 + comboBonus + streakBonus + rushBonus + speedBonus`, capped at `3.5×`) after passenger/surge factors so bonuses stack cleanly without 30× leaderboard explosions.
- **Guardrails:**
  - Keep Private Party custom round durations/rules untouched.
  - Keep `0 s` wait on initial entry (`R0-02` compatibility) and ensure bots re-fill / cycle cleanly across waves.
  - Update `[[Game Rules]]`, `[[Protocol]]`, `[[Game Design Document]]`, and `[[Distribution Platforms]]` formulas/constants in the same commit.
- **Verification:**
  - Server tests for `Lobby.join()` (`<= 15 s` join window, fresh wave creation past `15 s`, decoupled re-queue), synchronized round end + grace cap, tightened `FARE_TIME` ratings, Speed Bonus cash + Nitro refill, `CAB_TIERS` streak multipliers, bounded stacking cap, Rush Hour `+50%` window, and `Freeze Clock` shared-clock safety.
  - Client tests for synced round HUD/Rush Hour cues, streak multiplier badge, and simultaneous midgame + decoupled post-RV wave rejoin.

---

### - [x] **R1-04 · Podium High-Intent Rewarded Boost ("Next Round 2× Coins + Superpower" / Solo Overtime)** (`a9ebada7`)

- **Problem (Evidence):**
  - Existing Poki rewarded placements (`[[Poki#Rewarded placements]]`) miss the high-emotion peak right as a 3:00 synchronized round concludes on the Podium. Furthermore, players choosing to watch a 30 s rewarded ad must never freeze other players waiting for the next wave (`R1-03`).
- **Target Files:**
  - `shared/src/constants.ts`, `shared/src/protocol.ts`
  - `server/src/game/simulation.ts`, `server/src/game/adPerksStore.ts`, `server/src/http/wallet.ts`
  - `client/src/play/match.ts`, `client/src/ui/resultsCard.ts`, `client/src/app/api.ts`
  - `docs/architecture/Poki.md`, `docs/architecture/Game Rules.md`
- **Exact Changes:**
  1. Because the room's synchronized podium locks at `0:00` (+ carried-fare grace) and anyone clicking **Next Round** re-enters via `Lobby.join()` into the newest `< 15 s` wave without blocking anyone else, offer **one high-intent contextual Podium RV CTA** on `portalBuild && platform.adsAvailable`:
     - Show **`Watch Ad → Double Coins + Start Next Round Charged`** (grants Double Coins on the just-finished round OR arms **`2×` Coins + a starting rare Superpower** for the player's next round when they finish the ad — or when within `£100` of a personal best / Licence S, offer optional decoupled **Solo Last-Call `+30 s`** flagged `overtimeUsed: true` and excluded from persistent all-time high scores).
     - After the rewarded ad settles, clicking **Next Round** drops the player smoothly into whichever active wave is within the `< 15 s` join window (or starts a fresh wave immediately).
  2. Enforce server-side single-use signed perk tokens (`adPerksStore.ts`) so starting superpowers / `2×` boosts cannot be spoofed or stacked infinitely.
- **Guardrails:**
  - Strictly respect `[[Poki#Rewarded placements]]`: never grant rewards if `rewardedBreak()` resolves `false`; fail softly (`"No ad available right now"`) and keep `Next Round` always larger/equal and unobstructed.
  - Never offer in Private Parties.
- **Verification:**
  - Server tests for signed next-round perk redemption, max-1-use enforcement, and zero block/leak across lobby waves.
  - Client tests verifying graceful fallback on `rewarded() === false` and seamless wave re-entry via `Lobby.join()`.

---

### - [x] **R1-05 · Cut Tuning Sidegrades (Keep Garage Purely Visual)**

- **Resolution:** Removed the tuning sidegrades (`shared/src/tuning.ts`, `equipped_tuning`, and the garage Performance tab) completely so the car editor stays purely visual and Cab Coins go toward distinct perked cabs and cosmetics. (`022_drop_tuning.sql`).

---

### - [x] **R1-06 · Top-3 3D Podium Between Synchronized Waves**

- **Problem (Evidence):**
  - Currently players barely see other drivers' customized cabs, wraps, neon underglows, body kits, and driver personas at 60 mph, and synchronized 3:00 `.io` wave downtime only shows a modal Results Card (`resultsCard.ts`).
- **Target Files:**
  - `shared/src/protocol.ts`, `server/src/game/simulation.ts`
  - `client/src/game/podiumLayout.ts`, `client/src/render/podiumStage.ts`, `client/src/render/streetPlacement.ts`, `client/src/play/match.ts`, `client/src/ui/resultsCard.ts`
- **Exact Changes:**
  1. Attach `podium?: PodiumEntry[]` (top 3 `{ net, name, money, car, build, persona }`) to `shiftOver` in `shared/src/protocol.ts` and `server/src/game/simulation.ts`.
  2. When a synchronized public wave ends, mount a live **in-world 3D Podium (`#2 · #1 · #3`)** on Great George Street / Parliament Square North in Westminster (`[-34, -557.5]`) framed against **Big Ben & the Palace of Westminster**: top-3 driver `PersonaFigure`s stand cheering on stepped plinths over a red carpet while their driverless `buildCar` cabs drift into formation behind them (`#1` -> `#2` -> `#3` staggered delays with skid marks and tyre smoke), while keeping the compact bottom Results Card overlay immediately clickable (**Next Round** must stay active right away — zero forced downtime lock on Poki).
- **Guardrails:**
  - Never block the **Next Round** CTA behind an unskippable podium timer (`[[Poki]]`).
  - Keep Private Parties untouched or optional.
- **Verification:**
  - Protocol & simulation tests verifying `shiftOver.podium` ordering (top 3 by `money`) + client podium layout test at 1280×720 and 844×390.

---

### - [x] **R1-07 · London Speed Cameras ("Photo Radar") & Landmark Drop-Off Postcards**

- **Problem (Evidence):**
  - High-speed drifts past icons (Big Ben, London Eye) and cheeky speed-trap moments create natural humor and social clippability that currently evaporate at the end of a round.
- **Target Files:**
  - `tools/art/speed_cameras.py`, `client/public/models/speed_camera.glb`, `client/src/game/speedCameras.ts`, `client/src/render/speedCameraView.ts`, `client/src/game/shiftPhotos.ts`, `client/src/game/photoGrade.ts`, `client/src/game/photoShareCard.ts`, `client/src/render/post/trailerPost.ts`, `client/src/play/match.ts`, `client/src/play/soloRun.ts`, `client/src/render/stage.ts`, `client/src/render/worldView.ts`, `client/src/audio/sound.ts`, `client/src/ui/resultsCard.ts`, `client/src/ui/hud.ts`
- **Exact Changes:**
  1. Place client-local bright yellow UK **GATSO speed cameras** (`speed_camera.glb`: non-destructible wall-mounted cantilever brackets at `5.0 m` height on tall roadside buildings and outboard bridge parapet posts outside solid rails) along straightaways/landmark approaches that trigger a double strobe flash + shutter SFX + `"CAUGHT! 96 MPH"` tip when blasted past above `65 mph`, plus happy-customer landmark drop-off **Postcard** moments on Speedy deliveries.
  2. Capture shots via a dedicated `Stage.renderCleanSnapshot()` pass at native `1920×1080` (`desktop`/`phone`) and `1280×720` (`low`) with desktop `850 m` horizon fog, all in-world 3D UI hidden (GPS `RouteRibbon`, `GuideArrow`, beacons, pickup rings, coins, comic words, and `WorldView.hideUiForCapture()` customer pins/rings/emblems/parcels), and radial speed-blur cleared.
  3. Grade the 1–2 captured photos once at shift-end through `TrailerPostProcessor` (`photoGrade.ts`, default `Arcade` tuned per device profile, immediately disposing the ephemeral WebGL2 context) and pin the comic Polaroids beside the Results Card / Podium (`R1-06`), opening a full-res `1920×1280` social Share Card / `1920×1080` Clean export lightbox (`photoShareCard.ts`) with `Arcade`/`Golden`/`Diorama`/`Action`/`Raw` look presets and one-click Web Share, Clipboard Copy, and Save PNG.
- **Guardrails (Zero GPU Stutter & Offline Only):**
  - **Never call `canvas.toDataURL()` mid-drive**; capture via an offscreen 2D canvas blit (`ShiftPhotoAlbum`) from the clean pre-frame render pass, skip `adaptDpr` for 2 frames after capture, run `TrailerPostProcessor` once at shift-end in an immediately-disposed WebGL2 context, and composite share cards strictly client-side in 2D Canvas with zero server load or outbound links.
  - Keep max 2 photos in client memory only (zero server upload/storage cost).
- **Verification:**
  - Client unit tests for photo trigger gating, memory cap (max 2 shots), desktop `850 m` fog boost, per-profile `photoGrade` presets, and Share Card / Lightbox actions.

---

### - [x] **R1-08 · Quake-Style Landmark Chaos Orbs (Server-Wide Events)** (`91167d1e`)

- **Problem / Opportunity:**
  - Street gift parcels deliver personal tactical effects, but rooms lack a rare, contested landmark objective that pulls drivers together mid-wave and triggers shared server-wide comedy and highlight clips.
- **Core Mechanics (Quake Quad-Damage Model):**
  1. **Fixed Landmark Pedestals Only:** Never drop from random street gift packs; spawn only on dedicated London landmark spots (**Jubilee Jump Bridge** suspended mid-air between the two jump ramps requiring a jump claim, **National Gallery Plaza** in front of the portico, and **Big Ben Park** beside Big Ben on the octagonal pad; district maps use their local `2–3` pedestals), rendered with bespoke chunky low-poly 3D Chaos Orb pickups (`chaos_orbs.glb`), `1` active pedestal at a time (never repeating back-to-back).
  2. **10 s Spawn Telegraph & Cadence:** `10 s` before spawning, render a vertical sky-beam + pulsing minimap orb icon + compact HUD countdown (`"ORB at Piccadilly Circus in 10s"`). Target **`2` spawns per `3:00` wave** (`~0:45` and `~1:50`, staggered against Mega Surge), **`25 s` despawn** if unclaimed, and **humans-only claim** (bots never steal it).
  3. **3 s "Brace!" Wind-Up After Claim:** To avoid unfairly sabotaging drivers mid-drop-off, the claimer collects the **+£75 instant bounty** immediately while all players get a **`3 s` wind-up warning + audio cue** (`"🎱 <Name> GRABBED PINBALL BOMB — BRACE IN 3… 2… 1…"`, traffic horns, foghorn, or gold chimes) before the global effect turns on for **`10–12 s`**.
- **5-Orb Asymmetric London Roster (Global Twist + Selfish Claimer Payoff):**
  | Landmark Orb       | 3 s Telegraph             | Global Effect (`10–12 s`)                                                                                                           | Claimer Payoff                                                                                            |
  | ------------------ | ------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
  | **Pinball Bomb**   | Arcade siren + `"BRACE!"` | Everyone else gets bouncy `pinball` physics (`10 s`)                                                                                | **+£75 + Giant Cab (`kaiju`)** (1.85× giant scale, immovable, poach-proof, bowls through bouncing rivals) |
  | **Rush Hour**      | Chorus of London horns    | Up to `2×` traffic density near active players AND `2×` runaway traffic speed barrelling through intersections (`12 s`, FPS-capped) | **+£75 + Siren Plow (`sirenPlow`)** (traffic yields/flings aside)                                         |
  | **Hyper London**   | Hyper whoosh + `"BRACE!"` | Everyone else gets `hyper` speed/accel/nitro surge (`12 s`)                                                                         | **+£75 + Hyper Grip (`hyperGrip`)** (1.4× speed, 1.75× accel, 1.45× grip, traffic phase)                  |
  | **Soap Storm**     | Suds whoosh + `"BRACE!"`  | Everyone else gets extra-slippery `soapy` sliding physics + foamy road shader & bubbles (`12 s`)                                    | **+£75 + Spiked Grip + `2×` Fare Payout** during the storm                                                |
  | **Low-Grav Quake** | Tremor slam + `"BRACE!"`  | Buildings visibly sway/judder, traffic hops, and rivals get `lowGrav` (`0.42×` gravity + `2×` air tips, `12 s`)                     | **+£75 + Heavy Shocks** (stays planted + nitro & forward boost on tremors)                                |
- **Target Files:**
  - `shared/src/effects.ts`, `shared/src/protocol.ts`
  - `server/src/game/simulation.ts`, `server/src/game/traffic.ts`
  - `client/src/render/stage.ts`, `client/src/ui/hud.ts`
- **Verification:**
  - Unit tests covering `2`-per-wave spawn cadence & non-repeating pedestals, humans-only claim, `3 s` post-claim wind-up before global effect activation, claimer immunity/perks, and traffic cap enforcement on low quality.

---

## 5. Phase 2 (`R2-*`) — Day 1 to Day 30 Retention Engine & IAP-Ready Meta

> [!info] Goal
> Lift **D1 Retention past 25%+** and **D7 Retention past 8–12%**, while building the exact SKU hooks needed for **Discord Activities & Steam / Non-Poki IAP**.

### - [x] **R2-01 · 7-Day Login Streak Calendar**

- **Problem (Evidence):**
  - Returning on Day 2 or Day 7 currently offers only the static 1-spin Daily Mystery Wheel (`shared/src/wheel.ts`) with no escalating multi-day reward hook.
- **Target Files:**
  - `shared/src/streak.ts` (new), `shared/src/protocol.ts`
  - `server/src/db/migrate.ts`, `server/src/db/streak.ts` (new), `server/src/http/streak.ts` (new), `server/src/auth/guestHandover.ts`
  - `client/src/ui/streakModal.ts` (new), `client/src/ui/landingScreen.ts`
- **Exact Changes:**
  1. Create a 7-day UTC streak table (`owner_id`, `day_index` 0–6, `last_claimed_date`, migrated cleanly on guest→account handover).
  2. Define escalating rewards: Day 1 (`100 Coins`) → Day 2 (`Exclusive Decal`) → Day 3 (`250 Coins`) → Day 4 (`Underglow Neon`) → Day 5 (`2× Coins 3-Shift Booster`) → Day 6 (`400 Coins`) → Day 7 (`Exclusive Streak Livery / Special Cab`).
  3. Show the Streak Calendar automatically **once per UTC day** on Garage entry (never blocking Shift 1 cold launch!).
- **Verification:**
  - Server DB + HTTP tests for consecutive UTC day increments, reset/grace logic, idempotency, and guest handover migration.

---

### - [x] **R2-02 · 30-Tier Seasonal Track ("London Rush Pass")**

- **Problem (Evidence):**
  - Street Rep in `shared/src/progression.ts` caps at **Tier 5 (`4,500 Rep`)** — reachable in ~25–35 shifts (~1–2 days of enthusiastic play). Once maxed, long-term players have zero track left.
- **Target Files:**
  - `shared/src/progression.ts`, `shared/src/cosmetics.ts`
  - `server/src/db/` (season progress & claims), `server/src/http/`
  - `client/src/platform/platform.ts`, `client/src/ui/garagePanels.ts`
- **Exact Changes:**
  1. Add a rotating 30-tier **Season Pass** (`London Rush Pass`, 60-day cycle) driven by Shift Rep + Daily/Weekly Challenge completions.
  2. Populate tiers using Cab Coins, 2× Coin Boosters, and curated items from your 140+ `COSMETICS` catalog (`shared/src/cosmetics.ts`) plus 1–2 headline season wraps/cabs.
  3. **Platform-aware monetization switch:** Add `supportsIap: boolean` to `Platform` (`client/src/platform/platform.ts`):
     - On `poki` (`supportsIap: false`): single free 30-tier track (optionally unlockable bonus tiers via rewarded ads if permitted).
     - On `discord` / `steam` / IAP web portals (`supportsIap: true`): Free track + **Premium Pass ($4.99–$7.99)** as the #1 IAP SKU.
- **Verification:**
  - Unit tests for tier XP progression, claim idempotency, and `supportsIap` UI gating.

---

### - [x] **R2-03 · Daily Seeded "Hot Shift" Mode**

- **Problem (Evidence):**
  - Every public shift is random, so friends and communities lack a shared daily competition ("Wordle / Trackmania Track of the Day" hook).
- **Target Files:**
  - `shared/src/constants.ts`, `server/src/game/simulation.ts`, `server/src/http/public.ts`
  - `client/src/ui/garagePanels.ts`, `client/src/play/match.ts`
- **Exact Changes:**
  1. Add an opt-in **Daily Hot Shift** queue/mode using a deterministic PRNG seeded by `YYYY-MM-DD`: fixed spawn point, deterministic customer sequence, and deterministic traffic pattern on `london-westminster` or `london`.
  2. Award Bronze (`£200`), Silver (`£350`), Gold (`£550`), and Ace (`£750`) medal Cab Coin payouts once per day, plus a dedicated Daily Hot Shift Leaderboard.
- **Verification:**
  - Deterministic seed test verifying two runs on the same UTC date spawn identical customer sequences.

---

> [!info] Post-Release City Expansion Cadence (Launch → Month +1 → Month +2)
>
> - **Month 0 (Launch) — London:** Ship with London to validate Poki Player Fit & Web Fit without delaying launch or discarding London's 17 bespoke landmarks, 7 shortcuts, and 6 visual fidelity phases. Begin New York production once Player Fit passes.
> - **Month +1 (~Weeks 4–6 post-launch) — New York (`R2-04`):** Coordinate exact drop date with our Poki contact as launch momentum levels off to earn our first Poki homepage re-feature and unlock high-eCPM US CTR. Pays the one-time engineering cost for reusable multi-city plumbing.
> - **Month +2 (~Weeks 8–12 post-launch) — Rio de Janeiro (`R2-05`):** Reuses `R2-04` multi-city plumbing to deliver our second Poki re-feature with a high-contrast tropical beach biome aimed at Poki's massive Brazil/LatAm audience.
> - **Size & Queue Guardrails:** Keep each new city compact (`~1.2–1.5 km²`, `.twcity.br <= 6 MB` fetched on demand) and ship city landmarks/atlases as per-city on-demand assets (`+2–4 MB` Poki zip delta per city, `~0 KB` cold-load penalty on London). Keep one live public city rotating weekly to protect `.io` room density while unlocking all cities in Private Parties.

### - [ ] **R2-04 · Post-Release City #2 (Month +1) — New York (High-Speed Grid & Billboard Chaos)**

- **Problem (Evidence):**
  - London alone cannot sustain 30+ day freshness or trigger Poki "Major Update" re-featuring & Steam launch value. New York offers instant yellow-cab / Times Square thumbnail recognition, strong US eCPM, and the fastest path to City #2 (reuses existing `AreaKind` and river/water rules, with `driveSide: "right"` already supported).
- **Target Files:**
  - `tools/mapgen/cities.ts`, `tools/mapgen/overlays/new-york.ts`, `shared/src/constants.ts`, `shared/data/new-york.json`
  - `tools/art/budgets.json`, `client/src/render/landmarks.ts` (per-city lazy-loaded landmark/texture atlases + facade palette preset)
  - `docs/architecture/City Pipeline.md` (US 3DEP elevation attribution)
- **Exact Changes:**
  1. Generate a compact Midtown bbox (`~1.2–1.4 km²`: Times Square + Bryant Park + Rockefeller + Central Park South, `driveSide: "right"`, `.twcity.br <= 6 MB`) via `npm run mapgen -- new-york`.
  2. Soft-cap filler skyscraper heights (`~70–110 m`) to preserve sunny arcade sightlines and chase-camera readability, add a glass/Art-Deco facade palette preset, lean on existing parody `adSlots` billboards in Times Square, audit Park Ave / Grand Central underpasses, and ship 3–5 hero landmarks on a dedicated on-demand per-city atlas (`+2–4 MB` Poki zip delta, `0 KB` cold-load impact on London).
  3. Build the reusable multi-city plumbing: per-city lazy-loaded landmark/texture atlases (`tools/art/budgets.json` `onDemand`), per-city facade/lighting presets, weekly public live-city rotation (`London ↔ New York`) + community voting (`[[Improvement Loop]]` items #7–#9), and Private Party city picker.
- **Verification:**
  - `npm run citycheck`, `*.city.test.ts`, `npm run art:check`, verify London cold-load bytes do not regress, and remote GPU visual capture.

---

### - [ ] **R2-05 · Post-Release City #3 (Month +2) — Rio de Janeiro (Tropical Beach Stunt Playground)**

- **Problem (Evidence):**
  - Following New York ~1 month later, Rio provides maximum visual and gameplay contrast (sunny oceanfront beach stunts vs. London historic stone and NY skyscraper canyons) and targets Brazil/LatAm, one of Poki's highest-volume territories, for a second homepage re-feature.
- **Target Files:**
  - `shared/src/city.ts`, `tools/mapgen/cities.ts`, `tools/mapgen/overpass.ts`, `tools/mapgen/terrain.ts`, `tools/mapgen/overlays/rio.ts`
  - `shared/src/constants.ts`, `shared/data/rio.json`, `tools/art/budgets.json`
  - `docs/architecture/City Pipeline.md` (elevation attribution)
- **Exact Changes:**
  1. Generate a compact Copacabana + Leme (or Ipanema + Arpoador) slice (`~1.3–1.5 km²`, `driveSide: "right"`, `.twcity.br <= 6 MB`) combining sweeping Avenida Atlântica high-speed driving, a wide drivable sandy beach, and steep inland coastal hills.
  2. Extend `AreaKind` in `shared/src/city.ts` with `"beach"` (OSM `natural=beach`) featuring golden sand visuals, looser arcade sand-drift grip, smashable umbrellas/beach stalls, sand stunt ramps, a sloping `shoreline: "beach"` mode (skipping Thames-style 4.5 m masonry embankment walls), and OSM `natural=coastline` → seaward ocean polygon handling.
  3. Add a low-poly palm tree scatter variant, wave-patterned _calçadão_ promenade texture, and 3–5 hero landmarks/skyline silhouettes (Sugarloaf + cable car, Christ the Redeemer on Corcovado, Copacabana Palace, Fort Copacabana) on Rio's own on-demand atlas (`+2–4 MB` Poki zip delta, `0 KB` cold-load impact on other cities).
  4. Register Rio in the weekly public live-city rotation (`London ↔ New York ↔ Rio`) and Private Party city picker, reusing `R2-04` multi-city plumbing.
- **Verification:**
  - `npm run citycheck`, `*.city.test.ts`, `npm run art:check`, unit tests for `"beach"` area handling, and remote GPU visual capture.

---

## 6. Phase 3 (`R3-*`) — Infrastructure, Bandwidth & Margin Protection

> [!caution] Margin Risk at 5,000+ CCU
> Per `[[Improvement Loop]]` measurements, live snapshots average **1.3–2.2 KB at 15 Hz** (`20–33 KB/s/player` = **~360 TB/month at 5,000 CCU**), plus **19 MB** cold `.twcity` downloads. On hyperscaler egress ($0.09/GB), a viral hit burns **$30k+/month** and destroys profitability. Fix this before scaling traffic.

### - [ ] **R3-01 · Deterministic Client Traffic + Delta-Only Knocked Snapshots**

- **Target Files:** `shared/src/traffic.ts`, `server/src/game/traffic.ts`, `server/src/game/snapshots.ts`, `client/src/net/trafficLead.ts`, `client/src/net/worldModel.ts`
- **Exact Changes:**
  1. Make un-knocked AI traffic movement a pure deterministic function of `(city, worldStartTick, tick)` runnable on both server and client.
  2. Only transmit **knocked/perturbed** AI traffic cars (plus nearby active overrides) in `Snapshot.traffic`, reverting cars to the deterministic schedule once they recover to lane (`~3.5 s`).
- **Expected Impact:** Cuts WebSocket snapshot payload size and egress by **50%–65%**.
- **Verification:** Server + client simulation tests verifying deterministic traffic positions match within tolerance and knocked cars reconcile cleanly.

---

### - [ ] **R3-02 · Zero-Egress CDN & Low-Egress Game Server Deployment**

- **Target Files:** Deployment config / `server/src/http/public.ts`, `server/src/app.ts`, `docs/architecture/Poki.md`, `docs/distribution/Launch Plan.md`
- **Exact Changes:**
  1. Move static build assets and the 13–19 MB `.twcity.{br,gz}` packs (currently streamed directly by Fastify in `server/src/http/public.ts`), GLBs, KTX2 textures, and audio onto **Cloudflare R2 / CDN** (`$0` egress, immutable `?v=<hash>` caching).
  2. Deploy Node/WS + Postgres + Redis on high-bandwidth bare metal / low-egress regional VPS (Hetzner / OVH / equivalent with unmetered or `~$0.001/GB` bandwidth), running `npm run bench:workers -w server` to tune `WORLD_WORKERS`.
  3. Target total infrastructure cost **`< 5%` of gross revenue** at 5,000+ CCU.
- **Verification:** Load test `/api/cities/:id/pack/:quality` + WebSocket world under 100+ simulated cabs; verify CORS headers (`CORS_ORIGINS`) work through CDN and reverse proxy (`TRUST_PROXY`).

---

### - [x] **R3-03 · Funnel & Monetization Telemetry Dashboard (`npm run metrics`)** (`7ea790d2`)

- **Target Files:** `server/src/metrics/report.ts`, `server/src/db/metrics.ts`, `server/src/http/metrics.ts`, `server/src/http/wallet.ts`
- **Exact Changes:**
  1. Extend `npm run metrics` to output the exact Player Fit & $100k trajectory scorecard:
     - `FirstDrive` load-to-motion `p50` / `p95` (broken down by quality profile `desktop` / `phone` / `low` and cold vs warm).
     - **Shift-1 completion rate**, **Rookie Intro → Live London conversion**, & **Shift-1 → Shift-2 conversion rate**.
     - **Session playtime distribution** (`avg`, `median`, `% > 3 min`, `% > 10 min`).
     - **D1 and D7 retention cohorts** (keyed by persistent guest/account owner ID).
     - **Rewarded Ad conversion** per placement (`podiumBoost`, `doubleCoins`, `overtime`, `testDrive`, `coinBoost`, `wheel`) vs eligible impressions.
- **Verification:** Unit tests in `server/src/metrics/report.test.ts` validating SQL/aggregation outputs on seeded test fixtures.

---

## 7. Phase 4 (`R4-*`) — Distribution & Multi-Platform Execution Plan ($100k–$150k+)

> [!important] Core Strategic Rule (From `[[Distribution Platforms]]`)
> **Poki asks for 5-year open-web exclusivity** (explicitly covering CrazyGames, GameDistribution, Y8, Discord, YouTube Playables, etc., while **Steam, App Stores, and Consoles remain free**). Do **not** publish on any other web portal before running Poki Player Fit & Web Fit, or you forfeit Poki's revenue-share deal.

### - [ ] **R4-01 · Poki Player Fit & Web Fit Execution + Contract Guardrails**

- **Target Files:** `docs/architecture/Poki.md`, `docs/distribution/Launch Plan.md`, `client/src/ui/privacy.ts`, `.env.example`
- **Exact Changes:**
  1. Complete every item on `[[Poki#Test-upload checklist]]` and `[[Launch Plan#Before the Poki submission (next week)]]`: public HTTPS/WSS server, `CORS_ORIGINS` + `TRUST_PROXY` + `PUBLIC_URL`, hosted Privacy Policy URL, P4D CSP external-request approval, high-CTR thumbnail + 15s action trailer.
  2. Run **Player Fit** (500 players) and **Web Fit** (~10k players). Compare directly against Section 1's KPI Gates (`C2P > 85%`, `Avg Playtime > 15m`, `D1 > 25%`, `RV/session > 1.5`). Iterate freely on failed tests.
  3. **Contract Negotiation Guardrails (If Poki Offers Deal):**
     - **Explicitly exclude Steam, Desktop/Mac/Linux standalone, iOS/Android, and Consoles** from exclusivity.
     - Negotiate to keep your own domain (`taxiworld.io` / `play.*`) and, if possible, **Discord Activities**, plus push for a **12–24 month** or **featuring-contingent** exclusivity clause rather than an unconditional 5-year lock.
     - Request Poki team API key to enable server-verified Poki login & cross-device progress (`[[Poki#Settings]]`).

---

### - [ ] **R4-02 · Non-Poki Web Portal Fallback Stack + Discord Activities IAP**

- **When to Trigger:** Immediately if Poki declines, offers a flat fee only, or Web Fit underperforms — **or** for Discord Activities if carved out of Poki exclusivity.
- **Target Files:** `client/src/platform/`, `server/src/auth/`, `docs/distribution/Distribution Platforms.md`
- **Exact Changes:**
  1. Ship thin `Platform` adapters (`client/src/platform/`) in priority order from `[[Distribution Platforms#Recommended order]]`:
     - **GameDistribution** (`S` effort, 300M reach across ~2,000 sites, single origin).
     - **Y8** (`S–M` effort, 50% ad share, accounts).
     - **Discord Activities** (`M` effort, 200M+ MAU): wire Discord Embedded App SDK (`instanceId` → instant Private Party room auto-join!) + **Native Discord IAP** (`Season Pass $4.99`, `Starter Cab Pack $1.99`, `Host Chaos Party Pack $3.99` with custom modifiers like 2× Speed / All-VIP / Low-Gravity).
     - **Playgama** (`M` effort, 70–90% tiers, reaches MSN Games & Lagged; opt out of YouTube/Facebook).
     - **Newgrounds / itch.io** + **Kongregate** (70% rev-share once data-sharing questions are cleared).
  2. _(Note: CrazyGames build was dropped 2026-12-07 and YouTube Playables is blocked by no-external-calls policy per `[[Distribution Platforms]]`.)_

---

### - [ ] **R4-03 · Steam PC Release (_Taxiworld: Street Rush_, $9.99–$12.99)**

- **Why Critical:** Completely independent of Poki web exclusivity (`[[Distribution Platforms#The one strategic decision: Poki]]`). Selling **~15,000 copies at $9.99** (`~$6.50` net after Steam 30% + VAT/regional) generates **~$97,500–$100,000 net** on its own.
- **Exact Changes:**
  1. Package `client/` in Electron or Tauri with locally bundled `.twcity` packs (0s load, 120 FPS, native Steamworks SDK for Achievements, Cloud Saves, Rich Presence, and Friends Lobby invites).
  2. Strip all ad SDKs and timers; convert all Rewarded Ad perks into gameplay unlocks, Season Pass milestones, and bonus challenges.
  3. Ship with **London + New York + Rio** (`R2-04`, `R2-05`), **Offline Solo Career / Grand Prix Mode** (bot worlds with zero internet required), **Daily Hot Shift** (`R2-03`), and **Cross-Play Online Multiplayer**.
  4. Execute **Steam Next Fest Demo** + seed keys to 50–100 arcade-racing / chaotic-multiplayer YouTube & TikTok creators (custom NFS cabs + poaching + big-air stunts are natural short-form clip material).

---

### - [ ] **R4-04 · Strategic Freeze on Advertiser Portal (`portal/`) Until 50k+ DAU**

- **Decision:** Keep `portal/` and Stripe billboard billing (`[[Advertising]]`) code-intact but **freeze all new feature/marketing work on it**.
- **Rationale:** Poki, GameDistribution, Y8, Discord, and Steam all prohibit third-party direct ad networks inside embeds (`billboards: "parody"`), and B2B billboard CPM sales at £2–£10 CPM require 100k+ daily web impressions on your own domain to beat $5k/mo. Revisit only after web/standalone traffic exceeds 50k DAU organically.

---

### Two Concrete Paths to $100k–$150k+ USD Net

| Path                                           | Channel Mix                                                                                                       | Realistic Volume Needed                                                                             | Expected Net Revenue                                                                            |
| ---------------------------------------------- | ----------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------- |
| **Path A: Poki Featured + Steam**              | 1. Poki Exclusive Web<br>2. Steam PC ($9.99)                                                                      | Poki: 2.0M–3.5M sessions (~$0.04–$0.06/session)<br>Steam: 10k–15k copies (~$6.50 net/copy)          | Poki: **$80k–$150k+**<br>Steam: **$65k–$100k**<br>**Total: $145k–$250k+**                       |
| **Path B: Multi-Portal Web + Discord + Steam** | 1. GameDistribution + Y8 + Playgama + Newgrounds/Kongregate<br>2. Discord Activities (IAP)<br>3. Steam PC ($9.99) | Web portals: 1.5M–2.5M sessions<br>Discord: ~400k–700k party players (IAP)<br>Steam: 10k–15k copies | Web: **$40k–$80k**<br>Discord: **$20k–$40k**<br>Steam: **$65k–$100k**<br>**Total: $125k–$220k** |

---

## 8. Completion Log

| Date       | Task ID          | Commit     | Metric Before → After                                                     | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               |
| ---------- | ---------------- | ---------- | ------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 2026-12-09 | `R1-01`          | —          | —                                                                         | Implemented 2-tier Drift Mini-Turbo physics, cyan/gold sparks, turbo audio/VFX, and tests                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| 2026-12-09 | `R0-07`          | `2dc9b6de` | —                                                                         | Replaced 5-step distance colours with `PASSENGER_HEX[passenger]`, shrank wire `CustomerTuple`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| 2026-12-09 | —                | `38d57022` | —                                                                         | Boost-only poaching overhaul: VIP/Crown instant yoink, regular £12+5c shakedowns, 0.75 s boost grace, glowing blue immunity shield                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| 2026-12-09 | —                | `aeb0adc4` | —                                                                         | Replaced 7 subtle items with 5 city superpowers (`juggernaut`, `magnet`, `shockwave`, `overdrive`, `freezeClock`) + holographic colour-coded pickups                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 2026-12-09 | `R0-08`          | `b2a7d5cf` | —                                                                         | Rank-gated passenger unlocks (`T1`–`T5`), snapshot/pickup gating, Private Party bypass, post-shift Rank-Up Intro Spotlight & first-pickup `NEW!` tag                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| 2026-12-10 | `R1-02`          | `6d6dbe17` | —                                                                         | Retuned all 11 cabs with a gentle earned-upgrade curve (`+4.2%`–`+7.0%` PI above best starter, capped `<= 1.085×`) + all 7 authoritative signature perks (`silentSneak`, `alleyRat`, `showOff`, `jingleMagnet`, `regenDrift`, `batteringRam`, `vipMagnet`), Garage/Results UI pills, tests & `Game Rules.md` update                                                                                                                                                                                                                                                                                                                                                                                                                                                 |
| 2026-12-10 | `R0-06`          | `a002fa50` | —                                                                         | Collapsed Home Showroom into 4 hubs (`drive`, `garage`, `friends`, `rewards`) + Garage subtabs + Rewards & Goals hub + notification dots, redesigned above-the-fold Results Card with single closest goal bar & single rewarded CTA + 844×390 landscape 2-col layout, synced GDD/Poki/Game Rules docs, added `resultsCard.test.ts` & updated `garageMenu.test.ts`                                                                                                                                                                                                                                                                                                                                                                                                   |
| 2026-12-10 | `R0-02`, `R0-03` | `79f3eada` | —                                                                         | Added 100% client-local Solo Practice (90 s, 0 Cab Coins, `"No coins"` hub badge) & automatic first-time 45 s Rookie Intro on `london-westminster` with background full `london` prefetch, scripted ~25 s Golden First Fare (~36 m ahead + non-blocking `.solo-cue` prompts), 6 ambient non-poaching AI bots, `Join Live London` 0-coin Results Card, tests & docs                                                                                                                                                                                                                                                                                                                                                                                                  |
| 2026-12-10 | `R0-01`, `R3-03` | `7ea790d2` | —                                                                         | Added ChromeOS / software-renderer / low-end GPU & RAM quality detection (`quality.ts`) + `FpsGuardrail` (`stage.ts` stepping down post-processing and shadows when sustained `p95 > 28 ms`), updated Monday Poki launch schedule (`Launch Plan.md`), added `019_telemetry.sql`, wired `firstDrive` quality + `rookieToLive` + rewarded ad telemetry (`wallet.ts`, `wheel.ts`, `metrics.ts`), extended `npm run metrics` with session duration buckets, D1/D7 cohorts, and quality percentiles (`report.ts`), and added unit + PGlite integration tests                                                                                                                                                                                                             |
| 2026-12-10 | `R0-09`          | `31546d47` | `.twcity.br` `13–19 MB` → `4.15–5.91 MB`                                  | Added `COMPACT_PACK_DISTRICTS`, `PACK_LEVEL_IDS`, `packLevelId()`, and `districtVisualCity()` (`DISTRICT_PACK_MARGIN = 150`); updated `citybake`, `CityStore`, `/api/cities/:id/pack/:quality`, `packCache`, and `preloader` to bake/serve dedicated `london-westminster` packs (`desktop` `5.91 MB`, `phone` `4.55 MB`, `low` `4.15 MB` `.br`); skipped off-district landmark GLBs in `cityModelsFor()` (`districtLandmarkModelNames`) and deferred `TRAFFIC_MODEL_FILES` (`traffic.glb`, `traffic_pack.glb`) when `{ traffic: false }` on `SoloRun` and `SchoolRun`                                                                                                                                                                                               |
| 2026-12-10 | `R1-08`          | `91167d1e` | —                                                                         | Added `ChaosOrbDirector` (`server/src/game/chaosOrb.ts`) spawning 5 asymmetric Quake-style Chaos Orbs (`pinballBomb`, `rushHour`, `coinShower`, `londonFog`, `driftStorm`) at fixed London landmark pedestals with 10 s spawn telegraph, 25 s live window, humans-only claim (+£75 bounty + full nitro), and 3 s "Brace!" wind-up; removed `pinball` from street parcels (`items.ts`), added Rush Hour `Traffic.setDensityScale()` (`traffic.ts`) and Coin Shower drops (`coins.ts`), wired wire protocol `ChaosOrbView`/`o` tuple (`shared/src/chaosOrb.ts`, `protocol.ts`), plus 3D `ChaosOrbBeacon`, smooth `Stage.setLondonFog()`, minimap diamond, stacked `.hud-banners`, and audio/shout cues (`markers.ts`, `stage.ts`, `minimap.ts`, `hud.ts`, `match.ts`) |
| 2026-12-10 | `R1-06`          | `f7debd61` | —                                                                         | Added `PodiumEntry` (`shared/src/protocol.ts`) + public wave `waveFinished` top-3 `shiftOver.podium` assembly (`simulation.ts`, private parties excluded); built live in-map Westminster 3D podium (`podiumStage.ts`, `podiumLayout.ts`, `streetPlacement.ts`, `match.ts`) on Great George Street facing Big Ben with standing out-of-car `PersonaFigure` winners on stepped `#2 · #1 · #3` plinths, red carpet, confetti, and driverless `buildCar` cabs drifting behind players (`#1` → `#2` → `#3` staggered entry with `SkidMarks` + `Particles` smoke); docked non-blocking `.results-card-podium` strip (`resultsCard.ts`, `modalLayer.ts`, `hud.ts`, `styles.css`) keeping **Next round** immediately active                                                 |
| 2026-12-10 | `R0-10`          | `39ae8697` | `WORLD_BOT_FILL` `20` → `30`; `11/11` client test files (`501/501`) green | Raised public room density (`MAX_PLAYERS_PER_WORLD = 60`, `WORLD_BOT_FILL = 30`) and verified all 11 previously failing client render/chatter test suites pass on `main`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
