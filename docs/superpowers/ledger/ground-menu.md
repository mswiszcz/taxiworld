---
tags:
  - ledger
status: closed
---

# Ground and menu

Goal (user, 2026-11-30): fix the elevation (buggy mountains, buildings intersecting the terrain), remove the guide arrow above the cab or let the player hide/show it, add How to play and a game menu on Esc.

Integration branch `feat/ground-menu`, base `5242822`.

## Findings before dispatch

- Terrain grid 8 m, ×3 exaggeration. Neighbour slopes reach 2.7–3.7 (rise/run) in every city; p99 0.34–2.3. The user's screenshot shows a road ramp beside a building.
- Terrain rise under building footprints (highest node − `base`): p95 6–11 m, max 27–29 m, >3 m on 765 of 2942 London buildings.
- Esc already opens a "Paused" card (`Hud.showMenu`): controls table, Resume, Back to garage, credits. No rules, no settings.
- The "arrow from above" is `GuideArrow` (`client/src/render/markers.ts`), the yellow 3D arrow over the cab. Ground chevrons (route ribbon) and the minimap also guide.

## Decisions (lead)

- Guide arrow: a player setting, **hidden by default**, toggled in the Esc menu Settings and by key `G`, persisted in localStorage. Route ribbon and minimap unchanged.
- Esc menu: one panel with tabs How to play · Controls · Settings, plus Resume and Back to garage. Online play does not pause.
- Terrain is fixed in the data (`tools/mapgen`), all four cities regenerated; physics and renderer keep reading the same format.

## Tasks

| Task        | Tier   | Branch        | Fence                                                                                                                                                  | Status     | Last SHA | Next action                                                                                       |
| ----------- | ------ | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------- | -------- | ------------------------------------------------------------------------------------------------- |
| gm-ground   | opus   | `gm-ground`   | `tools/mapgen/**`, `shared/data/*.json`, `docs/architecture/City Pipeline.md`, `docs/architecture/Terrain and Physics.md`                              | dispatched |          | verify report                                                                                     |
| gm-menu     | opus   | `gm-menu`     | `client/**`, `docs/architecture/Client.md`, `docs/art/UI and VFX.md`, `docs/gdd/Game Design Document.md`                                               | merged     | 34c5ff1  | done                                                                                              |
| gm-squares  | opus   | `gm-squares`  | `shared/src/physics*`, `shared/src/constants.ts`, `server/src/game/**`, `server/src/test/**`, Terrain and Physics, Game Rules                          | merged     | e396be8  | done                                                                                              |
| gm-crowd    | opus   | `gm-crowd`    | `client/src/render/**` minus markers, minimap, speechBubbles, `client/src/game/**` minus navigation/menu*, City and Landmarks, Vehicles and Characters | merged     | 7cabe1d  | verify report; apply its out-of-fence diffs at merge                                              |
| gm-faretime | opus   | `gm-faretime` | `customers.ts`, `fareTimeLimit` + pickup call in `simulation.ts`, new `fareTime.ts`, Game Rules §Fare timer                                            | merged     | 009f0c9  | done; swap destination→drop-off at gm-dropoff merge                                               |
| gm-kerb     | sonnet | `gm-kerb`     | new `client/src/render/kerbside.ts`, `drawCustomers` in `worldView.ts`                                                                                 | merged     | d041077  | lead visual check in final pass                                                                   |
| gm-dropoff  | opus   | `gm-dropoff`  | new `shared/src/dropoff.ts`, drop-off hunk in `simulation.ts`, `bots.ts`, Game Rules §Dropoff                                                          | merged     | 4f19914  | verify; apply its client + customers.ts diffs at merge; point gm-faretime's route at the drop-off |

Drop-off (user, 2026-11-30): destinations inside buildings can't be completed. Cause: drop-off = `Landmark.position` (building anchor). Decision: shared `dropoffPoints(city)` = nearest reachable kerbside point on a drivable road; `Landmark.position` stays for rendering.

Fare timer (user, 2026-11-30): "give enough time, +10 %". Cause: limit uses straight-line distance. Decision: route length from the road graph, expected drive time for the slowest cab calibrated on bots (≥ 90 % of fares inside), × 1.10; money and tier colour stay on straight distance. Revised after calibration (bots drive 23.6 m/s on a perfect path, so a literal fit would cut time to 0.6×): calibrate to human pace (≈ route/11 + 12 s) × 1.1, and no fare may get less time than the old formula.

Added mid-run (user, 2026-11-30): no reset while driving properly through squares; no waiting-passenger highlights while carrying a fare; pedestrians roam on pavements, cross at crosswalks, rarely jaywalk. Lead finding: Trafalgar fountains (~490 m² each) are water areas, so `Simulation.splash` teleports the cab. Decision: only deep water (river, large lakes) resets; small water is shallow (slows, no penalty, no protocol change).

## Worker runs

| #   | Tier   | Kind | Task           | Wall time | Outcome | Notes                                                                                                                                                                                                                                                                                     |
| --- | ------ | ---- | -------------- | --------- | ------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | opus   | impl | gm-squares     | ~35 min   | clean   | 1 flaky server test failure under load, did not recur; prettier warned on lead's ledger files (lead gap, fixed)                                                                                                                                                                           |
| 2   | opus   | impl | gm-menu        | ~35 min   | clean   | no jsdom: tab logic as pure fn (brief gap); also fixed speedometer over menu on phones                                                                                                                                                                                                    |
| 3   | opus   | impl | gm-faretime    | ~40 min   | fixed   | crossed messages: shipped before decision arrived; fix round for floor ≥ old formula and 82 MB path cache → number cache; lead removed its worktree before the round ended (lead error: wait for the report on every round); lost key-by-id cache change skipped, real cache cost 17.9 MB |
| 4   | opus   | impl | gm-dropoff     | ~45 min   | clean   | patch applied clean with -3; lead swapped fare timer to drop-off and removed stale reachability filter in bot test                                                                                                                                                                        |
| 5   | opus   | impl | gm-crowd       | ~60 min   | clean   | harness screenshots (headless 1 fps); lead applied match.ts carrying flag; found waiting customers stand on the carriageway (server stop placement, pre-existing)                                                                                                                         |
| 6   | sonnet | impl | gm-kerb        | ~10 min   | clean   | added 16-bearing junction fallback beyond brief rule 4 (brief gap: junction stops; accepted, 98 % moved); no in-game visual (no nearby customer)                                                                                                                                          |
| 7   | sonnet | fix  | gm-fix-client  | ~10 min   | clean   | lead reverted pickup ring to stop (ring = real PICKUP_RADIUS zone; brief gap: I asked to centre it on the figure)                                                                                                                                                                         |
| 8   | opus   | fix  | gm-fix-terrain | ~15 min   | clean   | covent-garden OSM drift 3 road pieces; Somerset House regrade ≤ 3.2 m accepted                                                                                                                                                                                                            |
| 9   | opus   | fix  | gm-fix-dropoff | ~20 min   | clean   | F9 lost when lead removed its worktree mid-round again (repeat lead error), lead applied the 3 lines; lead fixed Navigation.md blockade line                                                                                                                                              |
| 10  | opus   | impl | gm-smooth      | ~90 min   | clean   | after user said roads still bumpy: first terrain fix had doubled road curvature (lead accepted slope stats + fixed-camera shots); σ=4 blur, 0.11 limit, no site lowering                                                                                                                  |
| 11  | opus   | impl | gm-roads       | ~70 min   | fixed   | its after-shot still showed doubled yellows (stale browser cache: city JSON max-age 3600); lead added ETag revalidation                                                                                                                                                                   |
