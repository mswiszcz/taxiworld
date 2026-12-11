---
title: Improvement Loop
tags:
  - gdd
  - process
status: living
updated: 2026-12-07
---

# Improvement Loop

This note is what every improvement loop reads and updates. [[Game Design Document]] holds the stable intent and rarely changes. Numbers live in [[Game Rules]] and `shared/src/`.

## How a loop runs

1. Read [[Game Design Document]] (pillars, anti-goals) and this note.
2. Pick the top unblocked backlog item; state which pillar it serves.
3. Measure the "better" checklist before the change (baseline). Run `npm run metrics -- --days 7` for the baseline. Visual match stays manual (screenshot review).
4. Build it on a feature branch; update [[Game Rules]] / architecture notes in the same change.
5. Measure again; record before/after in the Loop log below.
6. Update the backlog (tick, re-rank, add what you discovered). If the change alters intent, update the GDD too.

## What "better" means

| Signal                                                                                       | Why it matters (pillar)  | How to measure                                       |
| -------------------------------------------------------------------------------------------- | ------------------------ | ---------------------------------------------------- |
| Time to first drive (target ≤ 5 s from landing to car moving)                                | "Drive within 5 seconds" | Time from page load to first `input` with throttle.  |
| Contested fares per shift (how often ≥ 2 cabs head for the same customer or a poach happens) | ".io competition"        | Server events: pickups lost to another cab, poaches. |
| Tips per minute while carrying                                                               | "Show-off driving pays"  | `tip` events / carrying minutes.                     |
| Next-shift rate (share of results cards followed by another shift)                           | Replayability            | `startShift` after `shiftOver`.                      |
| Crowd density (cabs within 150 m of the player, on average)                                  | "Crowded, not lonely"    | Snapshot sampling.                                   |
| Visual match (side-by-side screenshot vs `docs/gdd/reference/*.png`)                         | Art identity             | Screenshot review.                                   |

> [!info] Instrumentation
> Built (backlog item 1). The metric signals above come from `npm run metrics`, see [[Server#Metrics]]. Visual match is still a manual check.

## Backlog

| #   | Item                                                                                                                                                                                                                                            | Pillar / goal                    | Status          | Notes                                                                                                                    |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- | --------------- | ------------------------------------------------------------------------------------------------------------------------ |
| 1   | Instrument the "better" signals (events/metrics above)                                                                                                                                                                                          | Prerequisite for measuring loops | `done`          | `shift_metrics`, `client_metrics` first-drive, `npm run metrics`.                                                        |
| 2   | Wallet and in-game currency: street coins go to the wallet instead of shift money; shift-end payout by licence grade and placement (S best)                                                                                                     | Economy                          | `done`          | Cab Coins. Payout and coin values are in code (`WALLET`).                                                                |
| 3   | Guests earn, keep and spend under a guest id; registering or logging in moves it to the account                                                                                                                                                 | Economy                          | `done`          | Guest handover on register and login moves wallet, challenges, school, passport, shop items and persona.                 |
| 4   | Challenges: 3 dailies, weeklies, city-specific; within-shift and long goals; HUD tracker ("Deliver 3 passengers 2/3"); reward style, never grind                                                                                                | Replayability                    | `done`          | 3 daily + 3 weekly, plus one mission per shift. City-specific goals not built.                                           |
| 5   | Cosmetics shop: paint, liveries, roof signs, trails, horns, persona pieces, emotes. Bought with Cab Coins only                                                                                                                                  | Metaprogression                  | `done`          | Shop and cosmetics built. Emotes not built.                                                                              |
| 6   | Tuning parts (body kit, suspension, engine): sidegrades: each part trades one strength for one weakness and never raises the car's overall performance index; earn-only, never sold for cash                                                    | Metaprogression                  | `cut`           | Removed completely so the car editor stays purely visual (`022_drop_tuning.sql`).                                        |
| 7   | Weekly city rotation: one live city for everyone, switches weekly                                                                                                                                                                               | Cities                           | `after release` |                                                                                                                          |
| 8   | Community city vote: shortlist, vote during the week; voting is a challenge that pays currency                                                                                                                                                  | Cities                           | `after release` |                                                                                                                          |
| 9   | Generate the next cities with `npm run mapgen -- <city>`: San Francisco (hills/jumps), New York (traffic density), then Tokyo, Rio, Paris. Per city: `tools/mapgen/cities.ts` config, hotspot landmark ids, regional elevation attribution line | Cities                           | `after release` |                                                                                                                          |
| 10  | Per-city hero landmarks and flavour packs (SF cable cars, NY hot-dog carts and yellow traffic, etc.)                                                                                                                                            | Cities                           | `after release` | A city can ship voteable without them.                                                                                   |
| 11  | Louder style feedback: bigger tip popups, combo counter, "drop-off" celebration, passenger leap-in/leap-out, cheering crowds                                                                                                                    | "Show-off driving pays"          | `todo`          | Reference images.                                                                                                        |
| 12  | Nitro meter (seen in `sf-dropoff.png`): extends Dash, refilled by tips                                                                                                                                                                          | Feel                             | `done`          | Decided: nitro extends Dash. See [[Game Rules#Nitro]].                                                                   |
| 13  | Docs debt: keep [[Game Rules]] tip names in sync with `shared/src/constants.ts` labels                                                                                                                                                          | Docs                             | `done`          | Synced 2026-11-23 (Drift, Close Shave, Air Time).                                                                        |
| 14  | Maybe later: lap/position race mode (seen in `ny-downtown-rush.png`)                                                                                                                                                                            | Not core                         | `todo`          |                                                                                                                          |
| 15  | Premium currency and real-money checkout: buys cosmetics only                                                                                                                                                                                   | Metaprogression                  | `todo`          | Needs a payment provider decision and credentials. Not started.                                                          |
| 16  | Landmark passport: a stamp per landmark delivered to, gold for Speedy; marked customers                                                                                                                                                         | Metaprogression                  | `done`          | Coins paid at shift save. See [[Game Rules#Passport]].                                                                   |
| 17  | Real shortcuts: seven named set pieces in London, each with signs, a Shortcut tip and a minimap line                                                                                                                                            | Driving                          | `done`          | See [[Game Rules#Shortcuts]].                                                                                            |
| 18  | Unlockable cabs: paid cabs bought with Cab Coins, no career licence; every paid cab is a sidegrade                                                                                                                                              | Metaprogression                  | `done`          | Cabs are shop items (`CARS[id].price`). Sidegrade band enforced by `shared/src/roster.test.ts`. See [[Game Rules#Shop]]. |

## Open design questions

- Currency rates, shop prices and challenge reward sizes. They are tuning values in code; change them with a balance check.
- Vote shortlist size and how a city qualifies.
- **Drop-off approach shield (100 m / 3 s):** Currently built-in for all cabs (`hasDropoffShield` in `server/src/game/poaching.ts`). Decide whether to keep it universal or gate it as a Tier-X progression perk or equippable car upgrade.

## Phase 0 baseline scorecard

The look baseline for the [[Low-Poly Fidelity Plan]], captured on 2026-12-05 at commit `d2884c5` (branch `feat/fidelity-phase0`). Every later fidelity phase re-runs it and records the change here.

**How to re-run.** With `npm run dev` up, `npm run art:capture` drives agent-browser through every preset × fx × profile at 1600 × 900 and writes `<shot>[-<fx>]-<profile>.png` plus `metrics.json` (the `__camera.look()` metrics, probes and `__camera.stats` of each frame) to `tools/art/captures/<time>-<sha>/` (gitignored). Options: `--url`, `--shots corner,pickup,traffic`, `--fx none,drift`, `--profiles desktop,phone,low`, `--session`, `--out`. `npm run art:diff -- <before> <after> [--reference <dir>]` prints per-image RMSE (0–1) and the changed-pixel share, writes `diff.json` and one 3-up contact sheet per image (reference | before | after, 800 × 450 panels) to `<after>/diff/`. The reference panel is `<dir>/<shot>.png`, grey when missing; this run used `docs/gdd/reference/london-pickup.png` for corner and pickup, `ny-downtown-rush.png` for traffic and `sf-big-air.png` for air. A pixel counts as changed when a channel moves by more than 3 levels: separate SwiftShader browser sessions differ by 1–3 levels on about 8 % of the desktop frame (GTAO), which is noise. Two loads in one session differ in 0.03–0.04 % of pixels.

> [!warning] Pickup moved on 2026-12-06
> The `pickup` preset camera stood at (43, −493), inside building 293's footprint, so that building's walls were culled from inside and only its ledges showed. It now stands at (40, −493) on the pavement of the same road, facing the same terrace. Pickup frames and metrics captured before the commit that moved it are not comparable with later ones. `client/src/dev/cameraShots.test.ts` checks that no preset camera stands inside a building footprint.

**Remote run.** `npm run remote:capture` does the same run on the homelab box, with no local dev server, on its GPU. `renderer.txt` lands next to the PNGs and `metrics.json` and names the renderer. The SwiftShader noise figures above do not apply to GPU runs, and runs from different renderers are not comparable. See [[Remote Offload]]. On the GPU two runs of one commit are identical (0.00 % changed pixels), so take the before-set by capturing the base commit: `npm run remote:capture -- <base sha>`.

**Scoring.** Rows 1–6 and 10 of the [[Fidelity Gap - Art Direction#Look scorecard]], scored 3 = target, 1 = fail line, 2 = between. Rows 1, 2 and 5 come from the crop metrics; row 5 ignores the accent-hue count. Row 3 is 1 when a road or wall probe is under L 0.15, 3 when 3–10 % of the crop is dark and every road and wall probe is ≥ 0.30, else 2. Row 4 is 1 when lit asphalt is under 0.30 or navy (blue channel 20 levels over red). Row 6 uses the cab box height (photo-preset target 45–55 %) and cab side minus lit asphalt for ΔL. Row 10 is scored by eye. Air has no road, so row 4 is left out. GPU pass times are `—`: headless Chrome on SwiftShader has no `EXT_disjoint_timer_query_webgl2`, so the costs here are draw calls and triangles only. Measure GPU time on a real browser with `__camera.stats.gpu`.

### Metrics and cost

| Preset  | Profile | Median L | p95 L | L > 0.85 | L < 0.15 | Sat > 0.5 | Cab h × w   | Calls | Triangles | GPU ms |
| ------- | ------- | -------- | ----- | -------- | -------- | --------- | ----------- | ----- | --------- | ------ |
| corner  | desktop | 0.25     | 0.63  | 0.0 %    | 4.7 %    | 14.3 %    | 23 % × 20 % | 239   | 1.82 M    | —      |
| corner  | phone   | 0.26     | 0.64  | 0.0 %    | 4.1 %    | 14.7 %    | 23 % × 20 % | 219   | 1.61 M    | —      |
| corner  | low     | 0.40     | 0.73  | 0.8 %    | 3.2 %    | 10.4 %    | 23 % × 20 % | 140   | 1.27 M    | —      |
| pickup  | desktop | 0.39     | 0.63  | 0.1 %    | 13.4 %   | 27.6 %    | 25 % × 22 % | 228   | 1.83 M    | —      |
| pickup  | phone   | 0.39     | 0.63  | 0.0 %    | 12.7 %   | 26.3 %    | 25 % × 22 % | 209   | 1.65 M    | —      |
| pickup  | low     | 0.44     | 0.75  | 0.1 %    | 11.9 %   | 25.7 %    | 25 % × 22 % | 137   | 1.33 M    | —      |
| traffic | desktop | 0.49     | 0.84  | 4.0 %    | 4.7 %    | 31.4 %    | 25 % × 22 % | 223   | 1.84 M    | —      |
| traffic | phone   | 0.50     | 0.84  | 4.0 %    | 4.1 %    | 30.7 %    | 25 % × 22 % | 199   | 1.58 M    | —      |
| traffic | low     | 0.52     | 0.85  | 4.5 %    | 3.7 %    | 27.9 %    | 25 % × 22 % | 135   | 1.30 M    | —      |
| air     | desktop | 0.53     | 0.86  | 6.3 %    | 0.9 %    | 49.6 %    | 10 % × 13 % | 248   | 1.94 M    | —      |
| air     | phone   | 0.59     | 0.86  | 6.6 %    | 0.7 %    | 42.2 %    | 10 % × 13 % | 222   | 1.62 M    | —      |
| air     | low     | 0.62     | 0.86  | 6.6 %    | 0.5 %    | 20.1 %    | 10 % × 13 % | 146   | 1.26 M    | —      |

### Probes (`hex` and luma)

| Preset  | Profile | Asphalt lit    | Asphalt shade  | Pavement lit   | Wall sun       | Wall shade     | Sky zenith     | Cab roof       | Cab side       |
| ------- | ------- | -------------- | -------------- | -------------- | -------------- | -------------- | -------------- | -------------- | -------------- |
| corner  | desktop | `#273047` 0.19 | `#222C44` 0.17 | `#727682` 0.46 | `#A3A276` 0.62 | —              | `#7E9EDF` 0.61 | `#655615` 0.33 | `#856D0B` 0.42 |
| corner  | phone   | `#273047` 0.19 | `#222C44` 0.17 | `#727682` 0.46 | `#A3A276` 0.62 | —              | `#7E9EDF` 0.61 | `#665A16` 0.34 | `#856D0B` 0.42 |
| corner  | low     | `#615D63` 0.37 | `#605C63` 0.37 | `#C3B7B0` 0.73 | `#A2A177` 0.62 | —              | `#8CACF0` 0.67 | `#655A1A` 0.34 | `#836C11` 0.42 |
| pickup  | desktop | `#2D364D` 0.21 | `#303A52` 0.23 | `#7B7E8A` 0.50 | `#6886A4` 0.51 | —              | `#C5D6ED` 0.83 | `#836A2F` 0.42 | `#66530D` 0.32 |
| pickup  | phone   | `#2D364D` 0.21 | `#2F3952` 0.22 | `#7B7E8A` 0.50 | `#6886A4` 0.51 | —              | `#C5D6ED` 0.83 | `#836C31` 0.43 | `#69550E` 0.33 |
| pickup  | low     | `#6B676D` 0.41 | `#6D696E` 0.42 | `#CABDB4` 0.75 | `#6986A2` 0.51 | —              | `#C9D9F0` 0.84 | `#7C6835` 0.41 | `#675513` 0.33 |
| traffic | desktop | `#5D5960` 0.35 | —              | `#B0A591` 0.65 | `#80704A` 0.44 | `#413C2D` 0.24 | `#1B7EF5` 0.45 | `#8E7222` 0.45 | `#CC960F` 0.60 |
| traffic | phone   | `#5D5960` 0.35 | —              | `#B3A893` 0.66 | `#82734D` 0.45 | `#423C2E` 0.24 | `#1B7EF5` 0.45 | `#907323` 0.45 | `#CC970F` 0.60 |
| traffic | low     | `#615D63` 0.37 | —              | `#C4B8A3` 0.73 | `#837451` 0.46 | `#474233` 0.26 | `#217FF1` 0.45 | `#897028` 0.44 | `#C89616` 0.59 |
| air     | desktop | —              | —              | `#BFB3A9` 0.71 | `#F0DA94` 0.85 | —              | `#1981E3` 0.45 | —              | `#E0A400` 0.65 |
| air     | phone   | —              | —              | `#C0B3A9` 0.71 | `#F0DA94` 0.85 | —              | `#1981E3` 0.45 | —              | `#E0A400` 0.65 |
| air     | low     | —              | —              | `#CFC2B7` 0.77 | `#EDD896` 0.85 | —              | `#218CF1` 0.49 | —              | `#DCA408` 0.65 |

### Scores (rows 1–6 and 10)

| Preset  | Profile | 1 Key | 2 Highlights | 3 Darks | 4 Road | 5 Saturation | 6 Hero cab | 10 Depth | Sum (of 21) |
| ------- | ------- | ----- | ------------ | ------- | ------ | ------------ | ---------- | -------- | ----------- |
| corner  | desktop | 1     | 1            | 2       | 1      | 1            | 1          | 2        | 9 / 21      |
| corner  | phone   | 1     | 1            | 2       | 1      | 1            | 1          | 2        | 9 / 21      |
| corner  | low     | 2     | 2            | 3       | 2      | 1            | 1          | 2        | 13 / 21     |
| pickup  | desktop | 2     | 1            | 2       | 1      | 2            | 1          | 2        | 11 / 21     |
| pickup  | phone   | 2     | 1            | 2       | 1      | 2            | 1          | 2        | 11 / 21     |
| pickup  | low     | 3     | 2            | 2       | 2      | 2            | 1          | 2        | 14 / 21     |
| traffic | desktop | 3     | 3            | 2       | 2      | 3            | 1          | 3        | 17 / 21     |
| traffic | phone   | 3     | 3            | 2       | 2      | 3            | 1          | 3        | 17 / 21     |
| traffic | low     | 3     | 3            | 2       | 2      | 2            | 1          | 3        | 16 / 21     |
| air     | desktop | 3     | 3            | 2       | —      | 2            | 1          | 2        | 13 / 18     |
| air     | phone   | 2     | 3            | 2       | —      | 2            | 1          | 2        | 12 / 18     |
| air     | low     | 2     | 3            | 2       | —      | 1            | 1          | 2        | 11 / 18     |

**What the baseline says.**

- Desktop and phone score the same. Phone draws about 10 % fewer triangles and skips GTAO and bloom.
- Corner and pickup fail on key, highlights and road: the asphalt is navy at L 0.19–0.21 against the 0.38–0.48 target.
- Traffic is closest to the target (17/21). Its cab is the only hero problem.
- The cab is 23–25 % of frame height in every preset against 45–55 %: row 6 fails everywhere. Air frames the cab at 10 % on purpose, to show the ramp.
- Low, which has no post chain, renders the asphalt lilac-grey (`#615D63`, L 0.37) and scores 3–4 points higher on corner and pickup.
- **Root cause of the navy road (found in Phase 1):** not the post chain. The corner and pickup cameras look almost into the south-west sun, and the "sunlit" asphalt and pavement probes sat in real building shadow. `low` has no shadow map, so it lights the same ground with the full sun. Evidence on the same frames: desktop with the composer bypassed (direct render) still reads `#2A3349` 0.20; desktop with `castShadow` off reads `#5F5C62` 0.36; phone pickup goes 0.21 → 0.40 with `castShadow` off. The post chain moves road probes by ≤ 0.02 (the vignette darkens the sky corner probe). The navy hue and the crush come from the shade light: a near-white hemisphere fill at 1.6, the blue sky environment at 0.26, a dark road albedo and Neutral's toe. The Phase 1 rig fixes that. The corner and pickup probe boxes now sit on ground that is lit or shaded as named (see [[Client#Look metrics]]), so their Phase 0 `sunlitAsphalt` and `sunlitPavement` values are shade values.

### Phase 1 light track (before → after)

Track L of [[Low-Poly Fidelity Plan#Phase 1 · Light, value and framing (about 1.5 weeks; biggest win per hour)]]: the dark-road root cause, the graded tone curve, the daylight rig, sky reflections, aerial perspective and lamp glow, measured alone on branch `p1-light` (the wall, ground and camera tracks are not in these numbers). Both runs use the corrected probe boxes; "before" is `bbbfd1d` plus that fix. Calls drop by 3–4 on every frame: the own cab's four halo sprites become one shared layer.

| Preset  | Profile | Median L    | p95 L       | L > 0.85    | L < 0.15      | Sat > 0.5     | Calls     |
| ------- | ------- | ----------- | ----------- | ----------- | ------------- | ------------- | --------- |
| corner  | desktop | 0.25 → 0.35 | 0.63 → 0.75 | 0.0 → 0.4 % | 4.7 → 3.6 %   | 14.3 → 13.7 % | 239 → 236 |
| corner  | phone   | 0.26 → 0.35 | 0.64 → 0.75 | 0.0 → 0.4 % | 4.1 → 3.4 %   | 14.7 → 13.2 % | 219 → 215 |
| corner  | low     | 0.40 → 0.49 | 0.73 → 0.81 | 0.8 → 1.2 % | 3.2 → 3.4 %   | 10.4 → 12.9 % | 140 → 137 |
| pickup  | desktop | 0.39 → 0.48 | 0.63 → 0.72 | 0.1 → 0.5 % | 13.4 → 11.7 % | 27.6 → 23.3 % | 228 → 225 |
| pickup  | phone   | 0.39 → 0.44 | 0.63 → 0.73 | 0.0 → 0.5 % | 12.7 → 11.6 % | 26.3 → 23.6 % | 209 → 205 |
| pickup  | low     | 0.44 → 0.51 | 0.75 → 0.83 | 0.1 → 0.7 % | 11.9 → 11.2 % | 25.7 → 23.7 % | 137 → 134 |
| traffic | desktop | 0.49 → 0.55 | 0.84 → 0.88 | 4.0 → 7.8 % | 4.7 → 3.6 %   | 31.4 → 34.7 % | 223 → 220 |
| traffic | phone   | 0.50 → 0.56 | 0.84 → 0.88 | 4.0 → 7.8 % | 4.1 → 3.3 %   | 30.7 → 34.2 % | 199 → 195 |
| traffic | low     | 0.52 → 0.56 | 0.85 → 0.88 | 4.5 → 8.1 % | 3.7 → 3.3 %   | 27.9 → 34.1 % | 135 → 132 |

| Preset  | Profile | Asphalt lit                     | Asphalt shade                   | Pavement lit                    | Pavement shade                  | Wall sun                        | Wall shade                      | Sky zenith                      | Cab side                        |
| ------- | ------- | ------------------------------- | ------------------------------- | ------------------------------- | ------------------------------- | ------------------------------- | ------------------------------- | ------------------------------- | ------------------------------- |
| corner  | desktop | `#636066` 0.38 → `#87747E` 0.47 | `#222C44` 0.17 → `#4B4767` 0.29 | `#B3A8A1` 0.67 → `#E4C5B3` 0.79 | `#727682` 0.46 → `#A398A4` 0.61 | `#A3A276` 0.62 → `#DAB973` 0.73 | —                               | `#7E9EDF` 0.61 → `#8DB3FF` 0.69 | `#856D0B` 0.42 → `#CDAF3C` 0.68 |
| corner  | phone   | `#625E65` 0.37 → `#85727C` 0.47 | `#222C44` 0.17 → `#4B4767` 0.29 | `#B2A7A1` 0.66 → `#E3C4B3` 0.79 | `#727682` 0.46 → `#A499A4` 0.61 | `#A3A276` 0.62 → `#DAB973` 0.73 | —                               | `#7E9EDF` 0.61 → `#8DB3FF` 0.69 | `#856D0B` 0.42 → `#CBAD3D` 0.67 |
| corner  | low     | `#646167` 0.38 → `#84717B` 0.46 | `#605C63` 0.37 → `#806E78` 0.45 | `#C0B5AE` 0.72 → `#E4C4B3` 0.79 | `#C3B7B0` 0.73 → `#E7C7B6` 0.80 | `#A2A177` 0.62 → `#DAB873` 0.73 | —                               | `#8CACF0` 0.67 → `#8DB3FF` 0.69 | `#836C11` 0.42 → `#CBAD3D` 0.67 |
| pickup  | desktop | —                               | `#303A52` 0.23 → `#595372` 0.34 | —                               | `#7B7E8A` 0.50 → `#AA9EA8` 0.63 | `#6886A4` 0.51 → `#8D99AF` 0.60 | —                               | `#C5D6ED` 0.83 → `#D1E1F9` 0.88 | `#67530D` 0.32 → `#967719` 0.47 |
| pickup  | phone   | —                               | `#2F3952` 0.22 → `#575272` 0.33 | —                               | `#7B7E8A` 0.50 → `#AA9EA8` 0.63 | `#6886A4` 0.51 → `#8C99AF` 0.60 | —                               | `#C5D6ED` 0.83 → `#D1E1F9` 0.88 | `#69550E` 0.33 → `#99781A` 0.47 |
| pickup  | low     | —                               | `#6D696E` 0.42 → `#8C777F` 0.49 | —                               | `#CABDB4` 0.75 → `#F0CDBA` 0.83 | `#6986A2` 0.51 → `#8C99AF` 0.60 | —                               | `#C9D9F0` 0.84 → `#D1E1F9` 0.88 | `#675513` 0.33 → `#99781A` 0.47 |
| traffic | desktop | `#5D5960` 0.35 → `#826F7A` 0.45 | —                               | `#B0A591` 0.65 → `#E4BE94` 0.76 | —                               | `#7F704A` 0.44 → `#B08149` 0.53 | `#413C2D` 0.24 → `#664B31` 0.31 | `#1B7EF5` 0.45 → `#1B83FF` 0.46 | `#CC960F` 0.60 → `#FAC141` 0.77 |
| traffic | phone   | `#5D5960` 0.35 → `#826F7A` 0.45 | —                               | `#B3A893` 0.66 → `#E8C297` 0.78 | —                               | `#82734D` 0.45 → `#B3844B` 0.54 | `#423C2E` 0.24 → `#674C32` 0.31 | `#1B7EF5` 0.45 → `#1B83FF` 0.46 | `#CC970F` 0.60 → `#F9C041` 0.76 |
| traffic | low     | `#615D63` 0.37 → `#826F7A` 0.45 | —                               | `#C4B8A3` 0.73 → `#EBC498` 0.79 | —                               | `#837451` 0.46 → `#B3844B` 0.54 | `#474233` 0.26 → `#664B31` 0.31 | `#217FF1` 0.45 → `#1B83FF` 0.46 | `#C89616` 0.59 → `#F9C041` 0.76 |

**What changed.**

- Phone now matches desktop within ΔE 1.6 on every lit probe except the cab roof (3.6–4.1, desktop's GTAO darkens it), with one render pass and no composer. Low matches desktop within ΔE 2.3 on every probe that is sunlit on desktop; it was 4.8–7.1 on pavement and 5.4 on sky. Low's shaded probes still read sunlit ground because low has no shadow map (static shadows are Phase 5, D9).
- Road value is on target everywhere: lit 0.45–0.47, shade 0.29–0.34 in the palette's blue-violet (`#4B4767`, `#595372` against `#5A5470`). The cab side gains 0.17–0.26 and is now 0.21–0.32 over lit asphalt where the cab is lit.
- Still short: p95 and the bright share on corner and pickup (0.72–0.75 and 0.4–0.5 %), because both look into the sun and most of their frame is shade; and the saturated share on corner (13 %), where the olive walls belong to the wall track. Traffic meets rows 1, 2 and 5.

### Phase 1 integrated scorecard

All four Phase 1 tracks, the review fixes and the visual pass (integration head on branch `p1-visual`), against `bbbfd1d`. Both builds were captured on a **real GPU** (headed Chrome for Testing, ANGLE Metal, Apple M3 Pro), because SwiftShader draws the storefronts as noise and inflates pickup's dark share by about 2 points. The visual pass raised the sun from about 38° to 53° (`SUN_DIRECTION`), made it paler (`#FFE0B8`), set the fill to 2.75 with a slightly darker warm bounce (`#BFA07F`), darkened the road 5 % and the pavement 2 % and halved the paving warmth. It also moved corner's shaded-asphalt probe into the new building shadow, and turned pickup's pavement probe into a sunlit one. Scoring as above, with metrics rounded to two decimals; row 4 calls a road probe navy only below hue 235°, and on low the shaded probes count as lit ground. Images, probes, shimmer and the phone checklist are in [[Phase 1 Review]].

| Preset  | Profile | 1 Key     | 2 Highlights | 3 Darks   | 4 Road    | 5 Saturation | 6 Hero cab | 10 Depth  | Sum              |
| ------- | ------- | --------- | ------------ | --------- | --------- | ------------ | ---------- | --------- | ---------------- |
| corner  | desktop | 1 → **3** | 1 → **3**    | 2 → **3** | 1 → **3** | 1            | 1          | 2 → **3** | 9 → **17** / 21  |
| corner  | phone   | 1 → **3** | 1 → **3**    | 2 → **3** | 1 → **3** | 1            | 1          | 2 → **3** | 9 → **17** / 21  |
| corner  | low     | 2 → **3** | 2 → **3**    | 3         | 2 → **3** | 1            | 1          | 2 → **3** | 13 → **17** / 21 |
| pickup  | desktop | 2 → **3** | 1 → **3**    | 2 → **3** | 1 → **3** | 2            | 1          | 2 → **3** | 11 → **18** / 21 |
| pickup  | phone   | 2 → **3** | 1 → **3**    | 2 → **3** | 1 → **3** | 2            | 1          | 2 → **3** | 11 → **18** / 21 |
| pickup  | low     | 3         | 2 → **3**    | 2 → **3** | 3         | 2            | 1          | 2 → **3** | 15 → **18** / 21 |
| traffic | desktop | 3         | 3            | 2 → **3** | 2 → **3** | 3            | 1          | 3         | 17 → **19** / 21 |
| traffic | phone   | 3 → **2** | 3            | 2 → **3** | 2 → **3** | 3            | 1          | 3         | 17 → **18** / 21 |
| traffic | low     | 3 → **2** | 3 → **2**    | 2         | 2 → **3** | 2 → **3**    | 1          | 3         | 16 → **16** / 21 |
| air     | desktop | 3 → **2** | 3 → **2**    | 2         | —         | 2            | 1          | 2         | 13 → **11** / 18 |
| air     | phone   | 2         | 3 → **2**    | 2         | —         | 2            | 1          | 2         | 12 → **11** / 18 |
| air     | low     | 2         | 3 → **2**    | 2         | —         | 1 → **2**    | 1          | 2         | 11 → **11** / 18 |

| Preset  | Profile | Median L    | p95 L       | L > 0.85       | L < 0.15        | Sat > 0.5       | Calls     | Triangles       | GPU ms      |
| ------- | ------- | ----------- | ----------- | -------------- | --------------- | --------------- | --------- | --------------- | ----------- |
| corner  | desktop | 0.26 → 0.50 | 0.63 → 0.83 | 0.0 % → 3.2 %  | 4.6 % → 3.4 %   | 14.2 % → 10.6 % | 239 → 230 | 1.82 M → 0.95 M | 28.1 → 19.2 |
| corner  | phone   | 0.26 → 0.50 | 0.64 → 0.83 | 0.0 % → 3.1 %  | 3.9 % → 3.3 %   | 14.7 % → 11.0 % | 219 → 209 | 1.61 M → 0.77 M | 7.6 → 4.5   |
| corner  | low     | 0.40 → 0.49 | 0.73 → 0.84 | 0.8 % → 3.2 %  | 3.1 % → 3.3 %   | 10.3 % → 10.7 % | 140 → 134 | 1.27 M → 0.51 M | 3.9 → 4.0   |
| pickup  | desktop | 0.39 → 0.55 | 0.63 → 0.85 | 0.1 % → 6.2 %  | 12.4 % → 10.0 % | 24.8 % → 24.7 % | 228 → 219 | 1.83 M → 0.90 M | 29.6 → 19.7 |
| pickup  | phone   | 0.40 → 0.54 | 0.63 → 0.85 | 0.0 % → 5.8 %  | 11.7 % → 9.8 %  | 23.5 % → 24.4 % | 209 → 200 | 1.65 M → 0.76 M | 7.7 → 4.8   |
| pickup  | low     | 0.44 → 0.52 | 0.75 → 0.85 | 0.1 % → 6.3 %  | 10.2 % → 9.4 %  | 22.6 % → 24.4 % | 137 → 133 | 1.33 M → 0.54 M | 3.8 → 3.7   |
| traffic | desktop | 0.49 → 0.55 | 0.84 → 0.88 | 4.0 % → 8.5 %  | 4.6 % → 3.3 %   | 31.3 % → 34.4 % | 223 → 219 | 1.84 M → 1.18 M | 20.4 → 18.4 |
| traffic | phone   | 0.50 → 0.56 | 0.84 → 0.88 | 3.9 % → 8.6 %  | 4.1 % → 3.0 %   | 30.6 % → 33.7 % | 199 → 193 | 1.58 M → 0.87 M | 6.9 → 4.6   |
| traffic | low     | 0.52 → 0.56 | 0.85 → 0.88 | 4.5 % → 9.2 %  | 3.6 % → 2.9 %   | 27.8 % → 33.5 % | 135 → 132 | 1.30 M → 0.60 M | 3.4 → 4.0   |
| air     | desktop | 0.53 → 0.58 | 0.86 → 0.89 | 6.2 % → 12.2 % | 0.9 % → 0.8 %   | 49.6 % → 58.9 % | 248 → 242 | 1.94 M → 1.32 M | —           |
| air     | phone   | 0.59 → 0.64 | 0.86 → 0.89 | 6.5 % → 13.9 % | 0.7 % → 0.7 %   | 42.3 % → 52.8 % | 222 → 217 | 1.62 M → 0.95 M | —           |
| air     | low     | 0.61 → 0.65 | 0.86 → 0.89 | 6.6 % → 14.2 % | 0.5 % → 0.6 %   | 20.1 % → 52.2 % | 146 → 143 | 1.26 M → 0.57 M | —           |

**What changed.**

- The gate passes: rows 1–4 and 10 are 3 on corner and pickup on desktop, phone and low, and phone renders one pass. Some values sit at the edge: pickup desktop median 0.548 and darks 10.0 %, corner phone highlights 3.1 %, corner shaded road 0.299.
- The higher sun put most of the corner and pickup street in sunlight. That was the missing highlight energy: p95 went from 0.63 to 0.83–0.85.
- Traffic and air are now overbright (air median 0.59–0.65, 13–15 % above 0.85). Sunlit pavements and roofs sit at L 0.85, and corner and pickup need them there.
- Rows 5 (corner saturation) and 6 (hero cab size, by decision) still fail.
- GPU time fell about 32 % on desktop and 40 % on phone; triangles roughly halved.

## Phase 3 baseline

The starting state for Phase 3 of the [[Low-Poly Fidelity Plan]] ("A street worth driving"), captured on 2026-12-06 at `d292307` (Phase 2 merged). Its gate is scorecard rows 5, 8 and 9 at 3, plus a frame-cost check. Rows 8 and 9 had never been scored.

**How it was captured.** `npm run remote:capture -- d292307` on the homelab box (see [[Remote Offload]]): corner, pickup, traffic and air on desktop, and corner on phone and low, 1600 × 900. Renderer: `ANGLE (AMD, Vulkan 1.4.305 (AMD Radeon Graphics (RADV GFX1201)), radv)`. This is not the Apple M3 Pro of the Phase 1 numbers and not SwiftShader, so compare only against captures from the same renderer. A first local SwiftShader capture was abandoned (the Mac was overloaded) but showed pickup's storefronts as dither noise, as in [[#Phase 1 integrated scorecard]]; the GPU frame has none. PNGs stay in `tools/art/captures/` (gitignored). Reference copies: `docs/art/fidelity/phase3/baseline-<preset>.jpg`.

**Scoring.**

- Row 5 is the `saturatedShare` of the crop metrics, scored as in Phase 0: 3 = 30–40 %, 1 = under 22 %, 2 between and above 40 %. The accent-hue count is not measured.
- Rows 8 and 9 are judged by eye on the 1600 × 900 frame, because no metric for either exists and none is invented here. A still frame cannot show shimmer, so row 8 only catches detail that is visibly finer than the 4 px period or visible grime. Row 9 takes the worse of its two halves.

### Rows 5, 8 and 9 (desktop)

| Preset  | Sat > 0.5 | 5 Saturation | 8 Surface calm | 9 Rhythm | Reason for 8 and 9                                                                                                                                                                               |
| ------- | --------- | ------------ | -------------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| corner  | 10.0 %    | 1            | 2              | 1        | 8: a thin dashed line runs across the left façade, a visible artefact. 9: one cream slab repeats the same window 25+ times along the street; colours are cream, pink and brick, so 3 in view.    |
| pickup  | 24.0 %    | 2            | 3              | 1        | 8: clean on GPU, the shopfront art is busy but every period is over 4 px. 9: the pale blue block repeats one upper window about 12 times; shopfronts and the sandstone hall vary, so 4+ colours. |
| traffic | 33.9 %    | 3            | 3              | 1        | 8: far window grids sit around 8–10 px, no noise. 9: the red block shows one bay about 14 times and the cream block about 16; red, cream, sandstone and grey give 4 colours.                     |
| air     | 58.9 %    | 2            | 3              | 1        | 8: flat grass and trees, calm. 9: the cream block behind the ramp repeats one window about 13 times; 4 colours in view. Saturation is above the band (grass and sky), so row 5 is 2, not 3.      |

For the gate: row 5 needs corner and pickup up from 10 % and 24 %. Row 8 needs the corner artefact gone and must stay 3 when the ledge and sign detail lands. Row 9 is 1 on all four, and the target is at most 5 identical bays.

### Cost

Calls and triangles come from `__camera.stats`. GPU ms are the timer-query passes (scene, bloom, output) on the AMD box. They are not comparable to the Phase 1 Metal values, and bloom varies a lot between frames (0.16–1.9 ms), so treat the sum as indicative only. No phone or low frame time has been measured on a real device.

| Preset  | Profile | Calls | Triangles | GPU ms (scene / bloom / output) |
| ------- | ------- | ----- | --------- | ------------------------------- |
| corner  | desktop | 222   | 0.95 M    | 0.73 / 1.77 / 0.03              |
| corner  | phone   | 205   | 0.77 M    | 0.55 (one pass, no bloom)       |
| corner  | low     | 132   | 0.51 M    | 0.40 (one pass, no bloom)       |
| pickup  | desktop | 211   | 0.90 M    | 0.66 / 0.16 / 0.03              |
| traffic | desktop | 211   | 1.18 M    | 0.79 / 1.91 / 0.03              |
| air     | desktop | 234   | 1.32 M    | 0.78 / 0.15 / 0.03              |

The plan expects Phase 3 to add 0.6–0.9 M desktop triangles on these frames of 0.9–1.3 M.

### Street counts (by eye, desktop)

Targets from the plan: at most 5 identical bays, at least 3 building colours per street view, and in a close-chase frame at least 8 people, 2 trees and 1 vehicle. Counts include small far figures; "vehicles" excludes the hero cab.

| Preset  | Trees | People | Vehicles | Street furniture                         | Identical bays (max run) | Building colours |
| ------- | ----- | ------ | -------- | ---------------------------------------- | ------------------------ | ---------------- |
| corner  | 2     | 11     | 0        | 7 (4 lamps, 2 benches, 1 barrier)        | 25+                      | 3                |
| pickup  | 8     | 9      | 0        | 3 (1 lamp, 2 awnings or parasols)        | 12                       | 4+               |
| traffic | 11    | 3      | 3        | 8 (6 lamps, 2 post boxes)                | 16                       | 4                |
| air     | 10    | 20     | 0        | 12 (5 benches, 5 lamps, 2 bins or boxes) | 13                       | 4                |

Against the close-chase targets: corner meets people only (trees and vehicles short); pickup meets trees; traffic meets trees and vehicles but has 3 people; air meets trees and people. No preset meets all three, and none meets the bay target.

### Phase 3 density

Plan item 3.10, measured with `npm run density` ([[Client#Street density measure]]): London, major roads, every 30 m in both directions, 1189 poses times eight traffic snapshots, 60 m view range. Share of close-chase frames meeting each target; the goal is 70 % for all four together.

| Stage              | Profile | People >= 8 | Trees >= 2 | Vehicle >= 1 | Accent >= 1 | All but vehicle | All four |
| ------------------ | ------- | ----------- | ---------- | ------------ | ----------- | --------------- | -------- |
| Before (`220b568`) | desktop | 78.7 %      | 60.6 %     | 43.3 %       | 86.3 %      | 49.0 %          | 23.0 %   |
| Before (`220b568`) | phone   | 78.7 %      | 47.4 %     | 43.3 %       | 83.1 %      | 37.8 %          | 17.8 %   |
| Before (`220b568`) | low     | 78.7 %      | 33.8 %     | 43.3 %       | 71.0 %      | 22.5 %          | 10.4 %   |
| After (`56eaea8`)  | desktop | 86.2 %      | 78.3 %     | 43.3 %       | 86.6 %      | 68.5 %          | 31.4 %   |
| After, 75 m cars   | desktop | 86.2 %      | 78.3 %     | 67.9 %       | 86.6 %      | 68.5 %          | 49.1 %   |
| After, 75 m cars   | phone   | 86.2 %      | 65.5 %     | 67.9 %       | 83.6 %      | 56.7 %          | 40.1 %   |
| After, 75 m cars   | low     | 86.2 %      | 48.8 %     | 67.9 %       | 71.8 %      | 35.7 %          | 25.1 %   |
| After merge        | desktop | 86.2 %      | 73.3 %     | 67.9 %       | 86.0 %      | 63.8 %          | 45.8 %   |
| After merge        | phone   | 86.2 %      | 60.5 %     | 67.9 %       | 82.8 %      | 51.6 %          | 36.5 %   |
| After merge        | low     | 86.2 %      | 46.0 %     | 67.9 %       | 71.2 %      | 32.9 %          | 22.9 %   |
| Final, one accent  | desktop | 86.2 %      | 74.2 %     | 67.9 %       | 82.9 %      | 61.4 %          | 44.2 %   |
| Final, one accent  | phone   | 86.2 %      | 61.6 %     | 67.9 %       | 80.1 %      | 49.9 %          | 35.2 %   |
| Final, one accent  | low     | 86.2 %      | 46.8 %     | 67.9 %       | 67.1 %      | 29.9 %          | 21.0 %   |
| After playtest     | desktop | 83.0 %      | 57.9 %     | 60.4 %       | 83.4 %      | 45.1 %          | 28.8 %   |
| After playtest     | phone   | 83.0 %      | 45.1 %     | 60.4 %       | 80.5 %      | 34.3 %          | 21.8 %   |
| After playtest     | low     | 83.0 %      | 32.9 %     | 60.4 %       | 67.5 %      | 19.6 %          | 12.4 %   |

"After merge" is with the review fixes of `fbbc1e0` (tree crowns kept out of façades and off poles, which removed 322 trees in London). "Final, one accent" also counts every item once: an autumn tree is a tree only and a café terrace (`cafe_set` with its `parasol`) is one accent; the earlier rows counted both twice, and the "Before" rows were not re-measured with this rule. The accent column and the view range are the only inputs that changed from "After merge". Trees: every major-road tree rule is unchanged, but the signal spots are now reserved against trees only (`reserveSignalSpots`, [[Client#Block dressing]] placement order), so the older rules keep their old positions. London on desktop, per kind, integration base `fbbc1e0` / lining with the old order / lining with signal spots held (final): traffic lights 233 / 225 / 235, bus stops 56 / 56 / 56, lamp posts 2,093 / 2,090 / 2,090, post boxes 448 / 446 / 446, trees 4,184 / 4,711 / 4,686. Only trees near signal spots (−25), the signals they used to take (+10) and four guard rails differ from the old-order state.
| After (`56eaea8`) | phone | 86.2 % | 65.5 % | 43.3 % | 83.6 % | 56.7 % | 26.4 % |
| After (`56eaea8`) | low | 86.2 % | 48.8 % | 43.3 % | 71.8 % | 35.7 % | 16.6 % |

What changed (reduced again after the user's playtest, [[#After the playtest]]): major-road pavements seat 1.5 times as many people (`MAJOR_WEIGHT`, [[Vehicles and Characters#Crowds and customers]]) and every major road is tree-lined every 14 m at full keep rate (was 60 % of roads at 0.75). The crowd limit and radius are unchanged, so people drawn stay at 160 at most. London had 4,788 trees on desktop (was 4,232, +13 %); bus stops (56) and phone boxes (99) did not move.

Cost on the corner, pickup and traffic presets (remote AMD capture, `__camera.stats`): draw calls are identical on all three profiles (desktop 226 / 215 / 217, phone 209 / 200 / 194, low 135 / 132 / 133). Triangles rise by 0.3 to 1.5 % (desktop corner 0.987 M to 1.002 M, pickup 0.944 M to 0.955 M, traffic 1.226 M to 1.230 M; phone and low within 1.5 %).

Decision (user, 2026-12-06): vehicles raised to one car per 75 m of lane (`TRAFFIC_METRES_PER_CAR` 75, `TRAFFIC_MAX_CARS` 800; London 703 cars, was 300), knowing roads get busier to drive. Vehicle share 43.3 % to 67.9 %. Server cost, London with 21 cabs over 2,000 ticks: whole tick 0.97 ms to 2.15 ms mean (p95 1.19 to 2.60 ms, 2.2 times; 6 % of the 33 ms tick), traffic step alone 0.29 to 0.74 ms; snapshot for a cab on a major road 1,256 to 2,248 bytes (1.8 times); cars inside one cab's 250 m interest radius 17 to 42 on average (max 39 to 92). Client: traffic is one instanced layer per body style, so draw calls do not change; the extra cars are at most about 55 more at 1.5k triangles each. The capture presets use fixed actors, so they do not show it. Reduced after the user's playtest, 2026-12-06 ("too dense, hard to move around sometimes"), see [[#After the playtest]]. Sensitivity before the change: 40 m per car 84.0 %, view range 90 m 57.8 %. Phone and low scatter density unchanged; no parked cars. All four stays under 70 % because trees (78 %) and people (86 %) and accents overlap imperfectly: 68.5 % without the vehicle target.

### Phase 3 façade rhythm

Plan item 3.2, measured with `npm run density:bays` ([[Client#Façade rhythm measure]]): the same close-chase poses as the density measure, counted only in frames with at least 4 bays in view. Targets: at most 5 identical bays in a row and at least 3 building colours.

| Build                                                           | Frames counted | Run median | Run p90 | ≤ 5 identical bays | Colours median | ≥ 3 colours |
| --------------------------------------------------------------- | -------------- | ---------- | ------- | ------------------ | -------------- | ----------- |
| Before plots (`8d3d14d1`)                                       | 962 of 1,189   | 7          | 12      | 26.2 %             | 3              | 54.2 %      |
| Plots, merged with `93527650`                                   | 962 of 1,190   | 5          | 10      | 63.3 %             | 4              | 76.6 %      |
| Trial: tint-only plots on glass, office and civic (not shipped) | 962 of 1,190   | 4          | 7       | 74.2 %             | 5              | 80.4 %      |

The longest runs left (up to 22 bays) are glass towers, which are banded, not split. Short frontages (24 m or less) stay one plot.

### After the playtest

User playtest, 2026-12-06: "it feels too dense, hard to move around sometimes". Three reductions, then the density measure was run again (`After playtest` rows of the table above):

- **Traffic by road class.** The user: main roads every 75 m, side roads every 200 to 250 m. `TRAFFIC_METRES_PER_CAR` is now `{ major: 75, minor: 225 }` and the cap stays 800. The count is the sum over connected lanes of length divided by the lane's metres per car; cars spawn and respawn in proportion to each lane's target and pick exits weighted by the target of the lane they enter, so the density holds while they drive ([[Server#Traffic]]). London 703 to 461 cars (Westminster 85, Covent Garden 112, Soho 161, school 0). After 5 simulated minutes with 21 cabs: 13.0 cars per km of lane on major roads and 4.8 on minor roads (2.7 times; the old flat 75 m gave 15.8 and 11.1); cars within 250 m of a point on a major road 29 on average (max 43, was 42 and 65), on a minor road 26 (max 45, was 38 and 74); snapshot for a cab on a major road 1,646 bytes (was 1,916); whole tick 2.3 to 2.9 ms mean and 4.6 to 5.5 ms p95 on a quiet machine (flat 75 m in the same harness: 2.65 and 4.21 ms; runs on a busy machine read two to three times higher).
- **Trees.** Major roads are back to 60 % lined at keep 0.75 (the 3.7 values). The tree-only signal marks (`reserveSignalSpots`) stay. London 4,686 trees to 4,170 (round 1,892, tall 1,299, small 608, autumn 371). The scatter rules are identical to the integration base `fbbc1e0` except for the signal marks.
- **People.** The major-road pavement weight is 1.2 instead of 1.5 (`MAJOR_WEIGHT`). London spots 6,970 to 6,676, on major roads 3,267 to 2,973; mean people in a close-chase frame on desktop 16.7 to 15.3. Crowd limit and radius are unchanged.

Shares of close-chase frames on desktop: people 86.2 to 83.0 %, trees 74.2 to 57.9 %, vehicle 67.9 to 60.4 %, accent 82.9 to 83.4 %, all four 44.2 to 28.8 %. 3.10 stays unmet.

## Phase 3 result

Phase 3 against [[#Phase 3 baseline]], measured on 2026-12-07 at `b0dff421` (head of `feat/fidelity-phase3`, which also carries `main`'s merged crowd, cab and garage work). Images, cost and decisions: [[Review Pack|Phase 3 Review Pack]]. **The gate is not met:** rows 5 and 9 miss on some presets, no Whitehall drive was recorded and no frame-time trace exists.

**How it was captured.** As the baseline: `npm run remote:capture` on the homelab box, same renderer, 1600 × 900, corner, pickup, traffic and air on desktop, phone and low, plus nine free views at cab height (`--views`, h 3.2 m, pitch −4°, fov 75°). The before set was recaptured from scratch commit `82637c9` (`d292307` plus the corrected pickup camera and the view-capture tool, nothing else); it matches the baseline on corner desktop exactly (222 calls, 0.95 M triangles, 10.0 % saturated). Captures: `tools/art/captures/2026-12-07T01-49-20-82637c9c` (before) and `2026-12-07T01-44-03-b0dff421` (now).

**Scoring.** As the baseline. Corner phone and low were not scored in the baseline; their before scores come from the before capture. Pickup's baseline row 5 (2, 24.0 %) was taken from the old camera inside building 293; at the corrected camera the baseline build reads 32.9 % (3).

### Rows 5, 8 and 9

| Preset  | Profile | Sat > 0.5     | 5 Saturation | 8 Surface calm | 9 Rhythm  | Reason                                                                   |
| ------- | ------- | ------------- | ------------ | -------------- | --------- | ------------------------------------------------------------------------ |
| corner  | desktop | 10.0 → 13.0 % | 1 → 1        | 2 → **3**      | 1 → **3** | Dashed façade line gone; plots of 2–4 bays in 5 colours.                 |
| corner  | phone   | 10.6 → 13.5 % | 1 → 1        | 2 → **3**      | 1 → **3** | As desktop.                                                              |
| corner  | low     | 10.4 → 12.9 % | 1 → 1        | 2 → **3**      | 1 → **3** | As desktop, shelf only.                                                  |
| pickup  | desktop | 32.9 → 32.6 % | 3 → 3        | 3 → 3          | 1 → **3** | The pale blue block now shows 3–4 bays between plots.                    |
| traffic | desktop | 33.9 → 34.1 % | 3 → 3        | 3 → 3          | 1 → 1     | Red and cream blocks unchanged, about 14 and 16 identical bays.          |
| air     | desktop | 58.9 → 63.2 % | 2 → 2        | 3 → 3          | 1 → **2** | Far terrace in plots, but one front still runs about 6–7 identical bays. |

### Cost

Calls and triangles from `__camera.stats`; GPU ms not measured. Budgets: desktop ≤ 220 calls and ≤ 1.2 M, phone ≤ 140 and ≤ 600 k, low ≤ 110 and ≤ 400 k.

| Preset  | Desktop calls | Desktop tris  | Phone calls | Phone tris    | Low calls | Low tris      |
| ------- | ------------- | ------------- | ----------- | ------------- | --------- | ------------- |
| corner  | 222 → 205     | 0.95 → 1.07 M | 205 → 188   | 0.77 → 0.87 M | 132 → 120 | 0.51 → 0.55 M |
| pickup  | 211 → 194     | 0.90 → 0.98 M | 196 → 181   | 0.76 → 0.82 M | 131 → 120 | 0.54 → 0.56 M |
| traffic | 211 → 213     | 1.18 → 1.36 M | 189 → 191   | 0.87 → 0.99 M | 130 → 131 | 0.60 → 0.66 M |
| air     | 234 → 212     | 1.32 → 1.56 M | 213 → 191   | 0.95 → 1.08 M | 141 → 124 | 0.57 → 0.61 M |

Desktop triangles are over budget on traffic and air; phone and low are over on calls and triangles on every preset, as they were before. The nine cab-height views rose 15–23 % (Whitehall 2.05–2.15 M). London building triangles (every building piece, outskirts excluded): desktop 870,066 → 1,261,737, phone 732,870 → 1,029,353, low 678,840 → 874,905. Models 2,330,308 → 3,712,468 bytes (cap 3,932,160), of which Phase 3 adds 225,588.

### Street counts

`npm run density -- <profile>`, share of close-chase frames, before → now (before: `220b568`, see [[#Phase 3 density]]):

| Profile | People ≥ 8    | Trees ≥ 2     | Vehicle ≥ 1   | Accent ≥ 1    | All four      |
| ------- | ------------- | ------------- | ------------- | ------------- | ------------- |
| desktop | 78.7 → 72.6 % | 60.6 → 58.0 % | 43.3 → 58.6 % | 86.3 → 83.4 % | 23.0 → 24.8 % |
| phone   | 78.7 → 74.8 % | 47.4 → 45.2 % | 43.3 → 58.6 % | 83.1 → 80.4 % | 17.8 → 19.4 % |
| low     | 78.7 → 76.4 % | 33.8 → 32.9 % | 43.3 → 58.6 % | 71.0 → 67.3 % | 10.4 → 11.4 % |

`npm run density:bays` (desktop, 962 frames with at least 4 bays): at most 5 identical bays 26.2 → 63.8 %, at least 3 colours 54.2 → 76.7 %, run median 7 → 5, p90 12 → 10, longest 22.

## Loop log

| Date       | Branch               | Item                                                                                  | Before                    | After                             | Notes                                |
| ---------- | -------------------- | ------------------------------------------------------------------------------------- | ------------------------- | --------------------------------- | ------------------------------------ |
| 2026-11-23 | docs/gdd-merge       | GDD merge (v1 + IO v2 → one GDD) and this note                                        | —                         | —                                 | baseline not yet instrumented        |
| 2026-11-23 | feat/economy         | Measurement, wallet, tuning, shop + cosmetics, challenges + missions, nitro           | —                         | baseline instrumented             | —                                    |
| 2026-12-05 | feat/fidelity-phase0 | Fidelity Phase 0: look metrics, probes, fx staging, budgets, capture + diff           | —                         | [[#Phase 0 baseline scorecard]]   | look baseline, no visual change      |
| 2026-12-06 | feat/fidelity-phase1 | Fidelity Phase 1: light, grade, ground culling, clean walls, camera roll              | corner 9/21, pickup 11/21 | [[#Phase 1 integrated scorecard]] | corner 17/21, pickup 18/21; gate met |
| 2026-12-06 | feat/passport        | Landmark passport: stamps, gold, marked customers, garage tab                         | —                         | —                                 | Feature only; no measurement         |     |
| 2026-12-06 | feat/shortcuts       | Real shortcuts: seven London set pieces, tracker, Shortcut tip, signs, minimap dashes | —                         | —                                 | Feature only; no measurement         |
| 2026-12-06 | p3-baseline          | Fidelity Phase 3 baseline: rows 5, 8 and 9, cost and street counts                    | —                         | [[#Phase 3 baseline]]             | row 9 is 1 on all four presets       |
| 2026-12-07 | feat/fidelity-phase3 | Fidelity Phase 3: ledges, plots, depth kit, markings, furniture, trees, dressing      | [[#Phase 3 baseline]]     | [[#Phase 3 result]]               | gate not met; rows 5 and 9 miss      |

## Related

- [[Game Design Document]]
- [[Game Rules]]
- [[index]]
