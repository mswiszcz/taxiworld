# Brief F — 4.3 boost flame cone, drift sparks, nitro blue

Read `p4-common.md` in this folder first. Branch `p4-flame`.

## Requirements

`docs/art/fidelity/Fidelity Gap - VFX and Tech Art.md`, section "T6 · Boost flame cone and drift sparks (VFX-04, VFX-05)", plus those gap rows. Plan item 4.3. The ledger's Decisions and Additions sections bind you; read the "Do not do" list there.

## Decisions that override the spec text

- **Nitro is reference blue** (user decision D12): the flame, the dash burst, the boost streak and remote cabs' boost exhaust go from orange to blue, like the exhaust flames in `docs/gdd/reference/sf-dropoff.png` (white-hot core, cyan body, deep blue edge). The HUD nitro meter is already cyan (`--cyan #2fd0ff` in `client/src/styles.css`): match it, do not change it.
- The CSS boost states that are orange today also go blue: `.is-boost .speedo-live`, `.speedo-flame`, `.hud-speedlines.is-boost` in `client/src/styles.css`. Other HUD colours stay.
- Turbo Tea (the pickup) has no colour of its own; leave its icon.
- Scrape sparks use the existing `WallWatch` event (`client/src/play/cabFeel.ts`); add no new scrape detection.

## What to build

- Boost flame: nested cones at each exhaust, an opaque or near-opaque hot core inside an additive outer cone, so the flame reads WITHOUT bloom (phone and low have none). Length and flicker follow boost strength; a short pop on the frame boost or dash starts (task B will synchronise other cues to that same frame: expose the onset so it can be read, do not build the synchroniser).
- Drift sparks: a velocity-stretched streak pool (instanced quads or thin prisms, one draw call), emitted from the rear tyres while drifting hard and on wall scrapes. Warm white-yellow sparks stay warm: only nitro is blue.
- Replace, don't deprecate: the additive boost dots and `flameBurst` they replace go, with `FLAME` and `STREAK_TURBO` orange constants. If `render/particles.ts` loses its last boost use, say what still uses it.
- Remote cabs: `EXHAUST_COLORS` in `client/src/render/worldView.ts` follows the same blue for boost. Do not touch `emitTrail` beyond the colour: task R rebuilds trails next.
- The flame attaches at the existing hard-coded exhaust constants in `cabEffects.ts` (`TAIL_BACK`, `TAIL_HALF`, `EXHAUST_HEIGHT`). Task A replaces them with model anchors later: keep all positions in one place.
- `CabEffects` already has a `reducedMotion` flag (task S added it): under reduced motion the flame is steady (no flicker, no pop) and sparks are fewer.

## Fence

`client/src/render/vfx/cabEffects.ts` (boost and spark code only; the smoke code is finished, leave it), `client/src/render/vfx/cabFx*`, `client/src/render/particles*`, new files under `client/src/render/vfx/` for the flame and the sparks, boost colours in `client/src/render/worldView.ts` and `client/src/styles.css`, the boost and drift stages in `client/src/dev/cameraFx.ts`, `client/src/render/stage.ts` (warm-up; use the `WARM_HIDDEN` flag in `render/warmHidden.ts` for hidden objects), docs.

## Done check

- `fx=boost` on desktop AND low: two blue flame cones at the exhausts that read at a glance at chase distance, like `sf-dropoff`. On low they must read with no bloom.
- `fx=drift`: spark streaks at the rear tyres, visible against the smoke plume.
- `rg -n "ff7a2f|STREAK_TURBO" client/src` finds nothing; no orange boost state is left in `styles.css`.
- Draw calls of the boost stage at or below today's (+7 over the plain shot); drift may add 1 for the spark pool.
