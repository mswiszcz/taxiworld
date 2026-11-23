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
3. Measure the "better" checklist before the change (baseline). Until backlog item 1 (instrumentation) is done, record the baseline as "not instrumented" and use manual checks (timed runs, screenshots, playtest notes).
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

> [!warning] Instrumentation gap
> Some signals need instrumentation that does not exist yet. That is itself backlog item 1.

## Backlog

| #   | Item                                                                                                                                                                                                                                            | Pillar / goal                    | Status | Notes                                                  |
| --- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- | ------ | ------------------------------------------------------ |
| 1   | Instrument the "better" signals (events/metrics above)                                                                                                                                                                                          | Prerequisite for measuring loops | `todo` | Blocks every measured loop.                            |
| 2   | Wallet and in-game currency: street coins go to the wallet instead of shift money; shift-end payout by licence grade and placement (S best)                                                                                                     | Economy                          | `todo` | Rates open.                                            |
| 3   | Accounts required to keep the wallet; guests earn but keep only after registering                                                                                                                                                               | Economy                          | `todo` | Results-card nudge to register.                        |
| 4   | Challenges: 3 dailies, weeklies, city-specific; within-shift and long goals; HUD tracker ("Deliver 3 passengers 2/3"); reward style, never grind                                                                                                | Replayability                    | `todo` | Rewards open.                                          |
| 5   | Cosmetics shop: paint, liveries, roof signs, trails, horns, driver outfits, emotes. Premium currency (real money) buys cosmetics only                                                                                                           | Metaprogression                  | `todo` | Prices open.                                           |
| 6   | Tuning parts (body kit, suspension, engine): handling sidegrades within each car's envelope in `shared/src/roster.ts`; earn-only, never sold for cash                                                                                           | Metaprogression                  | `todo` | Needs a balance test proving no part raises fare rate. |
| 7   | Weekly city rotation: one live city for everyone, switches weekly                                                                                                                                                                               | Cities                           | `todo` |                                                        |
| 8   | Community city vote: shortlist, vote during the week; voting is a challenge that pays currency                                                                                                                                                  | Cities                           | `todo` |                                                        |
| 9   | Generate the next cities with `npm run mapgen -- <city>`: San Francisco (hills/jumps), New York (traffic density), then Tokyo, Rio, Paris. Per city: `tools/mapgen/cities.ts` config, hotspot landmark ids, regional elevation attribution line | Cities                           | `todo` |                                                        |
| 10  | Per-city hero landmarks and flavour packs (SF cable cars, NY hot-dog carts and yellow traffic, etc.)                                                                                                                                            | Cities                           | `todo` | A city can ship voteable without them.                 |
| 11  | Louder style feedback: bigger tip popups, combo counter, "drop-off" celebration, passenger leap-in/leap-out, cheering crowds                                                                                                                    | "Show-off driving pays"          | `todo` | Reference images.                                      |
| 12  | Nitro meter (seen in `sf-dropoff.png`): decide whether it replaces or extends Dash                                                                                                                                                              | Feel                             | `todo` |                                                        |
| 13  | Docs debt: keep [[Game Rules]] tip names in sync with `shared/src/constants.ts` labels                                                                                                                                                          | Docs                             | `done` | Synced 2026-11-23 (Drift, Close Shave, Hop Over).      |
| 14  | Maybe later: lap/position race mode (seen in `ny-downtown-rush.png`)                                                                                                                                                                            | Not core                         | `todo` |                                                        |

## Open design questions

- Currency exchange rates and shop prices.
- Challenge reward sizes.
- Whether street coins still also pay score (current decision: wallet only).
- Nitro vs Dash.
- Vote shortlist size and how a city qualifies.

## Loop log

| Date       | Branch         | Item                                           | Before | After | Notes                         |
| ---------- | -------------- | ---------------------------------------------- | ------ | ----- | ----------------------------- |
| 2026-11-23 | docs/gdd-merge | GDD merge (v1 + IO v2 → one GDD) and this note | —      | —     | baseline not yet instrumented |

## Related

- [[Game Design Document]]
- [[Game Rules]]
- [[index]]
