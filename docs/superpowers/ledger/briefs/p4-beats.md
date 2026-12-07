# Brief Q — 4.10 secondary beats: landing, splash, cheer

Read `p4-common.md` in this folder first. Branch `p4-beats`.

## Requirements

`docs/art/fidelity/Fidelity Gap - VFX and Tech Art.md`, section "T12 · Secondary beats (VFX-17, VFX-18, VFX-19, VFX-20)", plus those gap rows. Plan item 4.10. The world plates ("Words") are done (`render/plates.ts`): do not touch them.

## What to build

- **Landing:** an expanding flat ring on the ground (0.3 s) plus 6–10 faceted chunks in the road colour from the existing `ChunkPool`, on top of the landing dust that exists. Strength follows the landing impact the cab feel already computes.
- **Splash:** white faceted puffs from the puff pool tinted `#DFF3FF` plus a ring at the water surface, when the cab enters water. Find the existing water detection and toast (`rg -n "water|splash" client/src/play client/src/game shared/src`); the camera keeps the toast.
- **Cheer:** small star or "!" pops over pedestrians in the `cheer` mood within 25 m of the cab, at most 8 alive.
- The landing and splash rings share one mesh or pool (one draw call for both). Rings fade by scale and colour, and must read on low without bloom: capture on low.
- Reuse pools: no new draw call where `ChunkPool`, the puff pool or an existing points pool can carry it. Report calls per stage.
- Every beat takes the seeded RNG and the reduced-motion flag (reduced motion: no ring expansion or pop, a static mark for the same time, or nothing).
- Staging: `fx=landing` shows ring and chunks; add `fx=splash` and `fx=cheer` beats so each can be captured.

## Rules from earlier tasks

- A translucent or additive shape between the camera and the scene tints the screen: judge the ring from the chase camera, at the cab.
- Shader patches guard their anchors and throw.
- Do not use `WARM_HIDDEN`; it is removed.
- No per-frame allocation in update paths.

## Fence

`client/src/render/vfx/` new files for rings and cheer pops, `client/src/render/vfx/cabEffects.ts` (landing and splash hooks only; smoke, flame, sparks and trails are finished), `client/src/play/cabFeel.ts` and the water and pedestrian mood callers (smallest edit), `client/src/dev/cameraFx.ts`, `client/src/dev/cameraParams.ts`, `client/src/render/stage.ts`, docs.

## Done check

- Captures on desktop and low: `shot=air` or `corner` × `landing`, `splash`, `cheer`, before and after.
- Draw calls and tris per stage from `__camera.stats`, before and after.
- Tests: ring life and growth, chunk count against impact and `vfx`, splash trigger once per entry, cheer range (25 m), cap (8) and mood filter, reduced motion for each beat.
