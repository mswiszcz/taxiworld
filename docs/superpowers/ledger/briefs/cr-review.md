# Review: round 2 (2a5620b..5826da3)

Read-only. Measurements: `node --import tsx/esm` benchmark on `shared/data/london.json` (2948 buildings), old physics from 2a5620b vs new (scripts in this folder: bench.ts, bench2.ts, bench3.ts). The related vitest files pass (5 files, 121 tests).

## Verified OK

- **Server car physics unchanged.** `resolveWalls` still goes through `near()` (a Set, same cell order), so iteration order and dedup are as before. `isBlocked` returned the same result on 133 k random probes (51 676 blocked, old and new) and is ~1.8x faster (130 ms vs 239 ms). It is deterministic: there is no randomness and the shared probe is not re-entered.
- **`cellKey`.** `(cx + 2^20) * 2^21 + (cy + 2^20)` is exact in a double and has no collisions for |cell| < 2^20 (about 33 000 km at 32 m cells). Negative coordinates are fine. NaN behaves as before: `Map` treats a NaN key as equal to itself, and the loops run zero times.
- **The `polygonArea` sign change.** Both callers were updated: water uses `Math.abs` and footprints use `Math.sign`.
- **compileAsync without KHR_parallel_shader_compile.** In three 0.187, `isReady()` returns true at once, so the promise resolves after about 10 ms. `compile` walks `scene.traverse` rather than `traverseVisible`, so the docs claim that hidden objects compile too is true. The program key for a non-XR render target uses NoToneMapping and the working colour space, which matches the PostChain HalfFloat target.
- **Disposed mid-await.** `renderer.dispose()` clears properties, so `currentProgram` becomes undefined and the promise resolves. `match.ts` checks `disposed` after each await.
- **ChunkPool update ranges.** It calls `clearUpdateRanges()` every update, the range covers `0..alive` (the pool is swap-compacted), and the primer slot is dropped on the first update.
- **The `sign` local in the facade shader** hides the GLSL builtin only inside the `if` block, and nothing after it in that block calls `sign()`. This is legal.

## S2

### S2-1 Every new server World now blocks the event loop for about 210 ms

- `shared/src/physics.ts:292-296` (`addFootprint` + `markSharedEdges`), `:604-619` (`isShared`), caller `server/src/game/simulation.ts:251`.
- **Measured:** the London `CollisionWorld` constructor takes 210–227 ms, against 4–16 ms before (4 runs each). `Simulation` builds its own `CollisionWorld` for every `World` (`lobby.ts:45`, `app.ts:61`, so each new room or private party). `createCityRuntime` builds one more at boot.
- **Failure:** when a player opens a party, every other running world misses about 6 ticks at 30 Hz. All connected players see a stutter or rubber-banding. The server never calls `keepOutside` or `insideBuilding`, so the whole footprint index and the shared-edge pass are dead weight there. The client pays the same 210 ms during match load.
- **Fix:** build the footprint grid and exits lazily on the first `insideBuilding`/`keepOutside` call (one private `footprintIndex()` getter). Also make `isShared` cheaper: reject on bbox overlap before running `pointInPolygon` and the edge `.some`, or match shared edges by a quantised endpoint-pair hash, since party walls share vertices after mapgen.

### S2-2 A dodge prefers leaping across the car's path over a shorter leap away from it

- `client/src/render/crowdMood.ts:262-266` (`clearLeap` candidate order).
- `side` is the side of the car's travel line the figure already stands on. The second candidate is `[wanted, -side]`, which is 2–4 m towards and through the car's line, and it is tried before `[1..4, side]`.
- **Failure:** a pedestrian on a narrow pavement (wall at 2–4 m behind them) is approached by the cab. The full same-side leap lands in the facade, so they leap 2–4 m into the carriageway, in front of the cab. `escapeCars` then shoves them sideways out of the car footprint, so the figure visibly pops. This is the opposite of "leap clear".
- **Fix:** try every same-side distance first (`wanted`, then `SHORT_LEAPS` descending, down to 1 m). Use `-side` only when the leap actually clears the path: `distance - |across| >= PUSH_HALF_WIDTH`. Otherwise return `undefined` (stand still). Add a test with a wall 2 m behind the figure.

### S2-3 The loading screen can hang forever on font failure or WebGL context loss

- `client/src/render/vfx/comicWords.ts:375` and `client/src/play/match.ts:370-374`, `client/src/render/stage.ts:156-164`.
- **Failure 1:** `document.fonts.load` rejects when the matching `@font-face` (`/fonts/lilita-one-latin.woff2`) fails to load: a 404 under a non-root deploy base, a blocked or flaky request, or a corrupted cache. `prepare()` then rejects, `Match.start` throws after the world is built, and `loading.dispose()` is never reached. The player is stuck on the loading screen. On a stalled connection the font request has no timeout, so loading waits as long as the network does.
- **Failure 2:** with KHR_parallel_shader_compile present, if the context is lost during `compileAsync`, `getProgramParameter(COMPLETION_STATUS_KHR)` returns null for every program. `checkMaterialsReady` then polls every 10 ms forever, the promise never resolves and loading never closes. The tab is backgrounded or the GPU is reset, which happens on mobile and laptops switching GPUs.
- **Fix:** in `prepare`, use `await document.fonts.load(...).catch(() => undefined)` and race it with a short timeout (about 2 s); the fallback font is acceptable. In `warm`, `Promise.race([compiled, timeout(~3 s)])`, and skip the warm when `renderer.getContext().isContextLost()`. Warming is an optimisation, so it must never gate entry into the match.

## S3

### S3-1 SoftPoints adds update ranges without ever clearing them

- `client/src/render/vfx/softPoints.ts:184-188`.
- Three clears ranges only inside `updateBuffer`, after a draw. It does not clear them when the buffer is first created, or while the Points are not rendered: a match before the first frame, a `CabEffects` group detached or hidden, or a paused render with the update still running. In those cases ranges pile up by one per attribute per frame. Because ChunkPool clears its ranges, the two patterns are now inconsistent.
- **Second issue:** if `pending` is set but no slot has `life > 0` (an emit with `life <= 0`), then `first = capacity` and `last = -1`. That gives `addUpdateRange(capacity*size, -capacity*size)`, a negative count passed to `bufferSubData` (INVALID_VALUE).
- **Fix:** call `attribute.clearUpdateRanges()` before `addUpdateRange`, as ChunkPool does, and skip the ranges when `last < first`.

### S3-2 After `keepOutside`, crowd figures are drawn at the ground height of the pre-move point

- `client/src/render/worldView.ts:707-746`: `z` is sampled at `walker.x/y` before `escapeCars` and `keepOutside` move the figure. The customer path at `:623-625` samples after the move, which is correct.
- **Failure:** on a slope, a walker pushed out of a footprint (up to half a building's depth) or off a wall floats above or sinks below the pavement. This was already true for `escapeCars`, but `keepOutside` moves figures further.
- **Fix:** set `figure.z = this.world.groundHeight(clear.x, clear.y)` after the move.

### S3-3 `keepOutside` can undo the car push, and its output jumps

- `client/src/render/worldView.ts:623,718,742`, `fauna.ts:359`. `keepOutside` runs after `escapeCars`, so a figure squeezed between a cab and a facade is pushed back under the cab body. Trading wall clipping for cab clipping is probably the intended choice, but the docs should say which one wins.
- **Measured:** 47 of 100 k random points are still inside a building after `keepOutside`. In nested or adjacent footprints with no open exit, it falls back to `first`, which lands inside the neighbour. Feeding the output back in moved 259 of 5000 points by more than 1 cm, the largest by 27 m. Callers recompute from the path each frame, so nothing accumulates. But a walker whose path crosses a footprint corner can teleport metres between consecutive frames, because the chosen exit edge flips.
- **Fix (optional):** cap the move distance (for example 3 m) and otherwise leave the figure in place, or hide figures whose source point is inside a footprint.

### S3-4 `isBlocked` lost its early exit

- `shared/src/physics.ts:520-523` (`testWall`). Once `blocked` is true, every remaining wall in the cells is still measured by `distanceToSegment`, which allocates an object per call. Many cells hold the same segment, so it is visited several times. The function is still faster overall, but this runs every tick per car (`:744`), per server tick.
- **Fix:** `if (probe.blocked) return;` at the top of `testWall`.

### S3-5 The `keepOutside` gap docs overstate what the code does

- `docs/architecture/Terrain and Physics.md:112` says "a figure in a gap too narrow to clear stays where it is". This holds only when the gap is narrower than the radius, which is the case the test covers (0.2 m gap, `physics.test.ts`). For a gap between `radius` and `2*radius` (0.35–0.7 m), `clear` is set to the first exit that is outside every footprint but still within the radius of the other wall. The figure is moved there and `true` is returned.
- **Fix:** reword the docs ("…otherwise to the first exit outside every building, even if it still touches a wall; it stays put only when every exit lands inside a building"), or add a test for a 0.5 m gap and make the code match the docs.

### S3-6 Camera obstacles no longer match the drawn roofs

- `client/src/render/cameraObstacles.ts:27` still uses `base + max(minHeight, height)`. Since `cityGeometry.ts:393-405`, each terrace piece's roof is `start_k + body`, where `body` is measured from the lowest front and rounded to whole storeys. Uphill pieces now rise above `base + height` by up to the fall (up to 8 m on stepped terraces). Rounding can also lower a roof by up to half a storey (2.6 m on gothic).
- **Failure:** the chase camera passes through the top of an uphill terrace piece, or is pushed by a wall above a rounded-down roof.
- **Fix:** export the per-building top that the renderer computed, or accept the mismatch and note it in the docs.

### S3-7 Dodge clearance checks only the landing point

- `client/src/render/crowdMood.ts:270`. `isFree` tests the landing point, not the path. A 4 m leap can cross a perimeter hoarding line, a blockade or a thin building corner, and the figure lands on the far side. `keepOutside` does not catch this because the landing is legal.
- **Fix:** also test the midpoint, or use a cheap segment-versus-wall test.

## Docs

- The `Client.md` warm-up section matches the code: font, then words, `compileAsync` with a half-float target, `initTexture`, one render, and the primer. Its timing numbers cannot be checked from the code.
- `City and Landmarks.md` body height matches `bodyHeight` and the landmark `Math.floor` plus plinth rise.
- One inaccuracy, in `Terrain and Physics.md`: see S3-5.
