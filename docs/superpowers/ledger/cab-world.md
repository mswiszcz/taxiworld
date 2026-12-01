---
tags:
  - ledger
status: closed
---

# Cab and world

Goal (user, 2026-11-30): 1) the passenger is not visible in the car; 2) fix the car interior; 3) some roads are still messy: run an upgrade loop so mapgen generates roads properly; 4) more traffic; 5) traffic follows elevation and road slope; 6) buildings take slope into account (still clipping).

Integration branch `feat/cab-world`, base `a17d4a0` (tip of the unmerged `feat/ground-menu`).

## Findings before dispatch

- No passenger model exists: `match.ts` keeps `passengerColor` for the HUD avatar only; the cab model has only `driver_seat`.
- Traffic (`server/src/game/traffic.ts`) sets z from terrain but snapshots only x, y, heading; the client (`worldView.drawTraffic`) draws yaw only, so cars stay level on slopes. `TRAFFIC_CARS` = 40. Traffic drives both ways on one-way halves.
- Buildings sit at `base` = lowest ground under the footprint; the terrain is not shaped around footprints.

## Decisions (lead)

- Traffic pitch/roll computed on the client from terrain under the car (no protocol change unless the worker proves it needed). One-way roads: traffic follows the OSM direction.
- Building fix must not regress road smoothness (bumps.mjs curvature p95/p99 on all four cities).
- The lead regenerates all four cities once after merging roads + buildings.

## Tasks

| Task         | Tier | Branch         | Ports     | Status | Last SHA | Next action |
| ------------ | ---- | -------------- | --------- | ------ | -------- | ----------- |
| cw-cab       | opus | `cw-cab`       | 3150/5250 | merged | 999af92  | done        |
| cw-roads     | opus | `cw-roads`     | 3151/5251 | merged | cb1e295  | done        |
| cw-traffic   | opus | `cw-traffic`   | 3152/5252 | merged | 0f416bd  | done        |
| cw-buildings | opus | `cw-buildings` | 3153/5253 | merged | 5180db8  | done        |

## Worker runs

| #   | Tier | Kind | Task         | Wall time | Outcome | Notes                                                                                                                                   |
| --- | ---- | ---- | ------------ | --------- | ------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | opus | impl | cw-cab       | ~60 min   | fixed   | live chase shot: milky rear glass hides passenger (brief gap: no "must read from chase camera" criterion)                               |
| 2   | opus | impl | cw-buildings | ~45 min   | clean   | client-only fix (facade from highest ground, plinth, basement storeys); no final after-shot of glass building (browser cap)             |
| 3   | opus | impl | cw-traffic   | ~50 min   | fixed   | respawns could pop in near cabs (brief gap: no out-of-sight rule); client frame time unmeasured; live spawn unreliable → harness shots  |
| 4   | opus | impl | cw-roads     | ~70 min   | clean   | 3 rounds; bumps.mjs restarts sampling per vertex (lead script gap) → use bumps-arc.mjs; ~70 new end-snap links not watched with traffic |
| 5   | opus | impl | cw-spawn     | ~65 min   | fixed   | round 2 (lead): carve major/minor carriageways out of building footprints (WBR 91 m blocked → 0)                                        |
