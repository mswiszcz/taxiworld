# Brief C — 4.6 collectibles

Read `p4-common.md` in this folder first. Branch `p4-coins`.

## Requirements

`docs/art/fidelity/Fidelity Gap - VFX and Tech Art.md`, section "T8 · Collectible finish (VFX-10, VFX-11)", plus gap rows VFX-10, VFX-11 and VFX-27. Plan item 4.6.

## What to build

- Coins: a bevelled lathe coin with an embossed face (`client/src/render/coinView.ts`).
- Hoops: bulbs around the ring.
- Glints: a new star sprite, in a new file `client/src/render/vfx/glint.ts` (the old `sparkleTexture` was deleted in Phase 0; do not edit `render/vfx/sprites.ts`, worker S is deleting things there). Draw the star procedurally; no art file.
- Coins and hoops stay instanced: the coins stage adds 12 draw calls today, and it must not add more.

## Fence

`client/src/render/coinView*`, `client/src/play/coinRun*`, new `client/src/render/vfx/glint*`, the coins stage in `client/src/dev/cameraFx.ts`, `client/src/render/stage.ts` (warm-up only), docs. The coin pop in `render/vfx/cabEffects.ts` is out of your fence: leave it.

## Done check

- A `fx=coins` capture shows coins with a visible bevel and face at chase distance, hoops with bulbs, and glints, like the collectibles in `docs/gdd/reference/`.
- Draw calls of the coins stage are at or below today's (+12 over the plain shot); report tris.
