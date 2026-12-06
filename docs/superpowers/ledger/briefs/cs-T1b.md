# T1b — kit nodes on every cab, tag and bubble heights

Same worktree and branch as T1 (`feat/cs-t1`). First bring it to the integration commit named in the lead's message with `git merge --ff-only <sha>`, and confirm `git log -1`.

Read first: the spec's Contract section "Kit items that now fit every cab", `docs/art/Cab Customisation.md`, `tools/art/cabbie.py` (how `rims_<v>_<corner>`, `spoiler_<v>`, `exhaust_<v>` are built and keyed), `shared/src/partNode.json`, `shared/src/cosmetics.ts` (the rims, tyres, spoiler, exhaust entries and their `value`s), `client/src/render/models/car.ts` `fitParts` and `RIM_SCALES`.

## What to build

1. **Kit nodes on all seven cabs.** After this task every cab GLB carries, as `fitParts` expects:
   - `rims_0_<corner>` … `rims_3_<corner>` under each wheel (`fl`, `fr`, `rl`, `rr`; the tuk-tuk has `fl`, `rl`, `rr`). Variant 0 is the cab's stock rim, 1 = Dish, 2 = Split, 3 = Wire Wheels (thin spokes around a small hub, reads as a wire wheel at chase distance). Variants 1 and 2 follow the Hackney Classic's designs, scaled to each cab's wheel.
   - `spoiler_1` (Lip) and `spoiler_3` (Big Wing: a tall two-post wing, clearly bigger than the lip). `spoiler_0` only where the stock cab has a spoiler today. There is no `spoiler_2` node anywhere: value 2 is "Spoiler Delete" and works by matching no node. Place each spoiler where it reads on that cab: boot lid or roof edge on the cars, rear roof edge on the bus and the van, rear canopy edge on the float, rear roof edge on the tuk-tuk.
   - `exhaust_0` (stock) and `exhaust_1` (Oval Tip) at the rear. The Dawn Float is electric: its `exhaust_0` is an empty node and its `exhaust_1` is still the oval tip (a joke the player paid for).
   - The Hackney Classic keeps every node it has and gains `rims_3_<corner>` and `spoiler_3`.
2. Regenerate `roadster.glb`, `hatch.glb`, `cabbie.glb`, `bus.glb`, `float.glb`, `tuktuk.glb`, `icecream.glb`. `traffic.glb` must come out byte-identical (restore it otherwise). The stock look of every cab (all variants 0) must be unchanged from before this task apart from the wheels now being kit nodes: compare a turntable of roadster and hatch before and after.
3. **Budgets.** Each cab stays ≤ 3000 triangles for its heaviest fitted combination, through the `slots` you declared in T1. The vehicles-and-characters group stays under its `maxBytes`; report the group total.
4. **Tyres.** `RIM_SCALES` scales the fitted rims node for Low Profile and Balloon tyres. Confirm on each cab that the scaled rim stays inside the tyre and the wheel does not clip the body; fix in the model, not with a per-cab table.
5. **Name tag and rider bubble heights.** `TAG_HEIGHT = 3.4` in `client/src/play/match.ts` is below the Double Decker's roof and the van's cone; `CAB_BUBBLE_HEIGHT` / `CAB_BUBBLE_SIDE` in `client/src/play/chatter.ts` assume a car-sized cab. Derive both from the cab's size (`CarRig.height`, and its half-width for the bubble's side offset) so the tag sits above the roof and the bubble beside the body on every cab, and the three original cabs keep today's numbers exactly (pin that with a test on the pure function you add, as you did for the chase camera).
6. **Bus upper deck.** Leave the upper-deck windows as they are.

## Verify by eye

Render a turntable of each of the seven cabs with (a) stock, (b) Wire Wheels + Big Wing + Oval Tip fitted, into `$TMPDIR/kits/`. To render a fitted combination, hide the spare variant nodes the way `fitParts` would (a small throwaway script, or an option on `turntable.py` if that is cleaner — then run it once in the done check). Look at every image. Do not commit images.

## Tests

- `fitParts` behaviour through `buildCar` for a non-Hackney cab: with Wire Wheels equipped only `rims_3_*` remain; with Spoiler Delete no spoiler node remains; with stock parts no variant other than 0 remains. For the tuk-tuk: three rims nodes remain.
- A test over all `CAR_IDS` × every cosmetic of kind rims, spoiler, exhaust that fits the cab: the GLB has the node the item's value needs (value 2 of spoiler excepted). This reads the real GLBs, like the existing tests in `car.test.ts`.
- The tag and bubble function: original three cabs unchanged; bus tag above its roof; tuk-tuk bubble closer than the cabbie's.

## Fence

`tools/art/**`, `client/public/models/*.glb` (not `traffic.glb`, not pedestrians), `client/src/render/**`, `client/src/play/match.ts` (the tag height only), `client/src/play/chatter.ts` (+ tests). Not `shared/**`, `server/**`, `client/src/ui/**`, `docs/**`.

## Done check

```
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run art:check
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run lint
npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run --project client client/src/render client/src/play
npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run --project shared
python3 tools/art/intake_test.py
```

All clean (`client/src/render/riverBank.test.ts` and `client/src/render/buildings/check.london.desktop.test.ts` time out under load on this machine: if only those fail, rerun them alone once and report the result). At most 3 attempts. Commit as "Fit rims, spoilers and exhausts to every cab". Report triangles (heaviest combination) and bytes per cab, the group total, and the turntable paths.
