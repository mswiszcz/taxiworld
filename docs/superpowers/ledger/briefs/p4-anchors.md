# Brief A — 4.2 effect anchors from the model

Read `p4-common.md` in this folder first. Branch `p4-anchors`.

## Requirements

`docs/art/fidelity/Fidelity Gap - VFX and Tech Art.md`, section "T5 · Effect anchors from the model (VFX-06)". Plan item 4.2. The cab swap is on main since that section was written: there are ten cabs now, not three. Read how they are built and loaded before designing: `docs/art/Model Delivery.md`, the vehicles docs under `docs/art/`, `tools/art/` (`vehicles.py`, `cabbie.py`, `contract.py`, `intake*.py`, `budgets.json`, `check.ts`), `client/src/render/cabMounts.ts` and `client/src/render/models/car.ts`.

## What to build

- Every cab carries effect anchors: exhaust left and right, tail lights left and right, rear wheel contact points left and right (T5 names: `fx_exhaust_l/r`, `fx_tail_l/r`, `fx_wheel_rl/rr`).
- `CabMounts` (or the place that already reads a cab's nodes) exposes them per car. `CabEffects` takes the anchors of the cab being driven instead of the constants `TAIL_BACK`, `TAIL_HALF`, `TAIL_HEIGHT`, `EXHAUST_HALF`, `EXHAUST_HEIGHT` and the rear wheel offsets. Delete the constants.
- Remote cabs: their ribbons (`RemoteTrails`) and exhaust use their own cab's anchors too.
- Source of the anchors, in this order:
  1. Nodes in the GLB, added by the Blender scripts in `tools/art/` (project rule: everything after Tripo generation is done in Blender through those scripts; do not regenerate any model). Add them to the cab contract and to `check.ts` so a cab without them fails the art check.
  2. If a cab cannot be re-exported on this machine (Blender missing, source file missing), say so and stop adding nodes for that cab: the fallback covers it.
  3. Fallback, always present: derive the anchors from the rear wheel nodes and the body's bounds (exhaust at the rear face just above the underside, tails at the rear face at light height, contacts under the wheel centres). Pure function with tests.
- Do not put detail where the chase camera never sees it: anchors are empties, no geometry.
- The flame cones must leave the body at the exhaust, not from inside the bumper, and the smoke must start at the tyres, on all ten cabs.

## Fence

`tools/art/` vehicle scripts, contract and check, `client/public/models/` cab GLBs (only through the scripts), `client/src/render/cabMounts*`, `client/src/render/models/car*`, `client/src/render/vfx/cabEffects*`, `remoteTrails*`, the remote exhaust in `client/src/render/worldView.ts`, the callers that construct `CabEffects` (`play/levelScene.ts`, `dev/cameraFx.ts`), the dev camera's cab choice if it needs a parameter to stage another cab, docs (`docs/art/Model Delivery.md`, `docs/art/UI and VFX.md`, `docs/architecture/Client.md`).

## Done check

- Captures of `shot=corner` × `drift` and × `boost` for at least four cabs with different rear ends (the longest, the shortest, the widest, one with a single or offset exhaust if there is one), on desktop: smoke at the tyres, flames at the exhausts, ribbons at the tail lights. Read each at full size and crop the rear.
- A table in the report: per cab, anchor source (GLB or fallback) and positions.
- `npm test` parts that cover art (`tools/art` vitest and `python3 tools/art/intake_test.py`) pass; scoped client tests, `npm run typecheck`, whole-repo `npm run lint`.
- Model size budget (`budgets.json`) still holds.
