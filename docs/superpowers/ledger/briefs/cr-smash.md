# cr-smash: no frame spike when props are destroyed

Read `cp-common.md` first (substitute branch/worktree/session `cr-smash`, screenshots in `scratchpad/cr/smash/`). Base SHA: see dispatch message. Ports: server 3163, client 5263.

User: "there is a GPU spike when destroying the environment". Read the ledger "Round 2" smash findings (path:line), `client/src/play/streetSmash.ts`, `client/src/render/chunks.ts`, `client/src/render/vfx/comicWords.ts`, `client/src/render/vfx/cabEffects.ts` (`debrisPuff`), `client/src/render/particles.ts`, `client/src/render/streetLife.ts`, `client/src/render/cityView.ts` (`setPropBroken`), `client/src/play/match.ts` (scene assembly ~:353, `syncProps` :1086, render loop), `docs/architecture/Client.md`, `docs/art/UI and VFX.md`, and three's docs for `WebGLRenderer.compileAsync`, `initTexture`, `BatchedMesh`, `BufferAttribute.addUpdateRange` (three version in node_modules).

## Goal

Smashing props (first smash of the session and repeated smashes, street life and server props, with hit words) causes no visible frame-time spike, and idle effect systems cost nothing per frame.

## Measure first

Build a temporary measurement: a harness page or a dev-only hook that loads the real match scene (or the real effect systems in a real scene with the city), records per-frame CPU time (performance.now around the frame) and, if available, GPU time (`EXT_disjoint_timer_query_webgl2`), and `renderer.info.programs.length` before/after, then triggers: first street-life smash, first server-prop smash, first of each hit word, 10 rapid smashes, a regrow. Record the worst frames and which programs/textures were created at smash time. The headless browser is slow — compare relative numbers (frame time with vs without the smash), and use `renderer.info.programs` counts as hard evidence of first-use compiles.

## Likely fixes (from recon; confirm with the measurement)

1. Warm every shader used by smash effects at scene start: draw the chunk mesh with `count = 0` instead of `visible = false`, keep hidden sprites renderable or call `renderer.compileAsync(scene, camera)` once the scene is assembled (and include the debris/word/particle objects in the scene at that time).
2. Pre-draw all hit-word textures after the font loads and upload them with `renderer.initTexture`.
3. Regrow / break in the BatchedMesh: avoid re-uploading the whole matrices texture per frame (partial update range if supported, else throttle).
4. `Particles.update` / `ChunkPool.update`: skip work and uploads when nothing is alive; upload only the live range.
5. Remove per-smash allocations (chunk objects, `positions.set([x,y,z])`).

## Tests

Behaviour tests where it's logic (idle pools skip uploads — `needsUpdate`/version unchanged; word textures prepared once per word; chunk mesh stays renderable with zero count). ≤ 40-char names, contexts start with when/with/without. Break each rule once and report which test went red.

## Report

Before/after numbers from the measurement (worst frame on first smash, on repeated smashes, programs compiled at smash time), plus what you changed. Delete the measurement code before committing.

## Fence

`client/src/render/chunks.ts`, `client/src/render/vfx/comicWords.ts`, `client/src/render/vfx/cabEffects.ts`, `client/src/render/particles.ts`, `client/src/render/streetLife.ts`, `client/src/play/streetSmash.ts`, `client/src/play/match.ts` (scene warm-up after assembly only), `client/src/render/stage.ts` if the renderer lives there (warm-up helper), their tests, `docs/architecture/Client.md` effects section, `docs/art/UI and VFX.md`.
