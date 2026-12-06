---
title: Graphics Programmer gap analysis
tags:
  - art
  - client
  - rendering
date: 2026-12-05
role: Graphics Programmer (rendering lead)
---

# Graphics Programmer gap analysis: lighting, shading, post and budgets

Scope: sun, fill and environment light, shadows, AO, shading model, reflections, tone mapping and grade, bloom, atmosphere, blur, anti-aliasing and filtering, and per-profile render budgets. Baseline: three `0.187.0` (`client/package.json`), `main` as checked out on 2026-12-05. Builds on [[Production Quality Backlog]] (P0-02, P0-04, P0-21, P1-03, P1-08, P1-19) and [[Graphics Gap]].

Images reviewed: all five reference frames, all four boards, the five supplied captures, and two extra captures of `?shot=corner` in the `phone` and `low` profiles (scratch, not kept). Colour samples are 20×20 px averages taken with ImageMagick from the 1400 px JPEGs.

## 1. Look analysis (references)

- **Lighting model.** A strong warm key (golden, low-ish sun) over a strong cool fill. Shadows are never dark: they are lifted and shift to blue-violet. Sunlit asphalt in `london-pickup` samples around `#61556D`, and in `ny-downtown-rush` and `sf-dropoff` around `#786173` and `#AB9EAC`: a warm mauve-grey at mid value, never near-black. Pavement is warm light grey (`#AE9BA1`). Sunlit stone is a saturated cream (`#DCA46F`). The sky zenith is a saturated cyan-blue (`#2FA5FD`).
- **Faceted shading.** Every model is flat-shaded. The look comes from large value steps between facets: the top plane is brightest, the sun side is warm and mid, the shade side is cool. Bevels catch thin highlight strips. The taxi board and the NY kit board show PBR-stylised paint: each facet carries one broad patch of sky reflection, with a sharp specular glint on bevels. The board floor is glossy. No ink outlines, no toon banding.
- **Material response.** Paint is glossy and reflective (toy plastic). Glass is dark and translucent with a sky gradient. Lamps are distinct emissive blocks with a halo (headlights, tail lights, roof sign "illuminated"). Masonry, fabric and foliage are matte. In `ny-downtown-rush` the road is glossy: tail lights and the sky streak across it.
- **Atmosphere.** Clear separation: the midground (≤ 150 m) is crisp and saturated. Background landmarks and skylines (Parliament, the NY skyline, the bay in SF) are lifted towards a pale cyan-lavender but keep their silhouette and some saturation. That is aerial perspective, not grey fog.
- **Post.** High saturation with warm highlights and cool shadows (a split-tone). Bloom on lamps, rings, coins and sparks. Strong peripheral motion and radial blur at speed (`ny-downtown-rush`, `sf-dropoff`, `sf-big-air`) while the cab stays sharp. Slight background softness in `london-pickup` only; no tilt-shift.
- **Contact and texture frequency.** Dark contact under tyres, people and props, and baked-AO-style darkening in wheel wells, under awnings and at every joint. Texture frequency is low: detail comes from silhouettes and colour blocks, with no noise, moiré or shimmer.

## 2. Current state (build)

What exists, with file refs:

| System       | Now                                                                                                                                                                                                                                                            | Matches the refs?                                                                                       |
| ------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Tone mapping | `NeutralToneMapping`, exposure 1 (`render/stage.ts:30,104-105`)                                                                                                                                                                                                | The right curve for saturated hues. Its toe crushes darks (see GFX-01).                                 |
| Sun          | `#FFE8CD` at 3.15, about 38°, PCF radius 2 (`stage.ts:40,121-124`; `shadowSnap.ts:3`)                                                                                                                                                                          | Warm enough, but the key-to-fill balance is off                                                         |
| Fill         | Hemisphere `#EEF1F7` / `#B7AEA2` at 1.6 (`stage.ts:41,115`)                                                                                                                                                                                                    | Near-white sky fill: shadows read grey-blue and dark, not saturated cool                                |
| Environment  | Painted sky through PMREM, `scene.environmentIntensity` 0.26 (`stage.ts:35,137-147`)                                                                                                                                                                           | Too weak for paint (GFX-05)                                                                             |
| Shadows      | 2048² over ±90 m on desktop, 1024² over ±70 m on phone, none on low. Texel-snapped, 25 m lead (`stage.ts:31-32,153-163`). In r187 `PCFShadowMap` uses 5 Vogel-disk taps with IGN rotation                                                                      | Crisp near shadows. Nothing beyond about 115 m, and none at all on low (`gfx-low-corner`)               |
| AO           | GTAO, desktop only, half resolution, 12 samples, clipped at 300 m (`post/postSettings.ts:34-41`, `post/occlusionPass.ts`). Baked wall-foot `WALL_OCCLUSION`, ground skirts (`groundOcclusion.ts`), radial contact blobs (`contactShadows.ts`) on every profile | Baked cues match. GTAO is almost invisible: the desktop and phone corner captures are nearly identical. |
| Flat shading | Derivative flat normals with the NaN guard (`flatNormals.ts`). The facade uses per-face normals                                                                                                                                                                | **Matches.** Keep.                                                                                      |
| Materials    | `MeshStandardMaterial` everywhere. Paint roughness 0.37, metalness 0.12 (`models/car.ts:69-70`). Glass opacity 0.16 (`car.ts:81-90`)                                                                                                                           | The right model. The parameters undersell gloss.                                                        |
| Post         | Desktop: MSAA ×4 half-float RT → GTAO → bloom (0.32 / r 0.35 / threshold 2.4) → grade (sat 1.04, contrast 1.02, vignette 0.09). Phone: MSAA RT → grade. Low: direct (`post/postChain.ts`, `postSettings.ts:32-50`)                                             | The grade is too mild. Bloom never triggers in daylight. Phone pays for a whole composer just to grade. |
| Fog          | Linear from 300 m to `fogFar` 850 / 700 / 550, horizon `#8CD6FE`, wall-haze tint (`sky.ts:6-8`, `fogTint.ts`)                                                                                                                                                  | The far fade exists. There is no aerial colour shift in the 150–400 m band.                             |
| Lamp glow    | Halo sprites on the **own cab only** (`car.ts:56-57,138-160`)                                                                                                                                                                                                  | Traffic and remote-cab lamps get no glow on phone or low                                                |
| Speed FX     | FOV kick, shake, speed-line overlay, `SpeedTrails` ribbons, wheel blur discs ([[UI and VFX#VFX]])                                                                                                                                                              | No screen-space motion blur                                                                             |
| Filtering    | Anisotropy 16 / 4 / 2 (`quality.ts:38,52,66`). `textureGrad` throughout the facade shader. Shopfront atlas is a canvas with auto mips (`facadeAtlas.ts:173-210`)                                                                                               | Shopfront moiré and blind speckle are visible (`current-pickup`)                                        |
| KTX2         | Prop atlas, surface packs, facade maps and sky (`ktx2.ts`, [[Textures#KTX2 encoding]])                                                                                                                                                                         | Done. The facade and shopfront canvases are still uncompressed RGBA.                                    |
| Warm-up      | `Stage.warm` → `compileAsync` against the post target, texture upload, one hidden frame                                                                                                                                                                        | **Matches.** New shader variants must go through it.                                                    |

Measured in the captures:

- Sunlit asphalt is about `#4B4C59`–`#5C5960`.
- Shadowed asphalt is `#202A43`–`#2B334A`: near-black navy, and most of the chase frame in `current-corner`, `current-pickup` and `current-drive-start`.
- Wall stone `#93926A` reads olive and grimy.
- Sky `#92BADF` is pale.

The math explains the road:

- Major-road albedo is `#626366` (`cityGeometry.ts:179`), about 0.12 linear, before the asphalt channel darkens it (`groundDetail.ts:9`).
- In shade it receives only hemisphere/π plus 0.26 of the environment, about 0.04–0.05 linear.
- Neutral's toe (`offset = x − 6.25x²` below 0.08, mirrored in `sky.ts:23-27`) maps 0.05 to 0.016.
- The shade is therefore crushed to about 31 % before output.

The `low` capture has no shadow map, so its road reads mid-grey and its value is closer to the reference. The frame is flatter, though.

Doc drift: [[Graphics Gap]] step 2 "Done" lists values the code does not have (sun `#FFE0B8` 3.4, hemisphere 1.2, environment 0.15, grade 1.1/1.1, bloom 1.8, paint roughness 0.18). [[UI and VFX#Lighting and post]] says phones run without MSAA; `postSettings("light")` uses 4 samples.

## 3. Gap list

| ID     | Gap                                                                                                                                                        | Evidence                                                                                | Impact                         | Effort | Build/tune                    |
| ------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------------------ | ------ | ----------------------------- |
| GFX-01 | Shadowed surfaces crushed to near-black navy: Neutral toe plus weak fill plus dark albedo                                                                  | `current-corner`, `current-pickup`, `current-drive-start` vs `london-pickup`            | H                              | S      | tune                          |
| GFX-02 | No warm-key/cool-fill split. The fill is near-white, shadows go grey, facet value steps are weak                                                           | `current-traffic` cab sides vs board facets                                             | H                              | S      | tune                          |
| GFX-03 | Grade too mild (sat 1.04, contrast 1.02). No split-tone. Sky and stone desaturated                                                                         | sky `#92BADF` vs `#2FA5FD`, stone `#93926A` vs `#DCA46F`                                | H                              | S      | tune + build (split-tone)     |
| GFX-04 | Low gets no grade at all. Phone runs a half-float MSAA composer only to grade, which costs memory and a resolve per frame                                  | `gfx-low-corner` (paler sky, known in [[Graphics Gap]])                                 | H on low, M perf on phone      | M      | build                         |
| GFX-05 | Paint, glass and water reflect the sky at 0.26: `material.envMapIntensity` is ignored while `material.envMap` is null (three `WebGLRenderer.js:2747-2749`) | cab looks matte in all captures vs taxi board                                           | H                              | S      | tune                          |
| GFX-06 | No aerial perspective between 150 and 400 m: landmarks and skyline crisp and unshifted, then a linear fade to the horizon                                  | `current-traffic`, `current-pickup` (Parliament) vs `london-pickup`, `ny-downtown-rush` | M                              | S      | tune (fog chunk)              |
| GFX-07 | No shadows beyond about 115 m on desktop and phone; no shadows at all on low                                                                               | `current-traffic` far blocks, `gfx-low-corner`                                          | H on low, M elsewhere          | L      | build                         |
| GFX-08 | No crevice AO on models for phone and low (wheel wells, under awnings, eaves, joints). GTAO costs desktop time for an almost invisible result              | `current-corner` vs `gfx-phone-corner` near-identical; boards                           | M                              | M      | build (bake) + tune (GTAO)    |
| GFX-09 | Nothing glows in daylight: bloom threshold 2.4, and traffic and remote cabs have no lamp halos                                                             | `current-traffic` blue car and bus vs refs' tail-light halos                            | M                              | M      | tune + build                  |
| GFX-10 | High-frequency shimmer and moiré on shopfront art and office blinds                                                                                        | `current-pickup` shopfronts                                                             | H (backlog "Reduce on screen") | S–M    | tune                          |
| GFX-11 | Specular aliasing from wall normal maps and parallax at distance                                                                                           | `current-drive-start` mid-distance brick, `current-drive-moving`                        | M                              | S      | tune                          |
| GFX-12 | Facade weathering reads as grime under arcade light (`WEATHERING` soot 0.6, `MOTTLE` 0.35, `facadeAtlas.ts:47-56`)                                         | `current-corner` olive walls                                                            | M                              | S      | tune                          |
| GFX-13 | No peripheral or radial motion blur at speed                                                                                                               | `ny-downtown-rush`, `sf-dropoff` vs `current-drive-moving`                              | M                              | M      | build (desktop)               |
| GFX-14 | Glossy, wet-look road for NY                                                                                                                               | `ny-downtown-rush`                                                                      | L for London, M for NY (P2)    | M      | build                         |
| GFX-15 | Albedo audit: road, pavement and kerb albedos plus the ground-pack multiply sit too low and too cool for the new rig                                       | asphalt `#626366` and `STRENGTH.asphalt` 0.34                                           | H (with GFX-01)                | S      | tune                          |
| GFX-16 | Road ribbons (about 313k tris), markings (61k) and terrain (118k) are each one mesh, so they are never frustum-culled                                      | [[Client#Performance]]                                                                  | M (phone perf)                 | M      | build                         |
| GFX-17 | No per-pass GPU timing and no per-profile frame budget, so phone cost cannot be judged (P0-21)                                                             | [[Client#Busy scene]] has headless numbers only                                         | enabler                        | S      | build                         |
| GFX-18 | Facade and shopfront canvas atlases are uncompressed RGBA with mips: the largest texture residency on phone                                                | `facadeAtlas.ts:222-245`                                                                | M (perf)                       | M      | build (P1)                    |
| GFX-19 | Phone ground anisotropy 4 blurs and shimmers grazing roads in the chase cam                                                                                | `current-drive-start` far road                                                          | L–M                            | S      | tune                          |
| GFX-20 | DOF and tilt-shift                                                                                                                                         | refs barely use it                                                                      | L                              | —      | **do not build** for gameplay |
| GFX-21 | Lighting docs out of sync with code                                                                                                                        | see §2                                                                                  | process                        | S      | tune                          |

## 4. Implementation tasks (in order)

Shared rule for every task: keep one `MeshStandardMaterial` path. Global shader patches follow the existing `flatNormals.ts` and `fogTint.ts` pattern: patch `ShaderChunk` once, throw if the anchor is missing, and load before the first compile. Every new variant goes through `Stage.warm`.

### T1 · Baseline and colour probes (S) — enables everything; with P0-01 and P0-03

- Capture `?shot=corner|pickup|traffic` × `desktop|phone|low` at 1600×900, before any change.
- Record patch probes (sunlit asphalt, shaded asphalt, sunlit pavement, wall in sun, wall in shade, sky zenith, cab roof, cab side) with fixed pixel boxes per preset, using `magick … -crop 20x20+X+Y -resize 1x1 txt:`. This is a procedure; no new code or dependency.
- Add GPU timing to the dev `__taxiworld.stats()` (GFX-17): `EXT_disjoint_timer_query_webgl2` around the scene render, GTAO, bloom and grade. Where the extension is missing (it is often absent on iOS Safari), report `undefined`.
- Acceptance: a table in [[Improvement Loop]] with probes and pass timings per profile. It is re-run after every task below.

### T2 · Daylight rig retune (S) — GFX-01, 02, 15; P0-02

Files: `stage.ts:30,35,40-41`, `cityGeometry.ts:178-190` (`ROAD_COLORS`, `PAVEMENT_BLEND`, `KERB_SHADE`), `groundDetail.ts:9` (`STRENGTH`).

Starting values, to be iterated against T1 probes:

| Item                                                                             | Value                                             |
| -------------------------------------------------------------------------------- | ------------------------------------------------- |
| Sun                                                                              | `#FFD9A8`, 3.4                                    |
| Hemisphere sky                                                                   | saturated `#9FC4FF`                               |
| Hemisphere ground                                                                | warm `#C9A988`                                    |
| Hemisphere intensity                                                             | 1.8                                               |
| `scene.environmentIntensity` (diffuse sky fill, now coloured by the painted sky) | 0.45                                              |
| Exposure                                                                         | 1.1                                               |
| Major road                                                                       | `#77727C`                                         |
| Minor road                                                                       | `#7E7983`                                         |
| Pavement blend                                                                   | warm `#CBBFAF`                                    |
| `STRENGTH.asphalt`                                                               | 0.34 → 0.22, so the pack adds grain, not darkness |

Rule for every discipline: albedo lives in sRGB 0.30–0.85; only tyres, trim and true crevices go below.

Acceptance in captures:

- Shaded asphalt ≥ L* 32 with a blue-violet hue (around `#4D5272`).
- Sunlit asphalt L* 45–55, warm-neutral.
- Sunlit pavement not clipped (≤ `#E0D6C8`).
- The cab's top, sun side and shade side separate by ≥ 12 L* each.
- In greyscale the cab still separates from the street (backlog art-direction rule).

Phone and low: same constants (uniforms), zero cost.

Dependency: environment artist (palette sign-off).

### T3 · Grade in the tone curve; drop the phone composer (M) — GFX-03, 04

- Patch `ShaderChunk.tonemapping_pars_fragment` and set `renderer.toneMapping = CustomToneMapping`. The custom function runs three's Neutral curve, then:
  - saturation 1.18
  - contrast 1.06
  - split-tone: shadows pulled towards `#5C6BFF` at about 8 %, highlights towards `#FFC98A` at about 6 %, weighted by luma
- The constants are templated into the chunk at start-up, the same way `hazeWalls` does it.
- **Every profile gets the same grade from one function.** Direct-to-canvas renders (phone, low) apply it per fragment in each material. On desktop, `OutputPass` picks up `CUSTOM_TONE_MAPPING`, so `GradePass` (`post/gradePass.ts`) keeps only the vignette.
- Move the vignette to a CSS radial-gradient overlay. It then costs no shader or render pass on any profile (the compositor blends one alpha layer).
- Delete the `light` post level (`quality.ts:20`, `postSettings.ts:46-48`). Phone renders straight to the canvas with `antialias: true`.
- On tile-based mobile GPUs the canvas MSAA resolves on-tile. That removes:
  - the RGBA16F ×4 MSAA target, about 35 MB at 585×1266 drawing-buffer px (×12 B×4 samples)
  - its resolve blit
  - one full-screen pass per frame
- `horizonFog` (`sky.ts:36-38`) must then pass the fog colour through the same curve for every direct profile. Three applies fog after tone mapping.

Acceptance:

- The phone and low captures match desktop's grade within ΔE ≈ 3 on the T1 probes.
- Sky zenith saturation ≥ 0.6 (HSV).
- Phone pass count drops to 1 (`renderer.info`).
- No visible banding in the sky. If banding appears, add `dithering: true` on the sky material.

Dependency: texture artist. Repaint or saturate the sky panorama only if the grade alone misses.

### T4 · Real reflections on paint, glass and water (S) — GFX-05

- Expose `Stage.environment` (the PMREM texture) and assign it as `material.envMap` on paint (`parts.ts:19-23` `paint()`, the cloned finishes in `car.ts:436-446`), `CHROME`, `CAB_GLASS` and the water material. The material's own `envMapIntensity` then applies.
- Values: paint 1.0, chrome 1.3, glass 1.4.
- Glass: opacity 0.16 → 0.5 with colour `#0D1820`, so it reads dark and translucent like the board. Check driver visibility with P0-06.
- Keep paint roughness at 0.37 for broad facet patches and judge on captures. Do not use `MeshPhysicalMaterial` clearcoat: it adds a variant for a highlight that the bevels already give.
- The garage preview keeps its gradient environment (`environment.ts`).
- Phone cost: none per frame beyond the PMREM samples the paint already does.
- Acceptance: on the `corner` rear-three-quarter view the cab roof and boot show a visible sky gradient, and the glass reads darker than the body in greyscale.
- Dependency: vehicle artist. Material names `paint*`, `glass` and `chrome` must survive the Tripo/Blender rebuild (P0-05).

### T5 · Aerial perspective (S) — GFX-06; P1-08

- Extend `wallHazedFog` (`fogTint.ts:10-27`) with a second term: `aerial = smoothstep(150, 650, vFogDepth) * 0.32`, mixing towards a lavender-cyan `#B4CCF2` (desaturate by 25 %, lift value) before the existing horizon fade.
- Skip the aerial term on the sky sphere (`fog: false`, already) and on emissives.
- Do not move `FOG_NEAR` (300 m): the backlog warns against hazy midground.
- Cost: a few ALU per fragment, everywhere.
- Acceptance: in `current-traffic` Elizabeth Tower and the far blocks shift visibly bluer than the bridge (ΔL* +8 to +12), while anything under 120 m is unchanged on the probes.

### T6 · Shimmer and texture noise (S–M) — GFX-10, 11, 19; P0-04, P1-03

- **Shopfront:** bias the shopfront `textureGrad` by ×1.6 (about +0.7 mip) at `facadeAtlas.ts:353`, and the facade atlas by ×1.25 (`:480-492`). Ask the texture artist to pre-blur the storefront art's lattice detail below 2 px at the 256 px tile.
- **Normal maps:** fade the wall normal-map strength by the UV derivative length (a Toksvig-style taper: full strength under 1 texel per pixel, zero at 4). Raise roughness as the normal fades, so sunlit bricks stop sparkling.
- **Grazing roads:** set phone ground-pack anisotropy to 8 (`groundDetail.ts:45`, a ground-only override). Measure the bandwidth in T1.
- **AA passes:** none needed. MSAA already handles edges. TAA (`TAARenderPass` accumulates only while the camera is still) and FXAA or SMAA do not fix texture shimmer.
- **Acceptance:** render each preset twice with the camera shifted 0.25 px. The mean absolute difference over the facade region drops ≥ 50 %. Visually, the shopfronts in `current-pickup` read as signs and windows, not noise.
- **Phone:** the bias reduces bandwidth.

### T7 · Daylight glow (M) — GFX-09

- **Bloom (desktop):** threshold 2.4 → 1.7, strength 0.32 → 0.45 (`postSettings.ts:33`).
- **Emissive audit** so that lamps clear the threshold and sunlit paint does not, except glints:
  - `BRAKE_GLOW` 3, `HEADLIGHT_GLOW` 2.4 (`car.ts:46-49`)
  - the prop glow `BatchedMesh`
  - markers and coins
- **Halos everywhere:** move the own-cab halo sprite logic into one additive `InstanceLayer` for every cab and traffic car within 120 m. That is one draw call, `depthWrite: false`, view-dependent fade as today. This is the phone and low glow, because they have no bloom.
- **Phone cost:** 1 draw call plus overdraw from small quads.
- **Acceptance:** on `traffic`, bus and car tail lights show halos on all three profiles. On desktop no sunlit surface other than lamps and spec glints blooms. Check the bloom NaN cap (`bloomPass.ts`) still holds.
- **Dependency:** VFX (keep the halo style consistent with markers).

### T8 · Baked vertex AO, then decide GTAO (M) — GFX-08

- **Tech art:** the Blender scripts (`tools/art/*.py`) bake Cycles AO into a vertex attribute `ao` on the cab, traffic, props, trees and characters. That is a one-off per asset in the existing headless pipeline. Instanced and batched geometry keeps the attribute through `modelBake.ts`.
- **Client:** patch `aomap_fragment` to multiply `ambientOcclusion` by `vAo` when the attribute exists (define `USE_VERTEX_AO`). It affects indirect diffuse and specular only, like a real `aoMap`.
- **Cost:** 1 float per vertex, zero ALU of note, on every profile.
- **Then A/B GTAO** (`postSettings.ts:34-41`) at radius 0.6 m and intensity 1.0 against off, with the T1 timer. If its added crevice value is under the baked result, delete `OcclusionPass` and the depth texture in `postChain.ts`. That saves the half-res GTAO plus denoise (expect 1–3 ms on a laptop iGPU) and makes all profiles look alike.
- **Acceptance:** wheel wells, awning undersides and tree crowns show darkening in `gfx-low-corner`-equivalent captures.
- **Dependency:** tech art, vehicle artist, character artist.

### T9 · Static sun-shadow map for distance and low (L) — GFX-07

- The sun is fixed (`SUN_DIRECTION`, `shadowSnap.ts:3`) and the city is static, so render a static depth map once at load. Use an orthographic camera along the sun over the city bounds plus outskirts. London is 2215 × 1668 m.
  - desktop and phone: `DEPTH_COMPONENT16`, 2048² (about 1.2 m per texel, 8 MB)
  - low: 1024² (2 MB)
- Casters: building chunks, bridges, landmarks. No props or actors.
- **Sampling:** patch `lights_fragment_begin` so that directional light 0 multiplies by the static term. On desktop and phone, blend from dynamic to static over the last 15 m of the dynamic box. On low, the static term is the only shadow.
- **Cost:**
  - One render at load: about 230k building tris, under 100 ms on mid hardware. Add it to the warm-up.
  - One hardware-compare tap (2×2 PCF) per lit fragment on receivers.
  - No per-frame shadow pass on low.
- New module `render/sunShadowBake.ts`, with a test of the bounds and texel math as `shadowSnap.test.ts` does.
- **Acceptance:**
  - `traffic` far blocks show cast shadows on desktop.
  - `gfx-low-corner` shows the building shadow across the road, as phone does, at low resolution.
  - No seam visible at the dynamic-to-static handover while driving.
- **Risk:** street-level leaks at 1–2 m per texel. Receivers below 2 m need a bias tuned in the T1 captures.

### T10 · Cullable ground meshes (M) — GFX-16; P1-19

- Split roads plus kerbs, markings and terrain into the existing 256 m chunk grid used for buildings (`cityView.ts`, `cityGeometry.ts`). Keep the per-layer `renderOrder` (`GROUND_LAYERS`) so the depth-free layering still holds.
- **Built (Phase 1):** one `BatchedMesh` per ground layer with an instance per chunk and draw tier, so the cost is +0 draw calls and the chase-view triangles drop 36–60 % (see [[Client#Performance]]). The plan below proposed one mesh per chunk, which cost +60–140 calls when measured.
- Cost: about +15–25 visible draw calls; submitted triangles drop from about 490k (always) to the visible set, roughly 40–60 % in a chase view.
- Acceptance via `__taxiworld.stats()`:
  - chase-view triangles −40 %
  - calls stay inside the T1 budgets below
  - no new seams or z-fighting at chunk borders in `pickup` and `traffic`

### T11 · Speed blur, desktop (M) — GFX-13

- Fold a radial blur into the remaining desktop grade/output pass. Use 6 taps towards the screen centre, weighted by an edge mask (centre 40 % untouched) and by `speed / topSpeed` above 70 %, matching the `SpeedTrails` ramp. The uniform is 0 when slow, and the shader skips on a coherent branch.
- No extra pass. About 0.5–1 ms at 1.75 DPR on an iGPU.
- Off on phone and low (fill rate). The CSS speed lines stay.
- Off with `prefers-reduced-motion`.
- Acceptance: a clip at Dash shows streaked periphery and a sharp cab.
- Dependency: VFX (do not double up with speed lines on desktop).

### T12 · Arcade weathering pass (S) — GFX-12

Halve `WEATHERING.soot` (0.6 → 0.3) and `MOTTLE.strength` (0.35 → 0.18) in `facadeAtlas.ts:47-56`, after T2 and T3, because the new light changes how grime reads.

Acceptance: walls in `corner` read as clean cream stone, not olive.

Dependency: texture artist (this is the judgement call [[Graphics Gap]] left open).

### T13 · Residency (P1, M) — GFX-18; P1-19

- Bake the static facade atlas rows offline to KTX2 (UASTC for the facade, ETC1S for shopfronts) through `tools/art/ktx2.sh`. Keep runtime canvas compositing only for rows that truly vary.
- Add adaptive DPR on phone (1.0–1.5, stepped on T1 frame-time percentiles).

### T14 · NY wet road (P2, M) — GFX-14

Use a per-city ground preset: asphalt roughness 0.95 → 0.45 with an explicit sky `envMap` (Fresnel gives the sheen), plus stretched additive reflection quads under tail lights and neon in the T7 halo layer.

Planar reflections and `SSRPass` are rejected: a second scene render or a full-res ray march, impossible on phone.

### T15 · Docs (S) — GFX-21

Update [[UI and VFX#Lighting and post]], [[Art Direction#Lighting & rendering (three.js)]], [[Graphics Gap]] step 2, [[Client#Quality profile]] and [[Client#Render pipeline]] with the final values, the removed `light` level, the tone-curve grade, the static shadow map and the budgets.

### Phone cost per technique

| Technique                                                  | Phone cost                                          | Phone decision                 |
| ---------------------------------------------------------- | --------------------------------------------------- | ------------------------------ |
| Rig retune (T2), aerial fog (T5), grade in tone curve (T3) | uniforms and a few ALU                              | on                             |
| Composer removal (T3)                                      | saves about 35 MB, a resolve and a full-screen pass | on                             |
| Explicit env reflections (T4)                              | none beyond the existing PMREM sample               | on                             |
| Halo layer (T7)                                            | 1 call plus small-quad overdraw                     | on                             |
| Bloom                                                      | about 14 calls plus 5 mip blurs at full DPR         | off                            |
| Vertex AO (T8)                                             | 4 B per vertex                                      | on                             |
| GTAO                                                       | half-res plus denoise, 2–4 ms or more               | off (maybe removed everywhere) |
| Static shadows (T9)                                        | 8 MB plus 1 tap per fragment                        | on (low: 2 MB)                 |
| Dynamic shadow 1024²                                       | 1 extra pass over casters                           | on, not low                    |
| Radial blur                                                | 6 taps per pixel                                    | off                            |
| SMAA, TAA, DOF, SSR, planar reflections                    | —                                                   | not built                      |

### Proposed budgets (to confirm on devices in P0-21)

| Profile | Draw calls (incl. shadow) | Rendered tris | Full-screen passes                | Texture GPU memory | Frame target            |
| ------- | ------------------------- | ------------- | --------------------------------- | ------------------ | ----------------------- |
| desktop | ≤ 220 (busy now 141–155)  | ≤ 1.2 M       | ≤ 3 (GTAO if kept, bloom, output) | ≤ 64 MB            | 60 fps, p95 ≤ 16.7 ms   |
| phone   | ≤ 140                     | ≤ 600 k       | 0                                 | ≤ 40 MB            | 30 fps, p95 ≤ 33 ms     |
| low     | ≤ 110                     | ≤ 400 k       | 0                                 | ≤ 24 MB            | 30 fps on a weak device |

## 5. Risks and open questions

1. **Approval of the light.** T2 and T3 change every surface's look at once. Approve them before environment, vehicle or texture batches are judged, or those batches get tuned against the wrong light (the backlog's "review cab and corner under the same daylight"). Who signs off: art director or producer?
2. **The tone curve owns the grade.** That means fog, sky and UI-in-3D (sprites, hit words) are graded per material. Hit words and markers may need `toneMapped: false` to stay on-brand. Confirm with UI/VFX.
3. **Deleting `light` and possibly GTAO** follows "replace, don't deprecate". It removes a phone and desktop option permanently. OK?
4. **Static shadow map resolution.** About 1.2 m per texel suits distance, not kerb detail. On low it is the only shadow source, so street-level shadows will be soft and blocky. Acceptable for low, or should low get a small dynamic map near the cab instead (1 extra pass)?
5. **No real-device numbers exist.** All phone costs above are estimates. Headless runs on SwiftShader. T1's GPU timer is often unavailable on iOS Safari, where frame-time percentiles must stand in. Which test devices (one iPhone, one mid Android, one ≤ 3 GB device for low)?
6. **Grime vs arcade.** Halving weathering reverses part of the wall-layers run. Is the texture lead aligned?
7. **The NY glossy road** is a P2 city-preset decision. London stays dry and matte in sunlight.
8. **Sun fixed at midday.** All baking (T8 AO is light-independent; T9 shadows are not) assumes no day cycle. Is a time-of-day feature planned? If so, T9 must re-bake per sun change (one render, cheap, but not free).
9. **Doc drift** (§2) suggests a later run reverted the step-2 values without updating [[Graphics Gap]]. Confirm the code is the intended baseline before T2.
