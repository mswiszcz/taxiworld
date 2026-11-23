---
title: Improvement Loop
tags:
  - gdd
  - process
status: living
updated: 2026-11-23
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

| #   | Item                                                                                                                                                                                                                                            | Pillar / goal                    | Status | Notes                                                                                              |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- | ------ | -------------------------------------------------------------------------------------------------- |
| 1   | Instrument the "better" signals (events/metrics above)                                                                                                                                                                                          | Prerequisite for measuring loops | `done` | `shift_metrics`, `client_metrics` first-drive, `npm run metrics`.                                  |
| 2   | Wallet and in-game currency: street coins go to the wallet instead of shift money; shift-end payout by licence grade and placement (S best)                                                                                                     | Economy                          | `done` | Cab Coins. Payout and coin values are in code (`WALLET`).                                          |
| 3   | Accounts required to keep the wallet; guests earn but keep only after registering                                                                                                                                                               | Economy                          | `done` | Guest handover on register moves wallet and challenge progress.                                    |
| 4   | Challenges: 3 dailies, weeklies, city-specific; within-shift and long goals; HUD tracker ("Deliver 3 passengers 2/3"); reward style, never grind                                                                                                | Replayability                    | `done` | 3 daily + 3 weekly, plus one mission per shift. City-specific goals not built.                     |
| 5   | Cosmetics shop: paint, liveries, roof signs, trails, horns, driver outfits, emotes. Bought with Cab Coins only                                                                                                                                  | Metaprogression                  | `done` | Shop and cosmetics built. Emotes not built.                                                        |
| 6   | Tuning parts (body kit, suspension, engine): sidegrades: each part trades one strength for one weakness and never raises the car's overall performance index (`shared/src/tuning.ts`); earn-only, never sold for cash                           | Metaprogression                  | `done` | Balance test: every car's single parts cost at most 1 % (`MAX_PART_COST`), no loadout above stock. |
| 7   | Weekly city rotation: one live city for everyone, switches weekly                                                                                                                                                                               | Cities                           | `todo` |                                                                                                    |
| 8   | Community city vote: shortlist, vote during the week; voting is a challenge that pays currency                                                                                                                                                  | Cities                           | `todo` |                                                                                                    |
| 9   | Generate the next cities with `npm run mapgen -- <city>`: San Francisco (hills/jumps), New York (traffic density), then Tokyo, Rio, Paris. Per city: `tools/mapgen/cities.ts` config, hotspot landmark ids, regional elevation attribution line | Cities                           | `todo` |                                                                                                    |
| 10  | Per-city hero landmarks and flavour packs (SF cable cars, NY hot-dog carts and yellow traffic, etc.)                                                                                                                                            | Cities                           | `todo` | A city can ship voteable without them.                                                             |
| 11  | Louder style feedback: bigger tip popups, combo counter, "drop-off" celebration, passenger leap-in/leap-out, cheering crowds                                                                                                                    | "Show-off driving pays"          | `todo` | Reference images.                                                                                  |
| 12  | Nitro meter (seen in `sf-dropoff.png`): extends Dash, refilled by tips                                                                                                                                                                          | Feel                             | `done` | Decided: nitro extends Dash. See [[Game Rules#Nitro]].                                             |
| 13  | Docs debt: keep [[Game Rules]] tip names in sync with `shared/src/constants.ts` labels                                                                                                                                                          | Docs                             | `done` | Synced 2026-11-23 (Drift, Close Shave, Hop Over).                                                  |
| 14  | Maybe later: lap/position race mode (seen in `ny-downtown-rush.png`)                                                                                                                                                                            | Not core                         | `todo` |                                                                                                    |
| 15  | Premium currency and real-money checkout: buys cosmetics only                                                                                                                                                                                   | Metaprogression                  | `todo` | Needs a payment provider decision and credentials. Not started.                                    |

## Open design questions

- Currency rates, shop prices and challenge reward sizes. They are tuning values in code; change them with a balance check.
- Vote shortlist size and how a city qualifies.

## Loop log

| Date       | Branch         | Item                                                                        | Before | After                 | Notes                         |
| ---------- | -------------- | --------------------------------------------------------------------------- | ------ | --------------------- | ----------------------------- |
| 2026-11-23 | docs/gdd-merge | GDD merge (v1 + IO v2 → one GDD) and this note                              | —      | —                     | baseline not yet instrumented |
| 2026-11-23 | feat/economy   | Measurement, wallet, tuning, shop + cosmetics, challenges + missions, nitro | —      | baseline instrumented | —                             |

## Related

- [[Game Design Document]]
- [[Game Rules]]
- [[index]]
