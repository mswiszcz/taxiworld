**Phase 4 halfway review: range `a63418c8..562a7ac0`, plus the merged wash fix `e3a1ae55`**

Nothing critical. Six important findings, all verified in the code. The drop-off wash is explained at the end of Important.

## Important

1. **`stage.ts:70-94`, `warmHidden.ts` (integration; flag set by C, M and F).** `WARM_HIDDEN` and `revealWarmHidden` do nothing. In three 0.187, `compile` collects materials with `scene.traverse` (WebGLRenderer.js:1464), not `traverseVisible`, so hidden objects already get compiled. The ledger pitfall saying "a hidden object is skipped by `compileAsync`" is wrong, and tasks R, Q and B will keep copying the flag. Fix: delete the flag, the reveal code, its test in `stage.test.ts:46-63` and the pitfall line. The real first-show costs are texture and buffer uploads, and the warm-up never covers those.

2. **Smoke pool tris (`chunks.ts:151`, `cabEffects.ts:95`; S).** Capacity is `ceil(200 × vfx)` and each puff is an 80-tri icosahedron. A full pool is 16k / 9.6k / 5.6k tris, which alone is over the whole effects budget on every profile.
   - Spawning uses `max(vfx, 0.6)` but capacity uses `vfx`, so low (70 slots) stays full and keeps stealing puffs.
   - Fix: on phone and low, use an icosahedron of detail 0 (20 tris) and a live cap. Task B owns the cap.

3. **Double-pass additive materials (`markers.ts:422-429`, `markerMaterials.ts:50-57`; M).** A material that is transparent and `DoubleSide` without `forceSinglePass` is drawn twice (WebGLRenderer.js:2178). Each frame it also sets `needsUpdate` twice, which forces a program re-check.
   - The pickup glow is 2 calls, not 1. The drop-off is 5 calls (column, glow ×2, solid, label), not 4.
   - Fix: set `forceSinglePass = true` on both. Additive blending does not depend on draw order. Saves 2 calls.

4. **`sparkStreaks.ts:107,130-134` (F).** Two problems:
   - `expire()` zeroes life but never resets the matrices. The next `emit` makes the mesh visible, and the sparks that were alive at expire come back frozen in place. `SchoolRun` calls `expireEffects` on lesson restart.
   - `mesh.count = capacity` means all 120 / 72 / 72 boxes (1.44k / 864 tris) are drawn whenever one spark lives.
   - Fix: write the hidden matrix in `expire`, and set `count` to the highest live slot + 1.

5. **`chunks.ts:102-110` (S).** The self-lit puff patch replaces `#include <opaque_fragment>` without checking the anchor and has no test. That breaks the ledger's own pitfall rule. The anchor exists in 0.187 (meshlambert.glsl.js:117), so it works today. Fix: guard it, throw if missing, and add the same throw test the other patches have.

6. **Scrape sparks are unstaged (`cabEffects.ts:193`, `cabFeel.ts:60`; F).** No `fx` beat calls `scrape`, so the effect cannot be captured, against the common rules. Fix: add a beat or stage.

**Drop-off wash (M).** It is the column's near wall. The column is a `FrontSide` open cylinder, 10.5 m in radius at the foot, inside a 14 m zone. While the camera is between the column wall and the zone edge, the near wall's outward faces point at the camera and cover the whole screen at α ≈ 0.55 with normal blending. Before M, the column was additive at 0.22. Inside the column those faces are culled, which is why it looked fine "from inside". The gold additive ground disc added to the tint.

- `e3a1ae55` addresses both (the `columnFade` distance fade, and a ring band in place of the disc).
- Remaining cost: at opacity 0 the column is still drawn as a full-screen blend, because the fade is set in `onBeforeRender`, after culling. Set `column.visible` from the camera distance in `animate` instead.

## Minor

- **Draw order against the column (M, integration).** The column is renderOrder 0 with no depth write. The route ribbon (6, transparent) and the coin and confetti `SoftPoints` (4, normal blending) draw after it. Their parts behind the near wall show untinted, so the ribbon's last stretch looks in front of the column.
- **Per-frame allocations:**
  - `cabEffects.ts:154-158`: a new array every frame for the flame update.
  - `turnSigns.ts:174-185`: `filter`, `slice` and a closure every frame.
  - `coinViewLayout.ts:25-55`: one object per coin per frame.
  - `glint.ts:95`: `positions.set([x,y,z])` builds an array per glint.
- **Duplicates:**
  - Two different exported `glintPhase` functions: `markerGeometry.ts:340` and `vfx/glint.ts:27`.
  - `turnSigns.ts:26,114-137`: `DECK_REACH` and `routeLevels` repeat the deck walk in `routeRibbon.ts:19,40-43`. Share one helper (T).
- **`markerGeometry.ts:146,152` (M).** `flagSway` and `ringBreath` are CPU copies of the shader formulas, used only by tests. They test the copy, not the shader.
- **`levelScene.ts:115-120` (S).** It passes `Math.random`, which is already the default.
- **Possibly unused:** `CabEffects.boostOnset` is only used in tests (F). Keep it only if B uses it.
- **`schoolRun.ts:568` (U).** No `Math.abs` on speed; `match.ts:1206` has it.
- **Coins and reduced motion (C).** Coin spin and bob ignore reduced motion; `CoinView` passes the flag only to the glints.
- **Test descriptions.** 28 specs are over 40 characters. Examples: `boostFlame.test.ts:79` (57 characters), `navigationTurns.test.ts:113`, `markerGeometry.test.ts:86`, `chunks.test.ts:258`. The context "when emitted without an update before the render" is 48.
- **Uncertain.** `worldView.ts:641-654` (remote exhaust, now blue) still calls `Math.random`. I did not confirm whether the dev camera staging reaches it.

## Verified sound

- **Shader patches.** Speed blur anchors are guarded, and `pass.uniforms` is the same object as `material.uniforms`, so the uniform survives OutputPass rebuilding its defines. The pin and marker patches are guarded and have distinct `customProgramCacheKey`s. `onBeforeCompile` runs once per material (three keeps a program map per material), so each beacon keeps its own clock. No material is cloned.
- **Integration and lifecycle.** In `match.ts` the beacon, ring and signs are built after `LevelScene` and disposed; the optional types are guarded. `LessonMarkers` builds its markers in order. The blur is fed every frame in both modes.
- **Determinism and the "Do not do" list.** `stageFx` uses the seeded RNG for `CabEffects`, the puff pool, the flame and particles; glints use a hash. Nothing breaks the "Do not do" list.

## For the effect director (task B)

Cost per stage as the code stands (calls; worst-case tris on desktop / phone / low):

| Stage   | Calls            | Worst-case tris                                                 |
| ------- | ---------------- | --------------------------------------------------------------- |
| drift   | 3–4              | 17.4k / 10.5k / 6.5k (smoke + sparks), over budget on all three |
| landing | 1                | 3.2k / 1.9k / 1.9k                                              |
| boost   | 3                | about 100                                                       |
| pickup  | 2 (+1 particles) | about 0.4k                                                      |
| dropoff | 5 (+2 burst)     | about 0.75k                                                     |
| coins   | 4 (+2)           | 192 per coin + 576 per hoop, with no upper bound                |
| route   | 2                | at most 144 for the signs                                       |

All stages together come to about 17 calls on every profile, against 14 / 10 / 8.

What B has to cap:

- Live smoke puffs per profile, or a cheaper puff mesh on phone and low.
- Spark instance count: only live sparks.
- Additive markers set to single pass.
- Coin instances by distance.
- Point pool sizes on low.
- Effect stages by priority when several run at once, so low stays at 8 calls or fewer.

## Could not verify (needs a browser)

- Whether the wash fix fully removes the tint from the 10.5–16 m band.
- The visibility of the column draw-order artefact.
- The hitch on first show (texture uploads).
- Whether the ghost sparks are actually visible after a lesson restart.
