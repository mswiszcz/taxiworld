# Brief S — 4.1 faceted smoke

Read `p4-common.md` in this folder first. Branch `p4-smoke`.

## Requirements

`docs/art/fidelity/Fidelity Gap - VFX and Tech Art.md`, section "T4 · Faceted smoke (VFX-02, VFX-03)", plus gap rows VFX-02 and VFX-03. Plan item 4.1.

## What to build

- A puff profile on `ChunkPool` (`client/src/render/chunks.ts`): lit, flat-shaded icosahedron clumps on `MeshLambertMaterial`, with buoyancy and drag, fading by scale, never by alpha. Rock chunks keep their behaviour and material.
- `ChunkPool` takes the seeded RNG instead of calling `Math.random`.
- Move every smoke use onto it: tyre smoke, landing dust (`dust()`), debris puffs (`debrisPuff`) and the pickup puff ring (`pickupBurst`), all in `client/src/render/vfx/cabEffects.ts`.
- Delete `puffTexture` (`render/vfx/sprites.ts`) and the `smoke` `SoftPoints` in `cabEffects.ts`. `SoftPoints` itself stays only if `coins` and `confettiBits` still use it.
- No effect casts shadows: remove `castShadow = deps.shadows` for chunks in `play/streetSmash.ts`.
- Opaque smoke must not hide traffic: short lifetimes and a near-camera fade (shrink), as the plan's Risks section says.

## Fence

`client/src/render/chunks*`, `client/src/render/vfx/cabEffects.ts`, `client/src/render/vfx/sprites.ts`, `client/src/render/vfx/softPoints*`, `client/src/play/streetSmash*`, `client/src/play/propBreaks*`, the smoke stages in `client/src/dev/cameraFx.ts`, `client/src/render/stage.ts` (warm-up only), docs.

Other workers add files next to yours at the same time. In `cabEffects.ts` touch only smoke code: do not reformat or reorder the rest, three later tasks edit it.

## Done check

- `fx=drift`, `fx=landing` and `fx=pickup` captures show faceted clumps like the smoke in `docs/gdd/reference/` (`sf-dropoff`, `london-pickup`).
- `rg -n "puffTexture" client/src` finds nothing.
- Scoped tests cover the puff profile: it rises, slows, shrinks to nothing, frees its slot, and repeats under the same seed.
