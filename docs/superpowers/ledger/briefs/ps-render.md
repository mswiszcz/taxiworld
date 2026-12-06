# ps-render: draw a persona from the character kit

Read `ps-common.md` in this directory first. You are the renderer owner: design within the rules below, measure before you decide.

## Goal

New, self-contained modules under `client/src/render/persona/` that turn a `Persona` (`shared/src/persona.ts`) into three.js objects at four detail levels. Nothing is wired into the game in this task: a later task (`ps-wire`) replaces `buildDriver`, the HUD portrait and the baked rival driver with your modules. Design the exports so that wiring is a swap.

## Read first

- Spec sections "Level of detail", "Loading and budget", "Poses", "Anti-goals".
- `docs/art/Model Delivery.md` ("Budgets and contract", "Faces"): the GLB contract of bodies and pieces (root empty, `rig` armature with 18 named bones, skinned mesh `body` or `piece`, materials by kind, shape keys).
- `client/src/render/models/driver.ts`, `client/src/render/models/car.ts:421-620` (how the driver is seated at `driver_seat`, `celebrate`, `armRaise`), `client/src/render/passengers.ts` (`SeatedPassengers`: the instanced pattern to follow for rivals), `client/src/render/assets.ts` and `client/src/render/ktx2.ts` (loaders; reuse them, do not write a second loader), `client/src/render/propAtlas.ts` (how an atlas KTX2 is picked by size), `client/src/dev/crowdFigure.ts` and `client/src/dev/crowd.ts` (existing code that loads `body_base_male.glb`).
- Fixtures you can load in tests today: `tools/art/intake_fixtures/body_base_male.glb`, `hair_neat.glb`. See `tools/art/intake.test.ts` for how a GLB is parsed in a node test.

## Asset contract (a parallel task, `ps-kit`, produces these files)

- Male fit: `client/public/models/<name>.glb`; female fit: `client/public/models/<name>_f.glb`, for every piece id in `PERSONA_PIECE_IDS`. Bodies: `body_base_male.glb`, `body_base_female.glb`.
- One atlas for all of them: `client/public/textures/character_kit-{1024,512,256}.ktx2`. GLB materials are white and untextured; you apply the atlas as `map` and the tint as `color`.
- Body materials: `skin` (tint `SKIN_TONES[persona.skin]`), `eye` (tint `EYE_COLORS[persona.eyeColor]`), `brow` (tint `HAIR_COLORS[persona.hairColor]`), `mouth` (untinted), `nose` (skin tint). Piece material is named after its kind (`hair`, `hat`, `glasses`, `top`, `bottom`, `shoes`, `gloves`, `bag`): hair takes `HAIR_COLORS[persona.hairColor]`, every other piece takes `CLOTH_COLORS[wear.color]`.
- Face presets are shape keys on the body mesh named `<feature>_<preset>` for every preset except the first of each feature (`FACE_PRESETS`): e.g. `eyes_wide`, `mouth_smirk`, `nose_long`. Influence 1 for the chosen preset, 0 for the others. Expression keys (`cheer`, `wink`, …) and hand keys (`fist_r`, …) add on top.
- A file that is missing or fails to load: skip that piece, `console.warn` once per name, never throw. A missing body: draw nothing.
- A body file may lack the `nose` material or the preset keys (older fixture): tolerate both.

## What to build

1. **Kit loading, on demand.** A model is fetched the first time a figure needs it and cached. Never fetched at startup. The atlas likewise.
2. **`buildPersonaFigure`** (name it as you see fit): returns synchronously with an empty root and a `ready` promise, then fills in. Options: persona, pose (`seated` | `standing`), detail (`full` | `cab`).
   - Bind every piece's skinned mesh to the body's skeleton by bone name, so one skeleton drives all.
   - Poses are bone rotations set in code (no clips exist yet). `seated`: hips at the seat origin, thighs forward, shins down, arms forward to a steering wheel, matching where `buildDriver`'s figure sat at `driver_seat` (the seat node is the figure's hip reference: check `tools/art/characters.py` or the current `driver.glb` for the offset). `standing`: relaxed arms, feet on y = 0.
   - `celebrate()`: the right arm rises out and back over the same time curve the cab uses today (`armRaise` / `PUMP_SECONDS` in `car.ts`; import, do not copy), with `fist_r` at 1 and, at `full` detail, the `cheer` key.
   - Detail `cab`: the face materials (`eye`, `brow`, `mouth`, `nose`) and the `bottom`, `shoes`, `bag` pieces are not drawn AND not loaded. Detail `full`: everything.
   - `setDetail` switches at runtime (loading what `full` needs on first use).
   - `dispose()` frees what the figure owns (cloned materials, skeleton), not the shared cache.
   - Materials are shared across figures by (material name, colour) like `recolored` in `driver.ts`.
3. **Detail selection.** A pure function from the figure's projected height in pixels to `full | cab | rival | none`, with hysteresis (10 % band) so it does not flicker, plus the projection helper (distance, vertical fov, viewport height, figure height). Starting thresholds: `full` ≥ 220 px, `cab` ≥ 60 px, `rival` ≥ 14 px, else `none`. They will be tuned later; keep them as named constants in one place.
4. **Rival drivers** (instanced, replaces the driver baked into remote cab batches): a class used like `SeatedPassengers` (`begin()`, `add(persona, seatMatrix)`, `end()`, `dispose()`).
   - HARD RULE: the number of draw calls and of skinned meshes must not depend on the number of players. No skinned mesh at this level. Bake the seated pose to static geometry once per (body, piece) and instance it; tint with per-instance colour.
   - Draw at least: body (skin tone), hair piece (hair colour), top piece (cloth colour), hat piece. Skip face, glasses, gloves, bag, bottom, shoes.
   - Instanced layers are created lazily per (body, piece) actually present, so the cap is bounded by the catalogue, not by players. State the worst-case draw-call count in your report.
5. **Badge.** `personaBadge(persona, size)` → a `Promise<string>` data URL of the head and shoulders at `full` detail, on a transparent background, cached by `encodePersona(persona)` + size. Use ONE shared small renderer for all badges, created lazily, and release its context when idle (browsers cap live WebGL contexts; the game and the garage preview already hold two). Requests are queued, one render at a time.

## Tests (node environment, no WebGL)

- Detail selection: each threshold, both directions of the hysteresis band, non-finite input → `none`.
- Assembly on the fixtures (load the two fixture GLBs through a test-only resolver you inject; the production resolver is the URL loader): pieces bound to the body skeleton (same `Skeleton` instance or same bone objects), tints applied to the right materials, a missing piece is skipped without throwing, `cab` detail leaves the face materials and the excluded slots out of the scene graph, shared materials are reused for equal colours, `dispose` leaves the cache usable for a second figure.
- Rival layer: adding N personas with the same body and pieces yields a constant number of meshes for N = 1, 5, 50; instance colours match the palettes.
- Preset keys: choosing preset index k sets exactly one influence per feature (use a mesh you construct in the test with the key names, since the fixture may lack them).
- Do not test three.js itself. The badge renderer cannot run in node: keep its queue and cache logic in a pure function and test that.

## Fence

New files under `client/src/render/persona/` only. You may export an existing private helper from `client/src/render/models/car.ts` (`armRaise`, `PUMP_SECONDS`) and from `client/src/render/assets.ts` / `ktx2.ts` if you need it, with no behaviour change. Nothing else.

## Done check

```
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx tsc -p client --noEmit
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx vitest run --project client client/src/render/persona
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx eslint client/src/render
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx prettier --check client/src/render
```

## Report additions

- The exported API (signatures) for the wiring task.
- Worst-case draw calls of the rival layer, and what a `cab` figure costs (meshes, bones, triangles on the fixtures).
- Anything in the asset contract that you had to assume.
