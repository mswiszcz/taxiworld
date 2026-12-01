---
tags:
  - ledger
status: closed
---

# Cab life

Goal (user, 2026-11-30): 1) pedestrians stop all waving; 2) after a drop-off don't lead the player to one specific person, randomize interested people along the road, keep randomizing; 3) shop awnings must not slow cars; 4) walking animation for people; 5) cab interior is filled with black; 6) random name generator (players/guests, passengers, bots); 7) traffic cars bouncy when hit; 8) people jump out of the way; 9) fix the bridges ("hanging too low, look poor, bands don't work, messy — a bridge is usually straight"; car falls/dips).

Integration branch `feat/cab-world`, base `7396631`. Advisor: on (asked).

## Findings before dispatch (recon)

- Waving: `client/src/render/crowdMood.ts:59` every ambient pedestrian within 22 m of the own cab waves. Customers hail via `customerCue`.
- Guide: `server/src/game/simulation.ts:977-988` `tryDropoff` → `guideCustomer` reserves one customer for 30 s; `client/src/game/navigation.ts` picks the road-shortest of the 3 nearest; `match.ts:981-1000` arrow.
- Awnings are visual only (`cityGeometry.ts:647 shopAwnings`); no physics. Cause of the slowdown unknown → investigate live.
- Pedestrians: instanced figures (`figures.ts`, `models/people.ts`: body, arms only, no legs nodes), procedural pose in `crowdMood.figurePose`, motion in `walkers.ts`.
- Interior: GLB materials `interior`/`trim` stay near-black (`car.ts:375-383` doesn't swap them); seats `#4a3a32` (`cabin.ts:27`); no floor.
- Names: bots `simulation.ts:97-118` BOT_NAMES; guests `server/src/http/auth.ts:34`; customers have no names.
- Traffic: `simulation.ts:749-779 collide()` resolves against a copy of the traffic car; traffic never reacts.
- Bridges: `shared/src/physics.ts:582-669` decks + abutments, `cityGeometry.ts:1205-1260 buildBridges`.

## Decisions (lead)

- Ambient pedestrians never wave at the cab; only interested people (customers) hail.
- While the cab is empty there is no single target: no reservation, guide arrow hidden; interested people appear at random spots along roads near the cab and keep being re-rolled. Arrow returns for the drop-off.
- Awnings cause (cl-awnings): cab grinds shopfront walls up to 1 m inside the carriageway (carveRoads margin 1 m) + resolveWalls multiplies whole velocity by 0.85 per contact. Fix: Coulomb wall friction, awnings clipped to kerb, carve margin → ~0.1 m (code only; lead regenerates data after merging cl-bridges + cl-awnings).
- Passenger names derived client-side from the customer id with a shared seeded generator (no protocol field).

## Tasks

| Task        | Tier  | Branch        | Ports     | Status | Last SHA | Next action                            |
| ----------- | ----- | ------------- | --------- | ------ | -------- | -------------------------------------- |
| cl-crowd    | opus  | `cl-crowd`    | 3160/5260 | merged | 866c77e  | done                                   |
| cl-hail     | opus  | `cl-hail`     | 3161/5261 | merged | 7d366a9  | done                                   |
| cl-interior | haiku | `cl-interior` | 3162/5262 | merged | a64957e  | done                                   |
| cl-names    | haiku | `cl-names`    | 3163/5263 | merged | ca45c48  | done                                   |
| cl-bounce   | opus  | `cl-bounce`   | 3164/5264 | merged | c5e229c  | done                                   |
| cl-bridges  | opus  | `cl-bridges`  | 3165/5265 | merged | b8bfbd6  | done                                   |
| cl-awnings  | opus  | `cl-awnings`  | 3166/5266 | merged | a7eeb33  | done (data regen pending with bridges) |

## Worker runs

| #   | Tier  | Kind   | Task           | Wall time | Outcome                | Notes                                                                                                                                          |
| --- | ----- | ------ | -------------- | --------- | ---------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | haiku | impl   | cl-interior    | ~15 min   | fixed                  | brief gap: didn't say GLB interior is doubleSided nor that traffic bakes its own materials; no live shots (browser died) — lead checked live   |
| 2   | haiku | impl   | cl-names       | ~15 min   | clean                  | brief gap: "Ruby Okafor" example contradicted GUEST_NAME_PATTERN (worker split into randomName/randomCabName, correct); HUD name not seen live |
| 3   | opus  | impl   | cl-awnings     | ~35 min   | clean (+scope round)   | cause found offline (wall friction + facades 1 m into road); mapgen carve added as round 2 by lead                                             |
| 4   | opus  | impl   | cl-crowd       | ~35 min   | clean                  | live at 1 fps → harness shots; drawCustomers hunk agreed                                                                                       |
| 5   | opus  | impl   | cl-bounce      | ~45 min   | clean                  | lane followers don't see a knocked car's new position (minor); Client.md interpolation note left for docs pass                                 |
| 6   | opus  | impl   | cl-bridges     | ~55 min   | clean                  | physics.ts conflict with cl-awnings (pushOff refactor vs Coulomb rule) resolved by lead; data regenerated once after both                      |
| 7   | opus  | impl   | cl-hail        | ~50 min   | clean (+cleanup round) | flagged dead reservedFor wire field and yellow arrow itself; cleanup round removed both                                                        |
| 8   | opus  | review | final          | ~20 min   | —                      | S1 0, S2 3, S3 9                                                                                                                               |
| 9   | haiku | impl   | cl-fix-misc    | ~15 min   | fixed                  | poach-hold helper outside fence → no test first pass (brief gap: fence too narrow)                                                             |
| 10  | opus  | impl   | cl-fix-bridges | ~25 min   | fixed                  | S3-6 rule failed on real data (bent service bridge); lead redirected to split bent roads in bridgeSpans                                        |
