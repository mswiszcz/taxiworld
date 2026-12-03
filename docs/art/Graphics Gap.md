---
title: Graphics Gap
tags:
  - art
  - client
  - research
date: 2026-12-03
---

# Graphics Gap

What stands between the game today and the concept frames (`docs/gdd/reference/london-pickup.png`, `ny-downtown-rush.png`, `sf-big-air.png`, `sf-dropoff.png`), and the order to close it in. Taxiworld targets phones, so every step is costed for the phone profile.

The research compared `london-pickup.png` with a desktop capture of a London street from the current build (2026-12-03, after the prop atlas and baked facades), and read the renderer setup: `render/stage.ts`, `render/quality.ts`, `render/post/`, `render/environment.ts`.

## What the renderer already has

The rendering pipeline is in place:

- ACES tone mapping and a sky dome
- shadows, 2048 px on desktop and 1024 px on phone
- GTAO ambient occlusion and bloom, desktop only
- a saturation, contrast and vignette grade on desktop and phone
- MSAA
- a quality profile per device
- batched props on texture atlases

The gap is mostly content and materials, not missing features.

## The gaps, largest first

| #   | Gap                         | Concept frame                                                                                    | Game today                                                                                            |
| --- | --------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------- |
| 1   | **Characters**              | Stylised people with faces, hair, clothes and big expressive poses; a crowd on every pavement    | Box figures with posed arms; few of them                                                              |
| 2   | **Surface materials**       | Every surface has texture: brick courses, stone joints, paving slabs, asphalt grain, roof slates | Flat colour; the walls get their detail only from windows                                             |
| 3   | **Light and colour**        | Warm, strong sun; deep blue sky; crisp warm shadows with cool fill; saturated but not pastel     | Even, slightly hazy light; pale sky; the road and pavements read blue-grey; shadows weak              |
| 4   | **Car finish**              | Glossy paint catching the sky, dark tyres, chunky proportions                                    | Matte look: the environment map is an indoor studio (`RoomEnvironment`), so paint reflects grey walls |
| 5   | **Vegetation and dressing** | Lush faceted trees with lit tops along every street; flower beds; buses and traffic in frame     | Sparse trees; few vehicles near the camera                                                            |
| 6   | **Sky**                     | Puffy clouds across the frame                                                                    | Cloud models exist but rarely appear in frame                                                         |
| 7   | **Landmarks in view**       | Parliament, Big Ben and the Eye fill the background                                              | Terraces close the view; landmarks are older models, not rebuilt against their boards                 |
| 8   | **Street detail**           | Raised kerbs with bevels, bold lane markings, drain covers                                       | Flat kerbs and thin markings                                                                          |

## Plan, in order

Each step names its cost on the phone profile. Steps 1 and 2 are cheap and change the look most per hour of work.

### 1. Compressed textures before more atlases (enabler)

The prop and facade atlases, the Codex surface textures, and the Tripo character, animal and cab atlases all add texture memory. WebP and PNG shrink the download but decode to full RGBA on the GPU.

- Ship textures as KTX2 (Basis UASTC for atlases with fine detail, ETC1S for tiling surfaces). three's `KTX2Loader` and the Basis transcoder are already in `node_modules/three/examples`, so this needs no new dependency.
- GPU memory per texture drops about 4–8×. On phones, that is what keeps adding atlases safe.

### 2. Light, colour and reflections (cheap, big effect)

- Replace the studio environment with an outdoor one, generated once at load from the sky colours (sky dome plus a ground disc into `PMREMGenerator`). Car paint and glass then reflect sky. Cost is a one-off at load, nothing per frame.
- Try `NeutralToneMapping` or `AgXToneMapping` against ACES (three has all three). ACES flattens the saturated yellows and reds the concept depends on. Pick by side-by-side captures of the same frame.
- Push the sun warmer and stronger and the hemisphere ground darker, for contrast, with cool shadow fill. Move `fogNear` (220 m) further out so the middle distance is not washed out. Tune with captures against `london-pickup.png`.
- Cost on phone: none per frame. Tone mapping and lights are uniforms.

### 3. Surface textures on the city (medium)

- Multiply the Codex tiling textures over the existing colours:
  - **Walls:** the facade shader samples brick, stucco or stone by building style, using the wall UVs it already has.
  - **Ground:** road, pavement and roofs in world space.
  - **Slopes:** triplanar only where needed.
- One texture array or atlas per group keeps the draw calls where they are.
- Bake ambient occlusion into vertex colours along wall bases and kerbs, because GTAO is off on phones.
- Cost on phone: an extra texture sample or two per pixel on walls and ground. Fill-rate bound, so measure on a real phone.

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

- **Street dressing:** more trees and planters along streets, and buses in traffic. Instances already cost one draw per batch, so the cost is triangles. Keep trees at ≤ 200 tris.
- **Sky:** clouds placed where the chase camera looks: low on the horizon, ahead of the cab.
- **Landmarks:** rebuild against their boards on a landmark atlas, and check which streets frame them.
- **Street detail:** bevelled kerbs and bolder lane markings in `roadBed` and `streetMarkings`.

## How to judge progress

- Capture the same London street and camera from the current build after each step. Compare it side by side with `london-pickup.png` in the gallery. Ask whether it reads like the frame, not whether it matches pixel for pixel.
- Measure frame time on a real mid-range phone after steps 3 and 4. The headless browser has no GPU and cannot tell.
- Drive it: the frame-match is judged in motion, at the chase camera.

## Related

- [[Asset Backlog]]
- [[Tripo Queue]]
- [[Art Direction]]
- [[City and Landmarks]]
- [[Vehicles and Characters]]
- [[Textures]]
