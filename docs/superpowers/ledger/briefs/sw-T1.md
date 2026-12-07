# T1 — electric car, cabrio, limo and pickup models; the bus model goes

Read first: `docs/superpowers/ledger/briefs/cs-common.md` (its rules apply; the spec is `docs/superpowers/specs/2026-12-06-cab-swap-design.md`, sections "Art" and "Open cabs"; the pitfalls are in `docs/superpowers/ledger/cab-swap.md`). Then `docs/art/Vehicles and Characters.md`, `docs/art/Art Direction.md`, `docs/art/Model Delivery.md`, `docs/art/Cab Customisation.md`, `tools/art/vehicles.py` (all of it: `Shape`, `vehicle`, `CABS`, `wheels`, `rims`, `spoilers`, `exhausts`, the `extras` hooks such as `milk_bed` and `ice_cream_box`), `tools/art/budgets.json`, `client/src/render/models/car.ts`, `client/src/render/models/cabin.ts`, `client/src/render/cabMounts.ts`.

## What to build

1. **Remove the playable bus** from `tools/art/vehicles.py`: its `CABS` entry and `double_deck` if nothing else uses it. The traffic `bus()` and the `bus` root in `traffic.glb` stay.
2. **Four models** in `CABS`, written to `client/public/models/{ecar,cabrio,limo,pickup}.glb`, as the spec's Art table describes, at the finish of the roadster and hatch. Each must read as its vehicle at a glance from the chase camera, and as a taxi: roof sign, checker band, plate. No maker's name, logo or badge.
   - **ecar**: a low angular wedge. Flat brushed-steel panels (a light grey metal read, still through `paint_*` so shop paints recolour it) with sharp creases, no grille, a thin full-width light bar at the front and at the rear, a dark glass roof running into the screens, flush door handles, smooth disc wheels as its stock rim. It must read as a modern electric car and not as the roadster in grey: push the wedge profile and the light bars. `exhaust_0` is an empty node; `exhaust_1` is the oval tip, as on the Dawn Float.
   - **cabrio**: roof down. No roof panel, no side or rear glass above the belt line; a framed low windscreen (material `glass`, so tint works); the folded soft top as a bundle behind the rear seat; two front seats and a rear bench in view. The sign sits on the windscreen frame's top bar or on a hoop behind the seats, whichever reads better.
   - **limo**: 6.0 m. Long bonnet, stretched middle with a long row of dark windows, formal boot, chrome trim along the sills and around the windows, a boot aerial. The wheelbase is long: check the wheels sit near the ends so it does not look like a saloon on stilts.
   - **pickup**: tall square bonnet, chrome grille and bull bar, wheels clearly bigger than the roadster's, crew cab, open load bed with side walls, a tailgate and a toolbox across the bed behind the cab. The plate is on the tailgate.
   - Nodes and materials as the `car` family in `budgets.json` requires, plus what `cabMounts.ts` and `cabin.ts` consume. `paint_*` covers the main body. Kit nodes on all four as the existing cabs carry them: `rims_0..3_<corner>`, `spoiler_1`, `spoiler_3` (cabrio: boot lid; limo: boot lid; pickup: tailgate top or the cab's rear roof edge), `exhaust_0`, `exhaust_1` (the pickup's stock exhaust may be a side pipe or twin pipes, kept inside the `exhaust_0` node).
   - ≤ 3000 triangles for the heaviest fitted combination. Add the four files to the `car` family's `assets`. The vehicles-and-characters group stays under its `maxBytes` (already raised to 1,835,008); report the group total.
3. **Open cab in the client.** In the cabrio the driver (the player's persona) and the fare are in view. Read how `cabin.ts` `cabinLayout` and `cabMounts.ts` decide the seats and the glass trim (the tuk-tuk and the float are already open-sided): make sure the cabrio gets a driver, a passenger seat and a door that swings, with no roof or cabin trim drawn in the air. In the pickup the fare rides in the cab, not the bed. In the limo the fare rides in the rear.
4. **Fit.** The cabs go through the existing size functions (chase camera, tag, bubble, preview). Confirm by numbers that each new cab's framing is sane (the limo is long: the preview must keep it in frame through a full turn; the tests in `previewStage.test.ts` loop over cabs, extend them to the new ids if they list ids by hand). The three free cabs keep today's numbers.

## Verify by eye

- `npm run art:vehicles` needs Blender and the sandbox off. Render a turntable of each of the four cabs, (a) stock and (b) Wire Wheels + Big Wing + Oval Tip, into `$TMPDIR/cabs4/` and LOOK at every image. Fix floating parts, inverted faces, paint on glass, wheels through the body, a cab that does not read as its vehicle.
- Live, on the homelab box per `docs/superpowers/ledger/briefs/remote-browser.md`: for each of the four cabs, the landing preview and a shot driving it from the chase camera with a fare aboard (the picker locks paid cabs; grant ownership or coins through the dev database of your remote stack and say how). Take your stacks down.

Do not commit images.

## Rules

- `build()` regenerates every cab. Commit `ecar.glb`, `cabrio.glb`, `limo.glb`, `pickup.glb` only. Every other GLB must be byte-identical to the base (`git status`), or restored with `git checkout -- <file>`. If removing the bus code changes another cab's output, find out why before restoring.
- Do not change stats in `shared/src/roster.ts`. `shared/src/schoolLessons.test.ts` may be red for the four new cabs until T6 merges; that is not yours.
- Tests: `car.test.ts` and `cabin.test.ts` green for all ten cabs; behaviour tests for whatever you change for the open cab (the cabrio seats a driver and a fare; no roof trim); no tests for budgets or constants.

## Fence

`tools/art/vehicles.py`, `tools/art/common.py`, `tools/art/budgets.json` (the `car` family's `assets` line only), `client/public/models/{ecar,cabrio,limo,pickup}.glb`, `client/src/render/models/cabin.ts`, `client/src/render/cabMounts.ts`, `client/src/render/**` where a new cab needs it (the three free cabs keep today's numbers), their tests, and test files that list cab ids by hand. Not `shared/**`, `server/**`, `client/src/ui/**`, `client/src/play/**`, `docs/**`.

## Done check

```
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run lint
npm_config_cache=$TMPDIR/npm-cache timeout 900 npx vitest run --project client client/src/render
npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run tools/art
python3 tools/art/intake_test.py
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run art:check
```

Green apart from the failures named under Rules (list each red test and why). At most 3 attempts. Commit as "Add the Shoreditch Volt, Chelsea Cabrio, Mayfair Stretch and Big Tex models". Report triangles (heaviest combination) and bytes per cab, the group total, the image paths, and where the sign, plate and spoilers sit on each cab.
