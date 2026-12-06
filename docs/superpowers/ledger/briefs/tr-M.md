# Task M: traffic draws with the vehicle atlas

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/tr-map`, branch `tr-map`. Your base SHA is in the dispatch message.

Read `docs/superpowers/ledger/briefs/tr-common.md` and `docs/superpowers/ledger/traffic-roster.md` first.

## Goal

`client/public/models/traffic.glb` now carries `TEXCOORD_0` on every mesh, addressing a vehicle atlas at `client/public/textures/vehicles-512.ktx2` and `vehicles-256.ktx2`. The atlas is an albedo multiplier (white = unchanged; door lines, pane dividers, grilles and plates are darker texels). The client ignores it today: `bakeTinted` deletes every attribute except `position`. Make traffic bodies and the traffic wheel layer sample the atlas. Nothing else in the game may change look or cost.

## Read first

- `client/src/render/models/tint.ts` (whole file): `tintMaterial`, its `onBeforeCompile` patch, `bakeTinted`, `standIn`.
- `client/src/render/models/traffic.ts`: `trafficGeometry`, `trafficWheelGeometry`.
- `client/src/render/propAtlas.ts` (the loader to mirror exactly) and its test if one exists; `client/src/render/ktx2.ts`.
- `client/src/render/quality.ts`: `propAtlas` and `trafficWheelRange` fields.
- `client/src/render/worldView.ts` lines around 320–350 (traffic layers and `this.wheels`), and `git show 60fe554a --stat` plus `git show 60fe554a -- client/src/play/levelScene.ts client/src/dev/cameraActors.ts client/src/dev/camera.ts`: that commit threaded a new `WorldView` constructor argument (`wheelRange`) through every caller. Thread yours the same way, through the same callers.
- `client/src/render/persona/rivals.ts:21,192`: the other user of `tintMaterial`. Its geometry has no UVs and must keep drawing exactly as today.
- `client/src/render/vertexAo.ts` (`withVertexAo`) and `client/src/render/models/parts.ts` (`reflectSky`): the wrappers the tint material is built with. A cloned material loses their `defines`, so never `clone()` the tint material.

## Exact changes

1. `quality.ts`: new field `vehicleAtlas: VehicleAtlasSize` with `export type VehicleAtlasSize = 512 | 256`. Values: desktop 512, phone 512, low 256.
2. New `client/src/render/vehicleAtlas.ts`, the same shape as `propAtlas.ts`:

   ```ts
   export async function loadVehicleAtlas(
     { vehicleAtlas, anisotropy }: Pick<QualityProfile, "vehicleAtlas" | "anisotropy">,
     load: TextureLoad = loadKtx2,
   ): Promise<Texture>;
   ```

   URL `${import.meta.env.BASE_URL}textures/vehicles-${vehicleAtlas}.ktx2`, `colorSpace = SRGBColorSpace`, `flipY = false`, `anisotropy` from the profile.

3. `tint.ts`: turn the module-level material construction into one factory and keep the shared instance:

   ```ts
   export function createTintMaterial(map?: Texture): MeshStandardMaterial;
   export const tintMaterial = createTintMaterial();
   ```

   The factory builds the material with the same options, the same `withVertexAo(reflectSky(...))` wrapping and the same `onBeforeCompile` patch as today, plus `map` when given. `tintMaterial` (no map) stays what rivals use. Check that the wrappers and the patch still compose when `map` is set: three.js multiplies `map` into `diffuseColor` before vertex colour, so tint, glow and AO keep working without shader edits. If the existing `onBeforeCompile` is overwritten or chained by the wrappers, keep the same order as today.

4. `bakeTinted`: keep the `uv` attribute when EVERY mesh under the root has one; when any mesh lacks it, no part keeps it (so `mergeGeometries` never sees mixed attribute sets, and rivals stay without UVs). `standIn()` stays without `uv`.
5. `worldView.ts`: `WorldView` takes the loaded atlas as a new constructor argument `vehicleAtlas: Texture`, placed right after `wheelRange`. It builds ONE `createTintMaterial(vehicleAtlas)` and uses it for all seven traffic layers and for `this.wheels`. Rivals are untouched.
6. Callers: load the atlas with `loadVehicleAtlas(quality)` wherever each caller already awaits its other assets before constructing `WorldView` (follow `loadPropAtlas` / `loadLibrary` in that caller), and pass it in. Test callers pass a `new Texture()`.
7. Dispose: if `WorldView` disposes materials or textures it owns (look for a `dispose` method), dispose the new material there; the texture is disposed by whoever loaded it, following what that caller does with the prop atlas.

## Edge cases

- A failed atlas load must behave like a failed prop atlas load does in the same caller (do not add a new fallback path; do not swallow the error differently).
- Draw calls must not change: one material for eight layers is still eight draws, as before.
- No per-frame work is added.

## Tests

- `vehicleAtlas.test.ts`: the URL per size, colour space, `flipY`, anisotropy; a rejected load rejects.
- `tint.test.ts`: a root whose meshes all have `uv` bakes a geometry with `uv` whose values match the source (one vertex checked); a root with one mesh lacking `uv` bakes none; `createTintMaterial(texture).map` is that texture and `tintMaterial.map` is null.
- `worldView.test.ts`: traffic layers and the wheel layer share one material whose `map` is the passed texture; rivals' material has no map (through the real setup, as the existing tests in that file do).
- Do not test the quality constants.
- `rg -n "new WorldView\(" client` and fix every hit, tests included.

## Fence

`client/src/render/models/tint.ts`, `client/src/render/models/traffic.ts`, new `client/src/render/vehicleAtlas.ts`, `client/src/render/quality.ts`, `client/src/render/worldView.ts` (traffic material only), the `WorldView` callers for the new argument only (`client/src/play/levelScene.ts`, `client/src/dev/cameraActors.ts`, `client/src/dev/camera.ts`, and whatever `rg` finds), and tests next to those files. No docs, no model or texture files, nothing in `shared/` or `server/`.

## Done check

```
timeout 600 npx vitest run --project client client/src/render client/src/play client/src/dev
timeout 600 npm run typecheck
timeout 600 npm run lint
```

Fix until all three pass, at most 3 attempts each. Do not do browser work: a visual pass follows.

## Report numbers

The list of `WorldView` callers you changed; whether `withVertexAo` / `reflectSky` needed any change (they should not).
