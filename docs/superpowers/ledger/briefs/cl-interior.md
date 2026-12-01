# cl-interior — the cab interior is filled with black

Read `docs/superpowers/ledger/briefs/cl-common.md` first. Task `interior`, ports 3162/5262.

## Problem (user, with a screenshot)

5. "Interior of the cab for some reason is filled with black, fix it." The screenshot (side view of the yellow cab) shows black seat backs and headrests, a black dashboard block, a dark grey floor tray and black window frames inside.

## Known (lead)

- `client/src/render/models/cabin.ts:27` seat/bench leather `#4a3a32` (reads black), `:28-34` headliner `#cfc7b6`, `:79-124` `furnishCabin`. No floor mesh is added.
- `client/src/render/models/car.ts:375-383` swaps body materials per tier but never touches the GLB materials named `interior` and `trim`; they stay near-black (double-sided). `car.ts:241-244` swaps `trim` only for non-plain tiers.

## What to do

1. For every cab model (all `client/public/models/*.glb` cabs, every tier), replace the `interior` material with a warm mid-tone interior (e.g. light grey-beige plastic `#9a9488`-ish), seats/bench/headrests with a tan/brown leather that reads as leather, not black (e.g. `#8a5a3c` seats, `#6e4a33` headrests), add a floor mat if the floor reads as a dark tray. Dashboard top may stay darker but not black (e.g. `#3d3a36`). Keep the outside `trim` (bumpers, window frames seen from outside) as each tier has it today. Use MeshLambert/Standard the same way the file does today.
2. Check the result from the chase camera (side and 3/4 rear) and the cockpit view, with a passenger aboard, for every cab model. Interior must read as a light cabin, the passenger and driver clearly visible. Screenshots before/after.

## Tests

One behaviour test: after building a cab, no interior mesh keeps the near-black GLB `interior` material (all tiers). Break it once.

## Fence

`client/src/render/models/{car,cabin}.ts` (+ tests), `docs/art/Vehicles and Characters.md` (cabin section). Nothing else.

Done check: the gm-common checks (client project). Report per gm-common.
