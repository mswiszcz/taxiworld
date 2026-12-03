---
title: Facade kit pilot
tags:
  - spec
  - art
  - client
date: 2026-12-03
---

# Facade kit pilot

Windows, doors and shopfronts modelled in Blender and baked into the facade atlas, replacing the hand-painted canvas rows. The models are the bake source only; nothing from the kit is drawn as geometry at runtime.

> [!note] Why baked, not geometry
> The first version of this spec placed the kit as real 3D pieces on walls near the camera (one `BatchedMesh`, desktop only, 140 m radius). The user changed course on 2026-12-03: Taxiworld targets mobile devices, so whatever can be done by baking, texturing and UV mapping is done that way. Baked tiles cost no triangles or draw calls, and phone and low profiles get them too.

## Scope

- Atlas rows: `sash`, `arched` and `shopfront` (used by the `townhouse`, `brick` and `stucco` styles). Classical, curtain glass, gothic, awning and office rows stay drawn on the canvas.
- Profiles: all three (desktop, phone, low), at each profile's `facadeTile` size.
- Out of scope: a door row (the atlas has none; `kit_door` is modelled but not baked), the sign board (the shader paints it), cornices and awnings (already geometry), other cities' styles.

## Models: `tools/art/source/facade_kit.glb`

Built by `tools/art/facade_kit.py`, kept next to the art scripts and not shipped with the client (citykit conventions: metres, Blender X out of the wall, Z up; one joined, flat-shaded mesh per root, colour from materials only).

| Root                | Bay (width × height) | Notes                                                                |
| ------------------- | -------------------- | -------------------------------------------------------------------- |
| `kit_window`        | 4 × 3.5              | sash window: frame, sill, lintel, glazing bars, recessed dark glass  |
| `kit_window_arched` | 4 × 3.5              | as above with an arched head                                         |
| `kit_door`          | 4 × 4.2              | front door with steps, fanlight and surround; not baked yet          |
| `kit_shopfront`     | 4 × 4.2              | shop window, frame, stall riser, door; no sign board                 |
| `kit_sign`          | 4 × 4.2              | sign board only, white; not baked (the shader colours the sign band) |

- Origin: bottom centre of the bay, on the wall plane (x = 0). Pieces stand out of the wall by at most 0.3 m and sink into it by at most 0.05 m.
- Width along Blender Y from −2 to +2.
- Budget: ≤ 150 triangles per root (`kit_sign` ≤ 20). The budget no longer matters at runtime, but it keeps the pieces in the low-poly style of the rest of the city.
- Colours follow the old canvas painting (frame `#F7F5EE`, glass `#2E4A6E`, glint `#7FA8CF`, shop frame `#1F2A44`, shop glass `#8FC3E6`), so baked rows sit beside the canvas rows without a jump in palette.

## Bake: `client/public/textures/facade/`

`tools/art/facade_bake.py` renders one tile per row:

| Tile            | Root                | Atlas row   | Bay       |
| --------------- | ------------------- | ----------- | --------- |
| `sash.png`      | `kit_window`        | `sash`      | 4 × 3.5 m |
| `arched.png`    | `kit_window_arched` | `arched`    | 4 × 3.5 m |
| `shopfront.png` | `kit_shopfront`     | `shopfront` | 4 × 4.2 m |

- 512 × 512 px RGBA, an orthographic Cycles render straight at the wall that frames exactly one bay. Top of the image is the top of the storey; pixels are not square.
- Light: a sun from the top left and a white sky, so relief, occlusion and shadows are in the pixels.
- The wall is a shadow catcher: wall pixels are transparent (the shader shows the wall's vertex colour), and the shadows the pieces throw on the wall are semi-transparent black, which darkens the wall colour. Neighbour bays are rendered too, so shadows carry across bay edges.
- Glass must stay blue-dominant (blue minus red above 0.16) so the shader's `glassMask` still adds curtains, blinds and sky reflections.
- The shopfront tile leaves the sign band (pane y 0.81–0.955) transparent; the shader paints the sign colour there.
- ImageMagick quantises each tile to 256 colours and keeps its 8-bit alpha.
- `npm run art:facades` builds the kit and then the tiles.

## Client

- `loadFacadeTiles(tile)` (`render/facadeAtlas.ts`) loads the three PNGs once per session, in the same loading step as the model library, so the city is never built without them. The match picks its quality profile before loading, and each PNG is decoded straight to the profile's `facadeTile` with `createImageBitmap(blob, { resizeWidth, resizeHeight, resizeQuality: "high" })`. A tile that fails to load is logged once and stays blank (plain wall).
- `facadeAtlas(tile, anisotropy)` draws the baked rows with `drawImage`, pixel for pixel at the profile's `facadeTile`, and the remaining rows with their canvas functions. The canvas painters the tiles replace are deleted.
- The shader is unchanged.

## Measure

Compare the facade texture's memory per quality profile before and after the bake, and record the numbers in [[City and Landmarks#Quality]]:

- The atlas canvas: `facadeTile` × (`facadeTile` × 8 rows) × 4 bytes, plus a third for mipmaps — about 10.7 MB on desktop (512), 2.7 MB on phone (256), 0.7 MB on low (128). The bake does not change these sizes; check that in `renderer.info.memory` on London.
- The decoded source tiles stay loaded for the session, because the atlas is rebuilt for every match. Decoded at the tile size they take 3 × `facadeTile`² × 4 bytes: 3 MB on desktop, 0.75 MB on phone, 0.19 MB on low. The profile cannot change within a session in practice (it depends on pointer type, memory and cores); if a later match picked another profile, the atlas would still be right, as `drawImage` rescales the tiles.
- Download: the three PNGs (about 206 KB together) against the old cost of zero.

Roll out more rows (door, classical, gothic) only if the cost is acceptable.

## Docs

- [[City and Landmarks]]: Facade atlas bullet (baked rows, loader, failure path) and the Facade kit section (bake source, bake pipeline, sizes).
- [[Tripo Reference Boards]]: Blender-or-Tripo line.
