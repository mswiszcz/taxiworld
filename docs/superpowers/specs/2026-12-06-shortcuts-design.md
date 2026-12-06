# Real shortcuts — design

Approved by the user on 2026-12-06 ("named set pieces", "no need to remember", "looks good"). Feasibility facts: `docs/superpowers/ledger/briefs/sc-recon.md`.

## Intent

Cutting off the road network already beats the fare timer, but nothing marks it and nothing risks it. Named, hand-authored shortcuts at real London places turn that into something players learn and brag about. It serves the "know the real city" pillar.

## Goals, non-goals, anti-goals

- Goals: seven named shortcuts in London, each marked at both ends and on the minimap, each with one geometric risk, each paying a Shortcut tip on a clean pass with a fare.
- Non-goals: remembering cleared shortcuts, coins or a garage page; pedestrians; shortcuts in party districts or the driving school; route guidance through shortcuts; bots using them.
- Anti-goals: a shortcut that is slower than the road; a tip that can be farmed by driving back and forth; hardcoded geometry in code (cities are data).

## Approaches

1. Named set pieces authored per city and merged at map generation (chosen by the user).
2. Systemic off-road rules with a generic tip (rejected: nothing memorable, re-taxes what works).

## The seven (v1)

| Id                  | Name              | Real place                                          | Geometry                                    | Risk                                    |
| ------------------- | ----------------- | --------------------------------------------------- | ------------------------------------------- | --------------------------------------- |
| `jubilee-dash`      | Jubilee Dash      | Golden Jubilee footbridge (OSM way 4254120)         | pedestrian bridge road, open edges          | 5.5 m deck, 24 m fall, splash           |
| `birdcage-cut`      | Birdcage Cut      | Blue Bridge, St James's Park (OSM 23713786)         | pedestrian bridge road, open edges, width 3 | splash into the lake                    |
| `horse-guards-arch` | Horse Guards Arch | Whitehall to the Parade (OSM 195406730)             | passage cut 6 m wide                        | one cab wide, solid walls               |
| `somerset-court`    | Somerset Court    | Somerset House courtyard (OSM 372845797, 372846668) | two passage cuts 6 m wide                   | two narrow gateways                     |
| `beadle-run`        | Beadle Run        | Burlington Arcade (OSM 652441797)                   | passage cut 6 m wide                        | 150 m corridor, no room to pass         |
| `embankment-steps`  | Embankment Steps  | Buckingham Street to Victoria Embankment Gardens    | kicker ramp at the Water Gate               | the jump; a building to miss on landing |
| `chinatown-gate`    | Chinatown Gate    | Gerrard Street                                      | bollard slalom, `noSmash`                   | touching a bollard voids the tip        |

Lead's calls, changed from the list the user saw: **Barge Hop is cut** (the banks stand 21 m above the water and the shore wall blocks airborne cabs) and replaced by Beadle Run; **Market Run is deferred** (no real passage, small saving, needs a solid pillar prop).

## Rules

1. **Data.** `CityData.shortcuts?: Shortcut[]` (`shared/src/city.ts`): `id`, `name`, `path` (centre line, end to end), `gates` (first and last are the end gates, any between are checkpoints in path order), `maxSeconds`, `noSmash?`. `Road.parapets?: false` marks a bridge deck without rails.
2. **Both ways.** Every shortcut works in both directions.
3. **A run** starts when a cab crosses either end gate. The cab must then cross the remaining gates in order. Crossing the far end gate within `maxSeconds` of the start completes the run. Crossing an end gate that is not the expected next gate starts a new run from that gate.
4. **A run is void** when it times out, when the cab splashes, when the cab's car state is replaced (respawn, bench, new shift), or, for a `noSmash` shortcut, when the cab smashes any prop or ad slot during the run.
5. **Pay.** A completed run pays the `shortcut` tip (`TIPS.shortcut`, £4 before combo and passenger factor) when the cab is carrying a fare whose tip factor is above 0 and that fare has not been paid for this shortcut before. The tip event carries `shortcut: <id>`. No fare, no tip and no event.
6. **Marking.** At each end gate: a sign reading `SHORTCUT` over the name, and a post at each gate end. On the minimap: a dashed line along `path`.
7. **Callout.** The tip panel title is the shortcut's name in capitals when the event carries one, else `SHORTCUT`.
8. **Daily events** never shut a street or put roadworks within 30 m of an end gate.
9. **Authoring.** `tools/mapgen/overlays/london.ts` lists bridges to admit, passages to cut, props to add and the shortcut paths; `convertCity` merges it; `validateCity` rejects a shortcut whose path a 2.2 m cab cannot drive. `maxSeconds = ceil(path length / 10)`.

## Tests

Tracker rules 3–5 one by one, through the simulation for pay; open decks splash and railed decks still block; overlay merge and validator rule on a synthetic city; London has seven shortcuts and each path is clear; minimap and tip title; events keep-out.

## Docs

Game Rules (new Shortcuts section, tips table), Protocol (tip event), City Pipeline (overlay, counts), Terrain and Physics (open decks), Navigation (guidance ignores shortcuts), Client, UI and VFX, GDD, Improvement Loop.
