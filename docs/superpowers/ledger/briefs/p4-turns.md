# Brief T — 4.8 3D chevron turn signs

Read `p4-common.md` in this folder first. Branch `p4-turns`.

## Requirements

`docs/art/fidelity/Fidelity Gap - VFX and Tech Art.md`, section "T10 · Route guidance (VFX-15, VFX-16)", the VFX-16 part, plus gap row VFX-16. Plan item 4.8. VFX-15 (ribbon contrast) is already done: `routeRibbon.ts` has its outline. T10 mentions a bloom threshold of 2.4; the real one is 1.7 (`render/post/postSettings.ts`), and the signs must read without bloom anyway (phone and low have none).

## What to build

- Turn detection as a pure function beside `planRoute` in `client/src/game/navigation.ts`: from the route points, the turns sharper than 35°, with position, direction (left or right) and angle. Nothing computes turn angles today.
- 3D chevron signs at those turns, in a new `client/src/render/turnSigns.ts`: a pool of 3, showing the next turns ahead of the cab, one draw call for the pool, placed so they do not sit inside buildings or on the carriageway line the cab drives.
- Wire it where the route is shown: `showRoute` in `client/src/play/match.ts` (and `play/schoolRun.ts` if it shows routes).

## Fence

`client/src/game/navigation*`, new `client/src/render/turnSigns*`, the route call sites in `client/src/play/match.ts` and `client/src/play/schoolRun.ts` (smallest possible edit: other workers touch these files later), the route stage in `client/src/dev/cameraFx.ts`, `client/src/render/stage.ts` (warm-up only), docs. Do not edit `render/routeRibbon.ts`.

## Done check

- A `fx=route` capture with a turn in view shows a chevron sign pointing the right way at a glance.
- Tests: straight route gives no turns; a 34° bend gives none and a 36° bend gives one; left and right are told apart; a U-turn; two turns closer together than a sign's length; an empty and a one-point route.
- The route stage adds at most one draw call over today's.
