# cp-interior: hollow cab interior

Read `cp-common.md` first. Base SHA: see dispatch message. Ports: server 3151, client 5251.

## Problem

Looking through the side windows of any car you see a solid light-grey slab filling the lower cabin up to the window sill, and the driver is buried in it up to the chest. Cause: in `tools/art/vehicles.py` the body is one side profile extruded across the full width (`side_profile` :135-139, `common.py:95 profile`), and over the cabin span its top is flat at `s.belt` (the window sill). The `interior` floor box sits on it at `belt+0.01` (:196-198), the dashboard (:200) and seat backs (:202) stand on it, `driver_seat` is at `belt-0.2` (:318). Measured on `client/public/models/cabbie.glb`: glass bottom 1.20, interior mesh 1.15–1.49, driver_seat y 1.00. The same holds for hatch, roadster and the traffic models (`dummy_driver` :293).

## Required result

An open cabin, like a real car seen through its windows: the floor sits low, seats and the dashboard rise from it, the driver and passenger are visible from the waist up, no flat panel at the sill.

## Change

1. `side_profile`: lower the two cabin-span points (:137-138) from `belt` to `floor = max(arch_top + 0.04, belt - 0.3)` where `arch_top` is the wheel-arch top of that shape (cabbie ≈ 0.95). The hood and rear deck points become the cabin's front and rear walls.
2. Add two door-sill walls 0.06 m thick at y = ±(half_width − 0.03), from `floor` to `belt`, along the cabin length (cabin_front to cabin_rear). Outer faces use the body paint material (and the checker band where the body has it at that height — check how the checker strip is applied and keep it continuous), inner faces `interior`.
3. Floor box from :197 moves to `floor + 0.01`. Dashboard (:200) and seat backs (:202) extend down to `floor`, tops unchanged.
4. Do the same for every shape built with `side_profile`/`cabin()` (cabbie, hatch, roadster, traffic shapes). Vans with a cargo box (`cargo_until`) keep a closed cargo area; only the cab area is hollow.
5. Stay within `VEHICLE_BUDGET`.
6. Rebuild: `/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python tools/art/vehicles.py -- <out>` as documented in `docs/art/Vehicles and Characters.md` (sandbox off). Commit the rebuilt GLBs.
7. `client/src/render/models/cabin.ts`: cushions and the rear bench base on the seat height (the `driver_seat` node's y) instead of `belt`: cushion top at seat y, bench backrest from seat y up to its current top. Update `cabin.test.ts:29` fixture to the new interior extents.
8. Docs: `docs/art/Vehicles and Characters.md:83` and `:97` describe the slab at the belt line; rewrite them.

## Visual check (required)

Screenshots of the player cab from the chase camera (behind, slightly above) and from the side, plus one traffic car from the side, before and after. The driver must show from the waist up, no panel at the window sill, no holes in the body sides, checker band intact. Look at them yourself.

## Tests

Behaviour only: cushions sit at the seat height of the model passed in. Don't test colours or constants. After they pass, break the rule once and report which test went red.

## Fence

`tools/art/vehicles.py`, `tools/art/common.py` (only if a helper must change), `client/public/models/*.glb` produced by vehicles.py, `client/src/render/models/cabin.ts`, `cabin.test.ts`, `docs/art/Vehicles and Characters.md`.
