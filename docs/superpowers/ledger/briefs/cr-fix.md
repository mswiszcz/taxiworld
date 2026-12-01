# cr-fix: round 2 review fixes

Read `cp-common.md` first (substitute branch/worktree `cr-fix-<a|b>`). Base SHA: see dispatch message. No browser needed. Findings with full detail: `docs/superpowers/ledger/briefs/cr-review.md`.

## cr-fix-a (physics + crowd)

1. **S2-1** `shared/src/physics.ts:292,604`: CollisionWorld construction went from 4–16 ms to ~215 ms on London; the server builds one per room and never uses the footprint index. Build the footprint index lazily on the first `keepOutside`/`insideBuilding` call, and give the shared-edge detection (`isShared`) a bounding-box prefilter so building it is fast too. Report construction time and first-call index build time on london before/after (temporary script, deleted).
2. **S2-2** `client/src/render/crowdMood.ts:262` leap order: never jump across the car's path before trying shorter leaps away from it. Order: preferred side (away from the path) at 4, 3, 2, 1 m; then the other side at 4 m only if that landing is outside the car's danger lane; else no leap. Test: "a walker against a wall never jumps in front of the car".
3. **S3-7** crowdMood.ts:270: check the leap's midpoint as well as its landing point (`isFree`).
4. **S3-2** `client/src/render/worldView.ts:707` (and the customer/far paths): sample ground height after the final position (after escapeCars + keepOutside).
5. **S3-4** physics.ts:520 `testWall`: return early once blocked; no allocation.
6. **S3-5** `docs/architecture/Terrain and Physics.md:112`: describe the narrow-gap behaviour exactly as the code does.
7. **S3-3**: keep as a known limit (no change).

Fence: `shared/src/physics.ts` (footprint index, isShared, testWall), `physics.test.ts`, `client/src/render/crowdMood.ts`(+test), `client/src/render/worldView.ts` (height sampling in drawCrowd/drawCustomers), that doc.

## cr-fix-b (loading + render)

1. **S2-3** loading can hang: `client/src/render/vfx/comicWords.ts:375` — catch a rejected `document.fonts.load` and race it with a 2 s timeout (draw with whatever font is available, then redraw words once the font arrives if it arrives later); `client/src/render/stage.ts:156` — skip `warm` when the WebGL context is lost and race `compileAsync` with a 5 s timeout; `client/src/play/match.ts:370` — loading must always close (try/finally). Tests: font rejection still resolves prepare; prepare resolves on timeout; warm resolves when the context is lost.
2. **S3-1** `client/src/render/vfx/softPoints.ts:184`: call `clearUpdateRanges()` before adding a range; never a negative count when no slot is live. Test.
3. **S3-6** `client/src/render/cameraObstacles.ts:27` uses `base + height`; the drawn roofs now differ (storey snapping, terrace steps). Export the drawn-top computation from `cityGeometry.ts` (one function both use — no duplicated formula) and use it in cameraObstacles. Test: camera obstacle top equals the drawn roof top for a sloped terrace.

Fence: `comicWords.ts`, `stage.ts`, `match.ts` (the warm-up block only), `softPoints.ts`, `cameraObstacles.ts`, `cityGeometry.ts` (export of the top computation only), their tests, `docs/architecture/Client.md` warm-up lines.

Both: tests ≤ 40-char names, contexts start with when/with/without; break each fix once and report which test went red; done check from gm-common; commit; report.
