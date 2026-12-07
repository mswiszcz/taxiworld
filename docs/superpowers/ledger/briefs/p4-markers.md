# Brief M — 4.7 objective markers

Read `p4-common.md` in this folder first. Branch `p4-markers`.

## Requirements

`docs/art/fidelity/Fidelity Gap - VFX and Tech Art.md`, section "T9 · Objective markers (VFX-12, VFX-13, VFX-14)", plus those gap rows. Plan item 4.7.

## What to build

- A chunky bevelled customer pin replaces the 0.45 m cone (`client/src/render/models/people.ts`, pushed from the marker layer in `client/src/render/worldView.ts`).
- The pickup ring (`PickupRing` in `client/src/render/markers.ts`) gets light shafts and glints.
- The drop-off (`DestinationBeacon`) gets a checkered post fence and a gold ground glow. The tall column STAYS (user decision): players navigate by it.
- Merge geometry so each marker costs fewer draw calls than today, not more. A staged drop-off adds 12 calls today and the phone budget for all effects together is 10. Report calls per marker before and after.
- Glints here are simple geometry or an existing additive layer. Worker C builds a shared star glint in `render/vfx/glint*` at the same time; do not depend on it.
- `client/src/render/lessonMarkers.ts` uses the same classes: the Driving School must still work.

## Fence

`client/src/render/markers*`, `client/src/render/lessonMarkers*`, the cone in `client/src/render/models/people*`, the marker layer in `client/src/render/worldView.ts` (touch nothing else there: three later tasks edit it), the pickup and dropoff stages in `client/src/dev/cameraFx.ts`, `client/src/render/stage.ts` (warm-up only), docs (`docs/art/UI and VFX.md` states marker heights that already disagree with the code: correct them).

## Done check

- `fx=pickup` and `fx=dropoff` captures read like `docs/gdd/reference/` `london-pickup` and `sf-dropoff`: the pin is readable at 48 px tall, the drop-off zone is unmistakable, the column is still there.
- Draw calls of the pickup and dropoff stages are at or below today's (+9 and +12 over the plain shot).
