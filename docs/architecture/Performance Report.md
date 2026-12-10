---
title: Performance Report
tags:
  - architecture
  - performance
---

# Taxiworld Performance Engineering Report

Engineering analysis of Taxiworld's GPU, CPU, memory, and UI pipelines, targeting **20×–100× workload reduction** so the game runs smoothly on low-end budget devices (budget Android phones, older iPhones, Chromebooks, and integrated-GPU laptops) with **zero visual quality loss, zero graphics fidelity loss, and zero gameplay loss**.

## 1. Measured London Baseline (`shared/data/.baked/london-*-v2-*.twcity.gz`)

| Metric                                              |                            `desktop` |                       `phone` |                         `low` |
| --------------------------------------------------- | -----------------------------------: | ----------------------------: | ----------------------------: |
| Raw uncompressed pack size (RAM)                    |           **94.73 MB** (24.89 MB gz) |    **80.59 MB** (21.60 MB gz) |    **71.02 MB** (19.25 MB gz) |
| Building geometry                                   |       **1,231,217 tris** (85 chunks) |  **998,333 tris** (81 chunks) |  **848,354 tris** (78 chunks) |
| Road geometry                                       |        **460,141 tris** (447 chunks) | **430,025 tris** (447 chunks) | **396,513 tris** (446 chunks) |
| Ground occlusion skirts                             |         **200,256 tris** (78 chunks) |  **200,256 tris** (78 chunks) |  **200,256 tris** (78 chunks) |
| Terrain mesh                                        |        **131,850 tris** (224 chunks) | **131,850 tris** (216 chunks) | **131,850 tris** (204 chunks) |
| Outskirts geometry                                  |          **120,874 tris** (4 chunks) |    **65,868 tris** (2 chunks) |    **41,356 tris** (2 chunks) |
| Markings + Areas + Paving + Bridges + Banks + Grass |                     **211,513 tris** |              **211,485 tris** |              **204,152 tris** |
| **Total static city triangles**                     |                  **~2,356,000 tris** |           **~2,038,000 tris** |           **~1,823,000 tris** |
| Street props (`StreetLife` `BatchedMesh`)           |                 **19,341 instances** |          **14,963 instances** |          **10,609 instances** |
| Live player cab (`cabbie.glb`)                      | 8,794 tris / **37 meshes, 96 prims** |                          same |                          same |

Because current bottlenecks compound multiplicatively across overdraw, fragment ALU/taps, un-culled geometry, shadow passes, and post-processing, removing redundant work compounds cleanly:

$$\text{Total Speedup} = \underbrace{3\text{–}6\times}_{\text{Overdraw + Early-Z}} \times \underbrace{3\text{–}5\times}_{\text{Shader ALU/Taps}} \times \underbrace{3\text{–}6\times}_{\text{Geometry + Occlusion/LOD}} \times \underbrace{2\text{–}4\times}_{\text{Shadow + Post + MSAA}} \approx \mathbf{54\times\text{–}720\times}\text{ GPU work reduction}$$

## 1b. Current Measured GPU Re-Baseline (d67f9026, 2026-12-10)

Renderer: `ANGLE (AMD, Vulkan 1.4.305 (AMD Radeon Graphics (RADV GFX1201) (0x00007551)), radv)` (from `tools/art/captures/2026-12-09T23-29-47-d67f9026/metrics.json`).

| View              | Draw calls | Triangles | Scene GPU time | Bloom GPU time | Output GPU time |
| ----------------- | ---------: | --------: | -------------: | -------------: | --------------: |
| `corner-desktop`  |        255 | 1,256,995 |        0.95 ms |        0.14 ms |         0.04 ms |
| `pickup-desktop`  |        245 | 1,142,601 |        0.86 ms |        1.70 ms |         0.04 ms |
| `traffic-desktop` |        261 | 1,414,044 |        1.00 ms |        1.56 ms |         0.04 ms |
| `air-desktop`     |        265 | 1,449,509 |        0.98 ms |        1.71 ms |         0.04 ms |
| `corner-phone`    |        228 |   843,680 |        0.71 ms |                |                 |
| `pickup-phone`    |        219 |   751,883 |        0.63 ms |                |                 |
| `traffic-phone`   |        232 |   862,966 |        0.69 ms |                |                 |
| `air-phone`       |        239 |   937,696 |        0.67 ms |                |                 |
| `corner-low`      |        171 |   653,699 |        0.48 ms |                |                 |
| `pickup-low`      |        166 |   595,945 |        0.41 ms |                |                 |
| `traffic-low`     |        179 |   658,108 |        0.44 ms |                |                 |
| `air-low`         |        177 |   636,406 |        0.37 ms |                |                 |

Poki target budgets: `desktop` <= 1.2M tris / <= 220 calls; `phone` <= 600k tris / <= 140 calls; `low` <= 400k tris / <= 110 calls.

Poki bundle breakdown at `d67f9026`: 469 files, 37.56 MB unpacked / 25.62 MB zipped (`models` 14.3 MB, `textures` 11.6 MB, `audio` 7.8 MB, `js` 2.05 MB, `wasm` 515 KB, `vinyls` 239 KB, `css` 106 KB).

- Waves 1-5 landed: adaptive DPR; tiered facade shaders; quarter-res desktop bloom; rolling local `StaticSunShadow` + conservative 64x32 `OcclusionCuller`; per-car lazy GLBs + dynamic route/modal code-splitting + WebP vinyl atlas; plinth run-merging + profile parapet/pilaster/coping reductions.
- Wave 6 priorities: `AdView`/`BusAdLayer` canvas atlas consolidation; `BatchedMesh` building & outskirts chunks; `fogFar` distance culling.

### Wave 6 + Wave 6b + Wave 7 Verified Results (74c058d2)

Measured at `74c058d2` (`tools/art/captures/2026-12-09T23-56-33-74c058d2/metrics.json`) against the `d67f9026` baseline above, on the same renderer: `ANGLE (AMD, Vulkan 1.4.305 (AMD Radeon Graphics (RADV GFX1201) (0x00007551)), radv)`. Deltas are versus `d67f9026`.

| View              | Draw calls |         Triangles | Scene GPU time | Bloom GPU time | Output GPU time |
| ----------------- | ---------: | ----------------: | -------------: | -------------: | --------------: |
| `corner-desktop`  |  194 (-61) |  1,240,904 (-16k) |        0.99 ms |        0.14 ms |         0.04 ms |
| `pickup-desktop`  |  189 (-56) |   1,140,590 (-2k) |        0.85 ms |        0.14 ms |         0.04 ms |
| `traffic-desktop` |  185 (-76) | 1,235,313 (-179k) |        0.94 ms |        0.14 ms |         0.04 ms |
| `air-desktop`     |  193 (-72) | 1,325,691 (-124k) |        0.93 ms |        0.15 ms |         0.04 ms |
| `corner-phone`    |  164 (-64) |   624,383 (-219k) |        0.66 ms |                |                 |
| `pickup-phone`    |  159 (-60) |   570,849 (-181k) |        0.55 ms |                |                 |
| `traffic-phone`   |  159 (-73) |   584,005 (-279k) |        0.56 ms |                |                 |
| `air-phone`       |  166 (-73) |   607,563 (-330k) |        0.54 ms |                |                 |
| `corner-low`      |  109 (-62) |   447,438 (-206k) |        0.44 ms |                |                 |
| `pickup-low`      |  113 (-53) |   489,617 (-106k) |        0.38 ms |                |                 |
| `traffic-low`     |  115 (-64) |   461,837 (-196k) |        0.37 ms |                |                 |
| `air-low`         |  109 (-68) |   456,202 (-180k) |        0.33 ms |                |                 |

Wave 7 Poki bundle size (`build:poki`):

- Before (`d67f9026`): 469 files, 37.56 MB unpacked / 25.62 MB zipped, initial entry JS 1,147.68 kB (409.15 kB gzip).
- After Wave 7 (`74c058d2`): 477 files, 32.05 MB unpacked / 20.12 MB zipped (`textures` 7,853 KB, `audio` 6,191 KB, `models` 14,320 KB, `js` 2,064 KB, `wasm` 515 KB, `vinyls` 239 KB, `css` 106 KB), initial entry JS 152.86 kB (55.24 kB gzip, -86.7% via dynamic `Match` & `preloader` splitting).
- After Zip Trim (`e7d6e5e8`): 455 files, 27.92 MB unpacked / 15.90 MB zipped (-4.22 MB / -21.0% vs `74c058d2`; `textures` 6,116 KB, `audio` 3,801 KB, `models` 14,320 KB, `js` 2,156 KB, `wasm` 515 KB, `vinyls` 239 KB, `css` 106 KB). Verified visual diff vs `74c058d2` (`tools/art/captures/2026-12-10T06-24-17-e7d6e5e8`): RMSE `0.0051–0.0080` across all 9 views.

---

## 2. Critical Bottlenecks Ranked by Impact

### P0-1. Budget Laptops & Chromebooks Are Forced Onto Full `desktop` Pipeline

- **Where:** `client/src/render/quality.ts` (`selectQuality`)
- **Root Cause:** `selectQuality()` routes every `!device.coarsePointer` device to `PROFILES.desktop` regardless of GPU tier (`maxPixelRatio: 1.75`, 4× MSAA `HalfFloatType` FBO + 13-pass `UnrealBloomPass`, `2048×2048` PCF shadows re-rendered every frame, `anisotropy: 16`). On iOS/Safari, `navigator.deviceMemory` is `undefined`, preventing weak-memory detection. Even `low` keeps hardware `antialias: true` on mobile TBDR GPUs.
- **Zero-Loss Fix:** Combine GPU capability detection (`WEBGL_debug_renderer_info` + adaptive frame-time telemetry) while making the core pipeline fast enough that full visual fidelity runs smoothly on budget hardware.

### P0-2. 4×–6× Ground Overdraw & Disabled Early-Z / Hi-Z Hardware Culling

- **Where:** `client/src/render/cityView.ts`, `client/src/render/groundOcclusion.ts`, `client/src/render/groundDetail.ts`
- **Root Cause:**
  1. `terrain` runs full PBR + `groundPerturbNormal` + shadows + `discard` via `riverMask` (`groundDetail.ts`), disabling hardware Early-Z / Hi-Z across the terrain pass.
  2. `areas` (`depthWrite: false`), `occlusion` (200,256 tris, `CustomBlending`), `roads` (460,141 tris, `depthWrite: false`), and `markings` (72,988 tris, `depthWrite: false`, `alphaTest: 0.5`) each re-shade the same screen pixels sequentially with full PBR.
  3. Terrain and buildings share `renderOrder = 0`, so ground pixels hidden behind buildings are shaded before being occluded.
- **Zero-Loss Fix:** Remove river-interior triangles from the terrain mesh during `citybake` (eliminating `discard` + `riverMask`), render opaque buildings front-to-back first, draw opaque ground top-down (`roads` → `areas` → `terrain`) with `depthWrite: true`, and bake `occlusion` into vertex color / low-res AO.

### P0-3. Heavy `facadeMaterial` Shader & Uncompressed Facade Atlases

- **Where:** `client/src/render/facadeAtlas.ts`, `client/src/render/cityView.ts`
- **Root Cause:** 7 `sampler2D` bindings, pervasive `textureGrad()` (25%–50% throughput penalty on mobile/integrated GPUs even on continuous `RepeatWrapping` wall/roof UVs), 6+ `dFdx/dFdy` calls, dynamic `viewDist` branches keeping VGPR register pressure high across distant chunks and outskirts, and uncompressed RGBA8 `CanvasTexture` atlases (`facadeAtlas`, `shopfrontAtlas`).
- **Zero-Loss Fix:** Separate shader programs for near buildings (`< 80m`), far buildings (`> 80m` without sub-pixel relief/parallax), and outskirts; replace `textureGrad` on continuous UVs with `texture()`; move planar per-face tangent/seed math to the vertex shader; migrate atlases to KTX2 `TEXTURE_2D_ARRAY`.

### P0-4. `CustomToneMapping` Executes 9× `pow()` Per Fragment on `phone` / `low`

- **Where:** `client/src/render/toneCurve.ts` (`gradedCurve`)
- **Root Cause:** When `post === "off"`, every lit fragment computes `pow(..., 1/2.2)` (3×), `pow(..., 2.2)` (3×), and `#include <colorspace_fragment>` linear-to-sRGB `pow(..., 1/2.4)` (3×).
- **Zero-Loss Fix:** Replace the `pow(..., 1/2.2)` and `pow(..., 2.2)` pairs with `sqrt(sqrt(x))` polynomial fits accurate to `< 0.09 / 255` (max 8-bit error `< 0.1` LSB), eliminating 6 transcendental `pow()` calls per fragment immediately, and fuse with sRGB output in Phase 2.

### P0-5. Un-Culled City Geometry & Vertex Bandwidth Waste

- **Where:** `client/src/render/cityView.ts`, `client/src/render/cityGeometry.ts`, `client/src/render/cityPack.ts`
- **Root Cause:** 2.35M static triangles with no 2.5D PVS occlusion culling, blind 2.5m `drapeLine` subdivision on flat straight roads (460k road tris across 447 chunks), 85 standalone building `Mesh`es (not `BatchedMesh`), coarse 256m chunks, and CPU expansion of 1-byte `facadeIdx` into `Float32Array(v * 2)` (`+18 MB` VRAM).
- **Zero-Loss Fix:** Conservative offline 2.5D street-corridor PVS in `citybake`; error-bounded adaptive road tessellation (`460k → ~90k` tris); 64m–128m `BatchedMesh` building chunks with sub-pixel-lossless LOD1 (`> 140m`) and GPU `facadePalette` lookup.

### P0-6. `StreetLife` CPU Radix Sort & O(19k) Recull Scan

- **Where:** `client/src/render/streetLife.ts` (`batchFor`, `StreetLife.update`)
- **Root Cause:** `batchFor()` leaves `BatchedMesh.sortObjects = true`, forcing Three.js to CPU-sort 19,341 instances in both the main pass and shadow pass (~38,682 instance evaluations/frame), and `update()` iterates all 19,341 placements on every 8m recull.
- **Zero-Loss Fix:** Set `mesh.sortObjects = false` on opaque batches, bucket placements in a 64m spatial grid for O(local) reculling, and skip redundant `setVisibleAt` calls.

### P0-7. Full Static City Re-Rendered Into Shadow Map Every Frame

- **Where:** `client/src/render/stage.ts`, `client/src/render/cityView.ts`, `client/src/render/landmarkView.ts`, `client/src/render/adView.ts`
- **Root Cause:** Static buildings, landmarks (single city-wide mesh that never frustum-culls), trees, and ad frames re-render into the shadow map 60×/sec despite a static sun direction.
- **Zero-Loss Fix:** Cache static city shadows in a larger sun-aligned tile updated only every ~60m of travel using LOD1 geometry, and composite dynamic casters via WebGL2 depth blit; mount landmarks in a per-landmark `BatchedMesh`.

### P0-8. Post-Processing Bandwidth & `speedBlur.ts` Center Taps

- **Where:** `client/src/render/post/postChain.ts`, `client/src/render/post/bloomPass.ts`, `client/src/render/post/speedBlur.ts`
- **Root Cause:** 4× MSAA `HalfFloatType` scene FBO + 13-pass `UnrealBloomPass`; `speedBlur.ts` runs 6 extra texture taps across the untouched inner 40% of the viewport where `edge == 0`.
- **Zero-Loss Fix:** Early-out `speedBlur` when `edge <= 0.001`; replace 13-pass `UnrealBloomPass` with 4–5 pass half-res Dual-Kawase / Jimenez bloom.

---

## 3. Dynamic Entity, CPU, UI & Memory Bottlenecks (P1–P2)

- **P1-1 (`instanceLayer.ts`, `animalLayer.ts`, `particles.ts`, `skidMarks.ts`):** Dynamic buffers uploaded full capacity every frame (even when `count === 0`) without `addUpdateRange()`, and `InstanceLayer.end()` / `AnimalLayer.end()` ran `computeBoundingSphere()` on CPU every frame across ~30+ layers. `Particles.update()` scanned all 4,096 slots even when empty/nearly empty.
- **P1-2 (`crowdMaterial.ts`, `figures.ts`, `worldView.ts`):** `DoubleSide` disables backface culling on crowd meshes, 12 `texelFetch` per vertex in main & depth passes, 12 separate instanced draw calls across 6 variants × near/far, and redundant per-frame `keepOutside`/`groundHeight` calls for stationary/far pedestrians.
- **P1-3 (`fauna.ts`):** Second independent `ContactShadows` instance (and missing camera culling), per-frame `Motion`/array allocations, and 8 separate `AnimalLayer` draw calls (leash dogs now follow the owners `WorldView` drew, so there is no crowd query left to cache).
- **P1-4 (`car.ts`, `adView.ts`, `landmarkView.ts`):** Own cab issues ~25–45 draw calls (`cabbie.glb` has 37 meshes / 96 primitives); `AdView` creates 15–40+ un-atlased instanced meshes; `LandmarkView` merges all 50 landmarks into one city-wide mesh.
- **P1-5 (`match.ts`, `worldView.ts`, `prediction.ts`):** Per-frame `.map()`, `.bind()`, and `Set` allocations causing minor GC pauses; unconditional pending-input replay in `CarPredictor.reconcile()`.
- **P1-6 (`minimap.ts`):** 128–384 Canvas2D `drawImage()` strip loops at 30 Hz for perspective tilt instead of a single GPU quad.
- **P2-1 (`hud.ts`, `speedometer.ts`, `styles.css`):** Unconditional per-frame CSS style/property mutations, SVG `<path d>` re-tessellation on mph changes, `backdrop-filter: blur(3px)` on `.hud-fog`, and forced synchronous layout (`void node.offsetWidth`).
- **P2-2 (`cityPack.ts`, `cityView.ts`, `badge.ts`):** Unpacked `.twcity` `ArrayBuffer` (71–95 MB) remains pinned in JS heap after WebGL upload instead of releasing static CPU arrays via `onUpload`; `personaBadge` spawns a secondary WebGL context with synchronous `toDataURL`.

---

## 4. Phased Implementation Roadmap & Target Budgets

### Phase 1 — Quick Wins (Strictly Zero Visual/Gameplay Loss)

1. Disable `BatchedMesh.sortObjects` and spatially bucket `StreetLife` reculling (`streetLife.ts`).
2. Add bounded `addUpdateRange` uploads, skip empty uploads, and drop per-frame `computeBoundingSphere()` in `InstanceLayer`, `AnimalLayer`, `Particles`, and `SkidMarks`.
3. Replace `pow()` calls in `toneCurve.ts` `gradedCurve()` with `< 0.1 / 255` `sqrt` polynomial evaluation.
4. Early-out `speedBlur.ts` inside the untouched center (`edge <= 0.001`).
5. Pass `camera` to `Fauna` `ContactShadows`, bound `leadPositions` uploads, and eliminate per-frame `Fauna` scratch allocations.
6. ~~Release static city geometry CPU buffers after WebGL upload via `onUpload` in `CityView`.~~ Tried and reverted (2026-12-08): the road and ground stopped drawing.
7. Dirty-check `Hud` DOM/CSS mutations, keep `.hud-speedlines` hidden when inactive, animate `Speedometer` live arc via `stroke-dashoffset` instead of re-tessellating `<path d>`, add `will-change` compositor hints, and remove per-frame closure/array allocations in `Match.render()`.

### Phase 2 — High-Impact GPU Pipeline Overhaul

8. Remove terrain `discard` (`riverMask`) via `citybake` clipping, draw buildings before ground, and draw opaque ground top-down with `depthWrite: true`; bake `occlusion` into ground AO.
9. Split `facadeMaterial` (`near` / `far` / `outskirts`), remove `textureGrad` on continuous UVs, move planar tangent math to vertex shader, and migrate facade/shopfront atlases to KTX2 `TEXTURE_2D_ARRAY`.
10. Cache static city shadow map tile with LOD1 casters and composite dynamic casters via WebGL2 depth blit.
11. Replace 13-pass `UnrealBloomPass` with 4–5 pass half-res Dual-Kawase / Jimenez bloom.
12. Render tilted minimap ground on GPU instead of 128–384 Canvas2D strips.

### Phase 3 — Structural Geometry & Visibility Architecture

13. Offline-baked 2.5D conservative street-level PVS in `.twcity` packs.
14. Adaptive road tessellation (`460k → ~90k` tris), `BatchedMesh` building chunks (64–128m) with GPU palette lookup and LOD1 (`> 140m`).
15. Merge own-cab static meshes, batch landmarks per landmark, atlas ad creatives, batch all 9 fauna species, and switch crowd meshes to `FrontSide` + compressed bone skinning.

### Target Budgets (Locked 60 FPS on Budget Hardware)

- **Draw calls:** `< 60` per frame (down from `~220–350+` with shadows)
- **Submitted triangles:** `< 120k–180k` visible per frame
- **Ground overdraw:** `~1.0×–1.2×` (down from `4×–6×`)
- **Main-thread JS frame time:** `< 3.0 ms` p99
- **Peak JS + WebGL city RAM:** `< 120 MB`

### Verification Strategy

- Visual parity via `npm run art:capture` + `npm run art:diff` (`SSIM > 0.995` across London viewpoints).
- Runtime GPU/CPU pass timing via `window.__taxiworld.stats()` (`PassTimer` in `client/src/play/levelScene.ts`).

### Hitch captures (dev builds)

`DevBridge` records hitches, GPU queue stalls, network snapshot stalls, WebGL context losses, and uncaught tick/window errors into a persistent log (`client/src/dev/hitchLog.ts`, `taxiworld.dev.hitches.v1`), including:

- **WebGL2 `GpuFence` (`client/src/dev/gpuFence.ts`):** Non-blocking `fenceSync` queue latency (`gpuQ`, works in Firefox/Chrome/Safari without `EXT_disjoint_timer_query_webgl2`), automatically logging `gpu-stall` events on `>= 500 ms` queue stalls and `5 s` ongoing checkpoints.
- **Full `Match.tick()` phase timings:** `[pred=... world=... bake=... cull=... render=... hud=...]` inside every frame record, plus `longtask`, `dpr`, `cab-batch`, and `programs+N` timeline notes.
- **Network stall & error watchdogs:** Logs WebSocket state transitions, `net-stall` events when server snapshots pause `>= 1000 ms`, `webglcontextlost`/`restored`, `window.error`/`unhandledrejection`, and `gl.getError()` sampled at hitch time.

After a freeze in a dev build (or right when one happens via the Perf panel's **Mark Freeze** button), paste the report back with:

```js
copy(__taxiworld.hitches());
// or mark a freeze immediately:
copy(__taxiworld.markFreeze("what happened"));
```

`__taxiworld.clearHitches()` resets the log. Gaps at or over 1000 ms are excluded from the FPS history (`MAX_FRAME_GAP_MS`) but are captured in the hitch log.
