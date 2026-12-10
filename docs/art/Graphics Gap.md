---
title: Graphics Gap
tags:
  - art
  - client
  - research
date: 2026-12-03
status: archived
---

# Graphics Gap

What stands between the game today and the concept frames (`docs/gdd/reference/london-pickup.png`, `ny-downtown-rush.png`, `sf-big-air.png`, `sf-dropoff.png`), and the order to close it in. Taxiworld targets phones, so every step is costed for the phone profile.

The research compared `london-pickup.png` with a desktop capture of a London street from the current build (2026-12-03, after the prop atlas and baked facades), and read the renderer setup: `render/stage.ts`, `render/quality.ts`, `render/post/`, `render/environment.ts`.

## What the renderer already has

The rendering pipeline is in place:

- Neutral tone mapping and a sky (ACES before the lighting step; a painted panorama since the buildings run)
- shadows, 2048 px on desktop and 1024 px on phone
- Bloom, desktop only (GTAO was deleted in Phase 2, replaced by baked vertex AO)
- a graded tone curve (saturation, contrast, split-tone) on every profile, and a CSS vignette
- MSAA
- a quality profile per device
- batched props on texture atlases

The gap is mostly content and materials, not missing features.

## The gaps, largest first

| #   | Gap                         | Concept frame                                                                                    | Game today                                                                                                                 |
| --- | --------------------------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------------------------------------------------- |
| 1   | **Characters**              | Stylised people with faces, hair, clothes and big expressive poses; a crowd on every pavement    | Box figures with posed arms; few of them                                                                                   |
| 2   | **Surface materials**       | Every surface has texture: brick courses, stone joints, paving slabs, asphalt grain, roof slates | Flat colour; the walls get their detail only from windows (buildings closed, see below)                                    |
| 3   | **Light and colour**        | Warm, strong sun; deep blue sky; crisp warm shadows with cool fill; saturated but not pastel     | Even, slightly hazy light; pale sky; the road and pavements read blue-grey; shadows weak (sun and fill retuned, see below) |
| 4   | **Car finish**              | Glossy paint catching the sky, dark tyres, chunky proportions                                    | Matte look: the environment map was an indoor studio, so paint reflected grey walls                                        |
| 5   | **Vegetation and dressing** | Lush faceted trees with lit tops along every street; flower beds; buses and traffic in frame     | Sparse trees; few vehicles near the camera                                                                                 |
| 6   | **Sky**                     | Puffy clouds across the frame                                                                    | Flat sky with few clouds in frame (closed by the buildings run, see step 6)                                                |
| 7   | **Landmarks in view**       | Parliament, Big Ben and the Eye fill the background                                              | Terraces close the view; landmarks are older models, not rebuilt against their boards                                      |
| 8   | **Street detail**           | Raised kerbs with bevels, bold lane markings, drain covers                                       | Flat kerbs and thin markings                                                                                               |

## Plan, in order

Each step names its cost on the phone profile. Steps 1 and 2 are cheap and change the look most per hour of work.

### 1. Compressed textures before more atlases (enabler)

The prop and facade atlases, the Codex surface textures, and the Tripo character, animal and cab atlases all add texture memory. WebP and PNG shrink the download but decode to full RGBA on the GPU.

- Ship textures as KTX2 (Basis UASTC for atlases with fine detail, ETC1S for tiling surfaces). three's `KTX2Loader` and the Basis transcoder are already in `node_modules/three/examples`, so this needs no new dependency.
- GPU memory per texture drops about 4–8×. On phones, that is what keeps adding atlases safe.

**Done (2026-12-03).** The prop atlas and the two surface packs ship as KTX2. The prop atlas is ETC1S (`props_atlas-{1024,512,256}.ktx2`) at the time; the desktop 1024 atlas has since moved to UASTC ([[Textures#Prop atlas surfaces]]), and the wall and ground packs are UASTC. The client loads them through `KTX2Loader` in `render/ktx2.ts`, with the transcoder served from three's own `basis/` folder, so no dependency was added. The facade atlas stays a canvas, because it composites painted rows at runtime. Transcoder workers are released after the city loads, so their WASM heap does not stay for the whole session.

Download and GPU memory per profile, from the files at `d4832c8`. Desktop GPU figures assume BC7 (1 byte per texel); phone and low assume ETC2 for the prop atlas (0.5 byte per texel) and ETC2 for the packs (1 byte per texel). Each figure includes its mip chain.

| Profile   | Download before | Download after                                              | GPU before | GPU after |
| --------- | --------------- | ----------------------------------------------------------- | ---------- | --------- |
| `desktop` | 120 KB          | 966 KB: props 158 KB, packs 548 KB, transcoder about 260 KB | 11.2 MB    | 2.1 MB    |
| `phone`   | 47 KB           | 868 KB: props 60 KB, packs 548 KB, transcoder about 260 KB  | 2.8 MB     | 0.87 MB   |
| `low`     | 18.5 KB         | 429 KB: props 22 KB, packs 147 KB, transcoder about 260 KB  | 0.7 MB     | 0.22 MB   |

The packs are `walls-512` and `ground-512` on desktop and phone, and the 256 px pair on low. Before this run the ground detail was a `DataTexture` built on the CPU, so it cost no download. Where the device supports no compressed format, the textures decode to RGBA32 and the GPU column is 4 bytes per texel.

### 2. Light, colour and reflections (cheap, big effect)

- Replace the studio environment with an outdoor one, generated once at load from the sky (`PMREMGenerator`). Car paint and glass then reflect sky. Cost is a one-off at load, nothing per frame.
- Try `NeutralToneMapping` or `AgXToneMapping` against ACES (three has all three). ACES flattens the saturated yellows and reds the concept depends on. Pick by side-by-side captures of the same frame.
- Push the sun warmer and stronger and the hemisphere ground darker, for contrast, with cool shadow fill. Move `fogNear` (220 m) further out so the middle distance is not washed out. Tune with captures against `london-pickup.png`.
- Cost on phone: none per frame. Tone mapping and lights are uniforms.

**Done (2026-12-03; values checked against the code on 2026-12-05).** The studio environment is gone. `Stage` renders the painted sky into the scene environment once per load (`setSky`, `ENVIRONMENT_INTENSITY` 0.12 since Fidelity Phase 1). Neutral tone mapping replaced ACES in `stage.ts` and `garagePreview.ts`. Fidelity Phase 1 rig: exposure 1.1, sun `#FFE0B8` at 3.0 at about 53° elevation from the south-west (`SUN_DIRECTION`), hemisphere fill `#DCD6E2` over `#BFA07F` at 2.75, lilac-grey roads (`#6D6B74` major), pavement `#C2BBB1`, ground-pack asphalt strength 0.22. Fog starts at 300 m instead of 220 m. Since Fidelity Phase 1 the grade is in the tone curve on every profile (saturation 1.18, contrast 1.06, split-tone; `render/toneCurve.ts`), the vignette is CSS, and phone renders direct. Desktop bloom has strength 0.45, radius 0.35 and threshold 1.7, so it only catches lamps, effects and glints in daylight; every cab and traffic car within 120 m carries additive lamp halos in one draw call, on every profile. Car paint has roughness 0.37 and metalness 0.12 (`models/car.ts`). Paint (1.0), chrome (1.3) and the cab glass (1.4, opacity 0.5) carry the sky as their own `envMap`, so their intensity applies. Water no longer reflects the sky: it is the unlit toon water shader (2026-12-08, [[City and Landmarks#Sky, water and distance]]). Values: [[UI and VFX#Lighting and post]].

### 3. Surface textures on the city (medium)

- Multiply the Codex tiling textures over the existing colours:
  - **Walls:** the facade shader samples brick, stucco or stone by building style, using the wall UVs it already has.
  - **Ground:** road, pavement and roofs in world space.
  - **Slopes:** triplanar only where needed.
- One texture array or atlas per group keeps the draw calls where they are.
- Bake ambient occlusion into vertex colours along wall bases and kerbs, because GTAO is off on phones.
- Cost on phone: an extra texture sample or two per pixel on walls and ground. Fill-rate bound, so measure on a real phone.

**Done (2026-12-03).** Walls, roofs and ground use the surface packs. Each face carries a `wallSurface` value: brick, stucco and stone by building style, slate or clay on pitched and mansard roofs, zinc on mansard decks and felt on horizontal faces (`render/cityGeometry.ts`, `render/facades.ts`). The facade shader multiplies the colour by the walls or roofs pack in metres per repeat: brick 1.8 m, stucco and stone 3 m, slate, clay and zinc 2 m, felt 3 m. Walls and roofs use their own UVs, not triplanar projection, and the full table is in [[City and Landmarks#Buildings]]. The ground shader samples the ground pack in world space: asphalt, paving, plaza and grass on a 4 m tile, with 37 m wear patches (`render/groundDetail.ts`). Wall-foot and ground-contact occlusion already existed for every profile (`WALL_OCCLUSION`, `groundOcclusion.ts`), so no vertex-colour bake was added.

### 4. Characters (largest; asset-heavy)

- **Assets:** the [[Tripo Queue]] character kit, plus 4 garment boards ([[Asset Backlog]]).
- **Renderer, heroes:** skinned meshes for the driver and the active fare.
- **Renderer, crowd:** instanced, with animation baked into a texture (vertex animation textures). three has no instanced skinning, and a skinned mesh per pedestrian does not scale on phones.
- **Clips:** a small shared set: idle, walk, wave, cheer, jump into the cab.
- **Assembly:** body, clothes and hair merged per character variant at load, on one character atlas; skin tint and face decals in the shader.
- **Budget:** ≤ 600 tris per assembled pedestrian ([[Art Direction]]).

### 5. Cab and traffic (medium)

- **Player cab:** the Tripo cab on a UV atlas, which needs the car renderer to take textures (as street props now do).
- **Traffic:** the vehicle boards rebuilt in Blender on one vehicle atlas.
- **Look:** glossy paint comes from step 2's environment, not a costlier material.

### 6. Dressing, sky and landmarks (medium)

- **Street dressing:** more trees and planters along streets, and buses in traffic. Instances already cost one draw per batch, so the cost is triangles. Trees are ≤ 420 tris with a 90-tri far LOD ([[City and Landmarks#Prop atlas]]).
- **Sky:** a painted panorama with clouds, in place of the cloud models.
- **Landmarks:** rebuild against their boards on a landmark atlas, and check which streets frame them.
- **Street detail:** bevelled kerbs and bolder lane markings in `roadBed` and `streetMarkings`.

**Done (2026-12-03), except landmarks.** Kerbs rise 0.10 m with a 0.03 m bevel, and centre and lane lines are wider (`cityGeometry.ts`, `streetMarkings.ts`). Dressing is denser: major-road trees every 9 m (was 12), minor-road trees every 11 m (was 15), and plaza-edge planters every 14 m (was 22). Buses were already about 11 % of traffic, so nothing changed there. The cloud models are gone: the sky is a painted panorama with its clouds (see [[City and Landmarks#Sky, water and distance]]). The landmark rebuild is still open and is a separate run. The framing findings are in [[#Visual pass (2026-12-03)]].

## Buildings run (2026-12-03): closed and open

Closed by the buildings run (`docs/superpowers/ledger/buildings.md`):

- The sky: a painted panorama on a camera-following sphere (step 6).
- Building surface textures and roof UVs: the walls, roofs and ground packs, slope and gable UVs in metres, gable coping, chimneys in brick, felt decks, and the phone roof split (step 3 and the buildings section of [[City and Landmarks]]).

Still open:

- Sun-facing facades still look evenly lit.
- Relief is subtle beyond 15 m. The code fades it from full at 10 m to none at 40 m (`RELIEF_FADE` in `render/facadeAtlas.ts`). Closed for walls by the wall layers, see [[#Wall layers (2026-12-03)]]; roofs keep the fade.
- Dormer facade row: placed on street-facing mansard slopes in plan 3.9 ([[City and Landmarks#Buildings]]). The louvre row was removed: flat-roof clutter was dropped by user decision, 2026-12-06.
- ~~Chimney pots~~: dropped in plan 3.9 by user decision (a pot is about 3 px at the median skyline-chimney distance); the unused mesh was removed.
- ~~Low's sky is paler than desktop's, because low has no grade pass.~~ Fixed in Fidelity Phase 1: the grade is in the tone curve on every profile.

Closed by the outskirt roofs run: outskirt blocks have the city roofline with slate, clay or felt roofs within reach, and a haze band out to the edge of the band (see [[City and Landmarks#Sky, water and distance]]).

The download and GPU table in step 1 predates the roofs pack and the sky. The sky's own costs are in [[City and Landmarks#Sky, water and distance]].

Closed by buildings pass 3 (`docs/superpowers/ledger/buildings-3.md`): facade depth from baked normal, occlusion and height maps with a one-step parallax (step 3 and [[Textures#Facade maps]]); chimneys seated on their roofs at every corner; parapets and copings clipped against neighbouring footprints, with corners limited to √2 × their overhang; and a whole-city check as a test (`render/cityCheck.ts`, since replaced by [[City and Landmarks#Building checker]]). The facade tiles ship as lossless WebP.

Still open after pass 3:

- Frame time for the facade maps and the larger tile set is not measured on a real phone.
- The awning row is still drawn on the canvas.
- Beyond 40 m, facade depth comes mostly from occlusion. The parallax step is still fading out there, and it is gone by 70 m (`KIT.parallaxFade`).

## Wall layers (2026-12-03)

Request: "Can you create multiple textures, overlay them on buildings, add some dirt, and noise so those buildings dont look flat? Also we need normal maps for bricks on those buildings" (`docs/superpowers/ledger/wall-layers.md`).

Closed:

- Walls no longer read as flat colour plus windows. Brick, stucco and stone walls carry a material normal map, a per-building mottle, soot patches from the macro weathering with base grime, and drips under the window sills that run down beside the window below ([[City and Landmarks#Buildings]]). Plain office and glass facade walls get the mottle, the weathering and the drips, without a normal map.
- Normal maps for brick, stone and stucco, derived from their colour tiles ([[Textures#Wall normal maps]]). They replace the screen-space derivative bump on walls, which looked blocky and was gone by 40 m. Bricks and joints still catch the sun at 40 m.
- Tiling repetition: the mottle repeats every 9 m against the material's 1.8 or 3 m, and the mottle and weathering are offset per building.
- The weathering tile was repainted with rain streaks and soot patches.

Every quality profile gets the same layers. A brick, stucco or stone wall fragment reads three more texels than before; a plain facade wall fragment reads two more. Download and GPU memory added, with GPU memory counted at 1 byte per texel (BC7 or ASTC) including the mip chain, as in step 1:

| Profile   | Packs                              | Download added | GPU added |
| --------- | ---------------------------------- | -------------- | --------- |
| `desktop` | `wallrelief-512`, `walldetail-512` | 425.8 KB       | 0.67 MiB  |
| `phone`   | `wallrelief-512`, `walldetail-512` | 425.8 KB       | 0.67 MiB  |
| `low`     | `wallrelief-256`, `walldetail-256` | 113.4 KB       | 0.17 MiB  |

The download figures include the repainted walls pack (−2.0 KB at 512, +0.6 KB at 256).

Still open:

- Frame time of the three extra samples is not measured on a real phone.
- Plain walls (office and glass) have no normal map. Plain walls without a facade row (blank side walls) get no layers.
- Round 1 of the dirt was invisible at 40 m (1.9 % RMSE over a whole frame). Round 2 made the soot darken and desaturate, moved the drips beside the window below, where the wall is visible, and raised the mottle. Office concrete now reads as clearly weathered; whether that is too grimy for the arcade look is a judgement call for the art review.
- No streaks run down from the top of the wall except under the parapet above the top window row, and there is no extra darkening under cornices. Both need a wall-top attribute.
- The gothic drip centres follow the kit's lancet positions (−0.5 m and 0.9 m across the bay). Checked at Parliament: the buttress strip sits at the left of each bay and the drips run under the lancets.
- On BC3 and ETC2-EAC the normal map channels bleed into each other and into the mottle and drips, as for the other packs.

## Clean walls (2026-12-06)

Decision D1 of [[Low-Poly Fidelity Plan]] Phase 1: clean it all up, but not flat. Replaces the dirt of [[#Wall layers (2026-12-03)]] (`facadeAtlas.ts`, `facades.ts`).

Closed:

- Soot, drips, the weathering wash, base grime and the plain-wall dirt factor are deleted, with `SILLS`, `DRIPS`, `SOOT`, `WEATHERING` and `PLAIN_DIRT`. The only foot darkening is the contact shade (`WALL_OCCLUSION`, 12 % over 0.6 m, was 42 % over 2.4 m).
- Variation is colour: a large soft hue and value tone (`TONE`, 16 m, no darkening bias), a gentle top gradient (`GRADIENT`), and a per-building jitter of the wall colour inside its palette (`jitterWall`).
- Wall relief fades by the UV derivative (full under 1 texel per pixel, none at 4) and by range (full to 20 m, none at 45 m), with roughness rising as it fades. The distance contrast no longer boosts it.
- Mip bias: shopfront ×1.6 and facade atlas ×1.25. Phone ground pack anisotropy 4 → 8.
- Flat roofs 10 % lighter in L, green-roof share 0.22 → 0.35, awnings kept at 75 % (was 48 %), wall ads have an emissive floor (`WALL_AD_FLOOR`, 0.25 of the creative), route ribbon with outlined solid chevrons.

Still open:

- The `weathering_macro` and `drip_streaks` channels still ship in the packs, unread ([[Textures#Tiles]]).
- Hue of sunlit cream is set by the light and grade, not by the wall pass.

## Building crowns (2026-12-03)

Request: "there are still buildings with missing rooftops or crowns which have like 1px of a window" (`docs/superpowers/ledger/building-crowns.md`).

Closed:

- Missing crowns. Party walls, terrace cuts and walls whose band was clipped by a lower neighbour had no crown, and phone and low drew no edge on uncorniced roofs. Every exposed wall top now gets a crown on every profile ([[City and Landmarks#Buildings]]).
- Sliver windows. The body always carried 0.6 m of attic, so uncorniced tops showed the next row's sill or glass. Party walls ran their window rows from the ground, so a lower neighbour's roof cut a row. Uncorniced bodies now end on a storey line, and rows on exposed party walls start on the first storey line above the neighbour.

Still open:

- 16 samples on 6 buildings still show a cut row or a missing crown at terrace-step corners and on walls under a metre long (b703, b806, b1325, b1542, b1410).
- Outskirt blocks snap to whole storeys since the gb-snap merge. They use the city's attic rule: 0.6 m only where a parapet band is drawn. They still do not probe their neighbours.
- Low draws 40 % more building triangles (134 k → 188 k), since it had no wall-top edges before. Frame time on a real low-end phone is not measured.
- A white box floating over a roof in one of the user's screenshots is not a recorded roof box (the city check finds none floating). It is unexplained.
- A wall one window bay wide that a neighbour covers in part takes the covered band across the whole bay. By the user's whole-bays rule (2026-12-03) this stays: such a wall has no whole uncovered bay, and windows are never narrowed. Walls are now drawn per exposure stretch, and every whole uncovered bay keeps its windows.

## How to judge progress

- Capture the same London street and camera from the current build after each step. Compare it side by side with `london-pickup.png` in the gallery. Ask whether it reads like the frame, not whether it matches pixel for pixel.
- Measure frame time on a real mid-range phone after steps 3 and 4. The headless browser has no GPU and cannot tell.
- Drive it: the frame-match is judged in motion, at the chase camera.

## Visual pass (2026-12-03)

Landmark framing, checked from the street with the done steps in place:

- Elizabeth Tower is visible down Whitehall, but small.
- The London Eye is visible from Victoria Embankment and blocked from Parliament Street.

Remaining gaps, largest first:

1. Landmarks are small or hidden at street level.
2. Grainy speckle on the office curtain-wall blinds.

Closed by the map, roads & bridges pass (2026-12-03):

- Acid yellow-green grass (`#7BD35A` → `#60A847`), jagged 8 m grid park/plaza edges (replaced with conformal adaptive vector areas + stone lawn edging), terrain road-bed cratering & pavement normal corruption (`sinkRoadBed` convexity-only + unsunk `normalHeights`), granite kerb shading + junction outer kerbs + gutter AO, micro-relief + roughness variation in `groundDetail.ts`, and textured cutwater/corniced/pilastered bridges.

Known limits:

- Roof tone bands and ridge strips on flat roofs have no texture (surface 0, `roofPatches` and `roofFurniture`).
- Bricks are squeezed on short walls. The wall UV snaps to 4 m bays, so a 2 m slice shows bricks at half width.
- On BC3 and ETC2-EAC, the four channels in a surface pack bleed into each other. Desktops without BPTC and Android devices without ASTC use these formats. BC7 and ASTC are fine.
- A mild wrap seam in the `tile.py` tiles. `tile.py` no longer makes it, but the tiles accepted before 2026-12-03 still have it until they are re-tiled from their raw images.

## Related

- [[Low-Poly Fidelity Plan]] — the 2026-12-05 full gap analysis and phased plan that supersedes the open items here.

- [[Asset Backlog]]
- [[Tripo Queue]]
- [[Art Direction]]
- [[City and Landmarks]]
- [[Vehicles and Characters]]
- [[Textures]]
