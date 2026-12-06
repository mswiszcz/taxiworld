# T1a — the electric bike: model, two wheels, lean, rider and pillion

Read first: `docs/superpowers/ledger/briefs/cs-common.md` (its rules apply; the spec is `docs/superpowers/specs/2026-12-06-cab-swap-design.md`, sections "Art", "Two wheels in the client"; the pitfalls are in `docs/superpowers/ledger/cab-swap.md`). Then `docs/art/Vehicles and Characters.md`, `docs/art/Art Direction.md`, `docs/art/Model Delivery.md`, `docs/art/Cab Customisation.md`, `tools/art/vehicles.py` (the `tuktuk` shape, `wheels`, `rims`, `spoilers`, `exhausts`, `build`), `tools/art/cabbie.py` (how a cab lives in its own file and is exported from `build`), `tools/art/budgets.json`, `tools/art/budget.ts`, `client/src/render/models/car.ts`, `client/src/render/models/cabin.ts`, `client/src/render/cabMounts.ts`, `client/src/render/groundTilt.ts`, `client/src/render/cabSize.ts`, `client/src/render/chaseCamera.ts`, `client/src/render/previewStage.ts`, `client/src/render/driverShot.ts`, `client/src/render/worldView.ts` (how drivers and fares of other cabs are seated).

Another worker (T1b) builds the cabrio, limo and pickup in `tools/art/vehicles.py` at the same time. To keep the merge trivial: put the bike in a new file `tools/art/bike.py`, hooked into `vehicles.py` `build()` with one import and one call next to `export_cabbie`; in `budgets.json` add one new family block `bike` and one entry in the group's family list, and change no other line there.

## What to build

1. **Model** `client/public/models/ebike.glb` as the spec's Art table describes: angular, flat brushed-steel panels, solid battery block, full-width light bars, long flat seat, taxi sign on a short mast behind the pillion, checker band along the battery block, plate at the rear. It must read as an electric motorbike and as a taxi at a glance from the chase camera, at the finish of the tuk-tuk. No maker's name, logo or badge.
   - Nodes: root `ebike`, `body`, `wheel_fl` under `steer_fl` (front wheel, fork and bars turn with `steer_fl`), `wheel_rl` (rear), both on the centre line, `driver_seat`, `passenger_seat` (pillion), `steering_wheel` (the handlebar, where the rider's hands go), `door_l` (an empty node: the client swings it when a fare gets in; nothing should visibly swing), `sign_#…`, `plate`, lights.
   - Materials as the `car` family lists; `paint_*` covers the panels so shop paints recolour the bike. `glass` on a small flyscreen so window tint has something to tint.
   - Kit: `rims_0..3_fl`, `rims_0..3_rl`, `spoiler_1`, `spoiler_3` (on the tail, behind the sign mast), `exhaust_0` empty, `exhaust_1` oval tip.
   - ≤ 3000 triangles for the heaviest fitted combination. Family `bike` in `budgets.json`: the `trike` rules with `wheel_rr` removed.
2. **Two wheels in the client.**
   - `groundTilt.ts` `axlesFrom`: for two wheels in line, front and rear x from the wheels and a nominal half track of 0.3 m.
   - `car.ts`: `WHEELS`, rim fitting and anything else that assumes a left-right pair must work with `fl` + `rl` only. Wheel radius comes from the bike's own wheel.
   - **Lean.** Only a cab with two wheels in line leans: roll about the forward axis through the ground contact line, into the turn, `angle = clamp(k × speed × steer, ±30°)` smoothed over about 0.2 s, zero when stopped or straight. Put the angle in a pure function with tests. It applies to the own cab and to other players' and bots' bikes, and composes with the ground tilt. The collision circle and physics are untouched.
3. **Rider and pillion.** The rider is the player's persona on `driver_seat`, visible in play, in the landing preview and in the garage. Check the pose: seated astride, hands at the bars; adjust the seat and bar positions in the model first, client code only if the existing seated pose cannot work on a bike. The fare sits on the pillion `passenger_seat` from the GLB (today `passenger_seat` is created only by `cabin.ts` `furnishCabin`; make a GLB-provided seat work without breaking the cabs that rely on `furnishCabin`). Getting in and out: the fare walks to the left side and appears on the pillion; no door swings.
4. **Fit.** Chase camera, name tag, bubble, preview framing and the first-person or driver shot, through the existing size functions (`measureCab` measures the stock kit; decide whether the rider counts toward height and say what you chose). The three free cabs keep today's numbers: the pins in `chaseCamera.test.ts`, `cabSize.test.ts` and `previewStage.test.ts` stay green unchanged.

## Verify by eye

- Blender: `npm run art:vehicles` needs the sandbox off. Render a turntable of the bike (stock, and Wire Wheels + Big Wing + Oval Tip) into `$TMPDIR/bike/` and LOOK at every image.
- Live, on the homelab box per `docs/superpowers/ledger/briefs/remote-browser.md`: drive the bike as the own cab (the picker locks it; grant yourself coins or ownership through the dev database of your remote stack, or drive it through whatever dev switch the stack offers; say how). Shots: standing, straight at speed, hard left, hard right, with a fare on the pillion, the landing preview, another bike seen from a Hackney if a bot picks one. Fix what looks wrong: rider floating or sunk, hands off the bars, lean the wrong way, wheel through the body, camera too far or too close. Take your stacks down.

Do not commit images.

## Rules

- `build()` regenerates every cab. Commit `ebike.glb` only; confirm with `git status` that every other GLB is byte-identical or restore it with `git checkout -- <file>`. (T1b commits the others.)
- Do not change stats in `shared/src/roster.ts`. `shared/src/schoolLessons.test.ts` may be red for the four new cabs until T6 merges; that is not yours.
- Tests that load `cabrio.glb`, `limo.glb`, `pickup.glb` are red until T1b merges; not yours. Everything about `ebike` is yours.
- Tests (behaviour, on pure functions or through `buildCar` with the real GLB): two-wheel axles; the lean function (zero at rest, sign follows the turn, capped, grows with speed); a bike builds, steers its front wheel and spins both; rims fit at `fl` and `rl`; a GLB `passenger_seat` seats a fare; a four-wheel cab never leans.

## Fence

`tools/art/bike.py` (new), `tools/art/vehicles.py` (the hook in `build()` and shared helpers you must generalise; say which), `tools/art/budgets.json` (the `bike` family block and the group list entry), `tools/art/budget.ts`/`check.ts` only if the two-wheel family needs it, `client/public/models/ebike.glb`, `client/src/render/**`. Not `shared/**`, `server/**`, `client/src/ui/**`, `client/src/play/**` (report if a change there is needed), `docs/**`.

## Done check

```
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run lint
npm_config_cache=$TMPDIR/npm-cache timeout 900 npx vitest run --project client client/src/render
npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run tools/art
python3 tools/art/intake_test.py
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run art:check
```

Green apart from the failures named under Rules (list each red test and why). At most 3 attempts. Commit as "Add the Shoreditch Volt electric bike". Report triangles and bytes, the image paths, how the lean is computed, and what you chose for height.
