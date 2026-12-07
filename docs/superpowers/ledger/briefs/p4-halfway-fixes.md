# Brief X — halfway review fixes

Read `p4-common.md` in this folder first. Branch `p4-halfway-fixes`.

## Requirements

The halfway review of the six merged tasks: `p4-halfway-review.md` in this folder. Read it in full. It verified each finding in the code; verify each again yourself before you change anything, and for three.js behaviour read the installed source in `node_modules/three` (0.187), not memory. Fix the items below. Nothing else.

Task R (trails) is editing `render/vfx/speedTrails*`, the trail code in `render/vfx/cabEffects.ts`, `emitTrail` in `render/worldView.ts`, `render/particles*`, the speed-line CSS and `ui/hud.ts` at the same time. Keep your edits in files it also touches as small as the fix needs, and do not reformat them.

## Important

1. **`WARM_HIDDEN` does nothing.** `WebGLRenderer.compile` collects materials with `scene.traverse`, so hidden objects are compiled anyway. Delete `render/warmHidden.ts`, `revealWarmHidden` and its test in `render/stage*`, and every use of the flag (coin view, glints, markers, flame, sparks, plates, particles). Confirm first by reading `compile` and `compileAsync` in three; if you find they do skip hidden objects in some path the game uses, stop and report that.
2. **Smoke pool.** Capacity uses `vfx` while spawning uses `max(vfx, 0.6)`, so low has fewer slots than it spawns and keeps stealing live puffs. Make capacity follow the same floor. Do not change the puff mesh or add caps: the effect director (task B) owns the budget.
3. **Double-pass additive markers.** A material that is transparent and `DoubleSide` without `forceSinglePass` is drawn in two passes. Set `forceSinglePass = true` on the additive marker materials (`render/markers.ts`, `render/markerMaterials.ts`): additive blending does not depend on order. Then measure the pickup and dropoff stages' draw calls from `__camera.stats` before and after.
4. **Drop-off column.** At opacity 0 it is still submitted as a full-screen blend, because the fade is set in `onBeforeRender`, after culling. Set `column.visible` from the camera distance where the beacon animates, and keep the opacity fade for the band between. The view from inside the zone must stay untinted and the column must still read from 175 m: capture both.
5. **Spark pool.** `expire()` zeroes life but leaves the matrices, so the sparks alive at expire come back frozen on the next emit (the Driving School calls `expireEffects` on lesson restart). And `mesh.count = capacity` draws every box whenever one spark lives. Write the hidden state in `expire`, and set `count` to the highest live slot + 1. Tests for both.
6. **Puff shader patch.** `render/chunks.ts` replaces `#include <opaque_fragment>` without checking the anchor. Guard it, throw when it is missing, and test the throw, as `render/post/speedBlur.ts` does.
7. **Scrape sparks cannot be captured.** Add a `scrape` beat to the dev camera staging (`dev/cameraFx.ts`, `dev/cameraParams.ts`, with its test) so `&fx=scrape` shows the burst at a wall. Capture it.

## Minor

8. Column draw order: the route ribbon and the coin and confetti points draw after the translucent column and show untinted through it. Give the column a render order after them, or fix it another way, and say what you did. Check that no other pair breaks.
9. Per-frame allocations: `cabEffects.ts` flame update array, `turnSigns.ts` `filter`/`slice`/closure per frame, `coinViewLayout.ts` one object per coin per frame, `glint.ts` `positions.set([x, y, z])`.
10. Duplicates: the two exported `glintPhase` functions (`markerGeometry.ts`, `vfx/glint.ts`) become one or get distinct names if they differ; `DECK_REACH` and the deck walk exist in both `turnSigns.ts` and `routeRibbon.ts`: share one helper (you may edit `routeRibbon.ts` for this, without changing its behaviour).
11. `flagSway` and `ringBreath` in `markerGeometry.ts` are CPU copies of shader formulas used only by tests. Either build the shader string from the same constants and test that, or delete the copies and their tests.
12. `levelScene.ts` passes `Math.random`, which is already the default: drop the argument.
13. `schoolRun.ts`: `Math.abs` on the speed fed to the blur, as `match.ts` does.
14. Coins: spin and bob ignore reduced motion; `CoinView` passes the flag only to the glints. Under reduced motion coins stand still.
15. Spec descriptions over 40 characters and contexts over 40: shorten all of them in the test files these six tasks added or changed (the review lists examples; find the rest with a script).
16. Keep `CabEffects.boostOnset` (task B uses it).

## Fence

The files named above and their tests, `docs/art/UI and VFX.md` and `docs/architecture/Client.md` where they describe what you change. Do not edit the ledger.

## Done check

- `rg -n "WARM_HIDDEN|warmHidden" client/src` finds nothing.
- Captures on desktop and low: `corner` × `dropoff` (untinted from inside), the 175 m column view, `corner` × `pickup`, `corner` × `drift`, and the new `fx=scrape`.
- Draw calls from `__camera.stats` for pickup, dropoff and drift, before and after.
- `npm run lint`, `npm run typecheck` and the scoped tests on the final SHA.
