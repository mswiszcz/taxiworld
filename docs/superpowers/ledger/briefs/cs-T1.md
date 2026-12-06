# T1 — four cab models, three-wheel support, budgets, driving check

Read first: `docs/superpowers/ledger/briefs/cs-common.md`, the spec's Contract sections "Roster", "Kit items that now fit every cab" (node names only; the kit nodes themselves are your follow-up task T1b, do not build them yet) and "Art". Then `docs/art/Vehicles and Characters.md`, `docs/art/Art Direction.md`, `docs/art/Model Delivery.md` (checklist), `tools/art/vehicles.py`, `tools/art/common.py`, `tools/art/budgets.json`, `tools/art/check.ts`, `tools/art/turntable.py`, `client/src/render/models/car.ts`, `client/src/render/models/cabin.ts`, `client/src/render/cabMounts.ts`, `client/src/game/carStats.ts`.

## What to build

1. **Models.** Add `bus`, `float`, `tuktuk`, `icecream` to `tools/art/vehicles.py` so `npm run art:vehicles` writes `client/public/models/{bus,float,tuktuk,icecream}.glb`, each matching the spec's Art table (look, size, root node named after the id, +X forward, origin on the ground at the centre). Reuse the `Shape` builder where it fits; add what a shape needs (second deck, flat bed with crates, canopy, cone, box body). Each must read as its vehicle at a glance from the chase camera, at the same finish as the roadster and hatch. Every cab is a taxi: it carries the roof sign the others carry, placed where it is visible.
   - Required nodes and material slots as the `car` family in `budgets.json` lists them, plus whatever `cabMounts.ts` and `cabin.ts` consume (`driver_seat`, `passenger_seat`, `steering_wheel`, `door_l`, `body`, `plate`, lights). The passenger must have somewhere to sit and a door to swing on every cab.
   - `paint_*` slots cover the main body so shop paints recolour it. The bus keeps its windows, blind and platform floor unpainted; the float keeps crates and canopy; the van keeps its cone.
   - ≤ 3000 triangles per root. Add the four files to the `car` family in `budgets.json`. The vehicles-and-characters group stays under its `maxBytes`.
2. **Three wheels.** The tuk-tuk has `wheel_fl`/`steer_fl` as its single centred front wheel and no `wheel_fr`/`steer_fr`. Make `vehicles.py`'s wheel builder, `budgets.json`/`check.ts`/`budget.ts` (per-asset exemption, not a weaker rule for every car) and `car.ts` (`WHEELS`, anything that assumes four) handle it. A missing optional wheel node is skipped; a missing required node still fails the check.
3. **Tall and small cabs in the client.** Check and fix what assumes a roadster-sized car: chase camera distance and height (the Double Decker must not hide the road ahead; the tuk-tuk must not look lost), cabin or first-person view if one exists, hail bubble and name tag height, headlights, wheel radius (`DEFAULT_WHEEL_RADIUS`), door swing, passenger and driver placement, `client/src/play/streetSmash.ts` per-car radius. Prefer deriving from the model's bounds or the spec over a new per-car table.
4. **Stat bars.** `carStats.ts` divides by the best cab; with seven cabs confirm the bars still tell the cabs apart. Change nothing unless a bar is wrong.
5. **Physics sanity** (shared code, read-only for you unless a bug shows): drive each new cab in the simulation (use the existing physics test helpers) and confirm nothing breaks at mass 2.6 and 0.6, radius 2.5 and 1.5: car-to-car push, wall and shore, the school lessons (`shared/src/schoolLessons.test.ts` loops over every cab and must stay green — if a lesson is impossible in a new cab, report it with numbers; do not change stats or lessons).

## Running Blender

`npm run art:vehicles` needs Blender outside the sandbox (see `docs/art/Vehicles and Characters.md`; `/Applications/Blender.app` is installed). If the command is denied, stop and report. After building: `npm run art:check`, then render a contact sheet of the four cabs with `tools/art/turntable.py` into `$TMPDIR/cabs/` and LOOK at every image (Read the PNGs). Fix what looks wrong before you report: floating parts, inverted faces, paint on glass, wheels through the body, a cab that does not read as its vehicle.

Do not commit screenshots or turntable images. Commit the four GLBs.

## Rules

- Do not change the stats or prices in `shared/src/roster.ts`. If a stat makes a cab undrivable or a lesson impossible, report it with numbers.
- Do not regenerate or change `cabbie.glb`, `roadster.glb`, `hatch.glb`, `traffic.glb` in this task. If `art:vehicles` rewrites them, confirm with `git status` that they are byte-identical or restore them with `git checkout -- <file>`.
- Tests: `car.test.ts` and `cabin.test.ts` go green for all seven cabs. Add behaviour tests for three-wheel handling in `car.ts` (a cab without `wheel_fr` builds, steers and spins its three wheels) and for any pure function you add. No tests for budgets or constants.

## Fence

`tools/art/**`, `client/public/models/{bus,float,tuktuk,icecream}.glb`, `client/src/render/**`, `client/src/game/carStats.ts` (+ test), `client/src/play/streetSmash.ts`, `package.json` scripts only if a new art script is unavoidable (then run each edited script once). Not `shared/**` (report instead), not `server/**`, not `client/src/ui/**`, not `docs/**`.

## Done check

```
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run art:check
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run lint
npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run --project client client/src/render client/src/game/carStats.test.ts
npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run --project shared
python3 tools/art/intake_test.py
```

All clean. Fix until it passes, at most 3 attempts. Commit as "Add the Double Decker, Dawn Float, Tuk-Tuk and Ninety-Nine Van models". In the report give each cab's triangle count and file size, the turntable image paths, and what you changed for tall and small cabs.

## Follow-up (T1b, sent to you after this merges)

Kit nodes on every cab: `rims_0..3_<corner>`, `spoiler_1`, `spoiler_3`, `exhaust_0`, `exhaust_1`. Keep your builder ready for it but do not build it now.

## Amendments (builder check) — these override the text above where they differ

- `vehicles.py` already has a traffic `bus()` (near line 455) and a `TRAFFIC` root named `bus` inside `traffic.glb`. Give the cab builder its own function name; the cab's root node is still `bus`, in `bus.glb`. Leave the traffic bus alone.
- **Budgets.** In `budgets.json` the `car` family has no `slots`/`heaviestTris`, so every kit variant would count toward 3000. Add them now the way the `cab` family declares them (read `budget.ts` `modelProblems`), so T1b's kit nodes are budgeted as "heaviest fitted combination". Add a `trike` family for `tuktuk.glb`: the `car` rules minus `wheel_fr` and `steer_fr`. Add the four files to the right families' `assets` and to the vehicles-and-characters group.
- **Three wheels in the client.** `client/src/render/groundTilt.ts` `axlesFrom` (near line 66) returns `DEFAULT_AXLES` for fewer than four wheels: for three, the front axle is the single wheel's x and the track is the rear pair's. The spin-blur disc side is `sign(z) || 1` (`car.ts` near 561): a centred wheel shows the disc on both sides. Test both.
- **Chase camera** uses fixed constants (`client/src/render/chaseCamera.ts`, `PIVOT_HEIGHT = 1.5`). Derive the pivot height and distance from the cab's bounds so the Double Decker does not block the road ahead and the three existing cabs keep exactly today's framing (pin that with a test on the function you add: cabbie, roadster and hatch produce today's numbers).
- Each cab needs a `sign_#…` node for the roof sign (`car.ts` near 497), the `glass` material for window tint and the `plate` material for the plate. Say in the report where each sits on each cab.
- The Double-Decker pickup (`shared/src/effects.ts`) multiplies mass by 4 for any cab, the bus included. That is intended; confirm nothing divides by a capped mass.
- `shared/src/schoolLessons.test.ts` is red on your base for the Dawn Float (Bridge Jump stars) and the Double Decker (Drift Slalom star). Task T6 retunes the stats in parallel; leave those three failures alone and take them out of your done check's pass condition. Any OTHER shared failure is yours to report.
