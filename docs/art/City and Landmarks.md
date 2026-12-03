---
title: City and Landmarks
tags:
  - art
  - rendering
  - client
---

# City and Landmarks

How the city is dressed to match [[Art Direction]]: colourful facades, marked streets, street furniture, hero landmarks, a painted sky and river, and a city that runs on to the horizon. Rendering wiring is in [[Client#Render pipeline]].

## Models

Every model is a Blender Python script in `tools/art/`; the GLBs in `client/public/models/` are committed build output.

```bash
npm run art:city        # landmarks, props, facades
npm run art:landmarks   # tools/art/landmarks.py
npm run art:props       # tools/art/city_props.py, then tools/art/prop_atlas.py
npm run art:facades     # tools/art/facade_kit.py, then tools/art/facade_bake.py
```

Append `--turntables <dir>` after the output folder to also render Eevee previews. Blender must run outside the Claude Code sandbox.

> [!info] Contract
> Units are metres; Blender **X is the model's front**, Z is up, origin at the ground centre. Landmarks, closures, boats and the gull take their colour only from materials (no textures, UVs or vertex colours), glowing parts use emission; the client bakes each GLB into vertex-coloured geometry (`render/modelBake.ts`), so any number of materials costs one draw call. The twelve street props and trees are the exception: low-poly GLBs with UVs into one shared texture atlas and two white materials, `props_atlas` and the emissive `props_glow` (see [[#Prop atlas]]). `bakeModel` keeps `uv` when a GLB has it. Shared Blender helpers live in `tools/art/citykit.py`.

| Script          | Models                                                                                                                                                                                                                                        | Budget                                                                                                |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| `landmarks.py`  | `elizabeth_tower`, `london_eye` (`eye_frame`, `eye_wheel`, `eye_capsule`), `nelsons_column`, `fountain`, `abbey_west_front`, `gallery_portico`, `st_martin_steeple`, `cleopatras_needle`, `victoria_tower`, `palace_spire`, `palace_pinnacle` | ≤ 15k tris each (actual 36–3.7k), 1.15 MB                                                             |
| `city_props.py` | `road_barrier`, `traffic_cone`, `road_closed_sign`, `hoarding_panel`, `boat_tour`, `boat_small`, `gull`; the high-poly bake sources of the street props (`HIGH`)                                                                              | ≤ 800 tris per prop (actual 80–630)                                                                   |
| `prop_atlas.py` | `tree_round`, `tree_tall`, `tree_small`, `lamp_post`, `phone_box`, `post_box`, `bench`, `bus_stop`, `planter`, `stall`, `bin`, `bollard` and `client/public/textures/props_atlas-{1024,512,256}.ktx2`                                         | ≤ 250 tris per prop, trees ≤ 200 (actual 86–204); 150 KB of GLBs, 158 KB atlas at 1024 px, KTX2 ETC1S |
| `facade_kit.py` | `facade_kit.glb`: `kit_window`, `kit_window_arched`, `kit_door`, `kit_shopfront`, `kit_sign`                                                                                                                                                  | ≤ 150 tris per root, `kit_sign` ≤ 20 (actual 96, 136, 138, 130, 18), 37 KB                            |

> [!note] Props modelled against reference boards
> These are the high-poly bake sources (`city_props.HIGH`); the game draws the low-poly versions from [[#Prop atlas]]. Every street prop and tree with a board follows it (`tools/art/tripo/out/<prop>/board.png`), checked side by side with `tools/art/board_render.py`. Helpers in `city_props.py`: `lathe` revolves a radius profile with a colour per band (lamp column and base, post box, bin, bollard), `rod` chains struts through points (bench ends, lamp scrolls), `trunk` and `leafy` build curved trunks with a root flare and faceted clusters, `curved_panel` lays a quad strip on a cylinder (the bin's dark slots), `umbrella` builds the stall's scalloped two-colour canopy and `canopy_arc` the bus shelter's arched roof. Glazing bars, louvres and poster art are flat quads, not boxes.
>
> | Prop         | High triangles before → after | Now                                                                                                                              |
> | ------------ | ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
> | `lamp_post`  | 362 → 598                     | bell base, ringed column, scroll brackets, amber lantern, spire                                                                  |
> | `phone_box`  | 340 → 488                     | glazing bars, glowing signs, pilasters, louvred panels, crown                                                                    |
> | `post_box`   | 290 → 558                     | black plinth, ribbed cap, framed slot                                                                                            |
> | `bench`      | 204 → 636                     | cast-iron scroll ends, chunky slats                                                                                              |
> | `bus_stop`   | 292 → 364                     | dark frame, purple arched roof, three-bay back with a glowing poster, bench (the red roundel sign pole is gone, as on the board) |
> | `bin`        | 266 → 538                     | 1 m cylinder, gold band, dark slots front and back, ribbed body, domed lid                                                       |
> | `bollard`    | 222 → 496                     | stepped base with bolts, tapered body, gold ring, domed head with bosses                                                         |
> | `planter`    | 356 → 600                     | square 1.3 m sandstone box with framed panels, shrub mound with pink and yellow flowers                                          |
> | `stall`      | 664 → 728                     | yellow hot-dog cart on two wheels, striped umbrella, hot-dog picture, grill, buns, bottles (was a fruit stall)                   |
> | `tree_round` | 460 → 520                     | curved trunk with root flare, eight faceted clusters                                                                             |
> | `tree_tall`  | 440 → 540                     | poplar column of stacked clusters with side bumps                                                                                |
> | `tree_small` | 512 → 496                     | pink cherry blossom on a twisting trunk with six branches (was a green tree in a guard)                                          |
>
> Lamp posts are the most common prop (every 15 m on major and minor roads) and trees the next, so the extra triangles have not yet been measured in a live frame. Smashables keep their origin and stay inside their `SMASHABLE_RADIUS` (stall 1.6 m, bin 0.5 m, bollard 0.3 m).

## Prop atlas

Phones are the target, so the street props follow the mobile rule from [[Art Direction#Assets pipeline]]: the silhouette is geometry, every relief detail (fluting, ribs, slots, glazing bars, panels, poster and hot-dog art, flowers) is texture. `tools/art/prop_atlas.py` (run by `npm run art:props`, outside the sandbox, about 4 minutes on the CPU) does it in one Blender scene:

1. **High**: builds each `city_props.HIGH` model, the detailed board-matched prop.
2. **Low**: builds the low silhouette (`LOW`), drops faces lying on the ground, and sorts faces into two slots: solid, and glow (faces whose low part came from an emissive role: the lamp glass, the phone box signs, the bus stop poster).
3. **Layout**: one 1024 px atlas, one square region per prop, sized by surface area times a texel weight (trees 0.45–0.5, detailed props 1.2–1.3) and skyline-packed. Regions are 12 px apart; islands inside a region 4 px (`smart_project` at 60°, then `pack_islands`).
4. **Bake**: Cycles, Emit pass, selected-to-active from high to low. Each high material is swapped for an emission of its base colour × (0.45 + 0.55 × AO), with an Ambient Occlusion node limited to the object itself (0.25 m, trees 0.6 m), so the relief reads as soft shading and no light direction is baked; the game lights the props. Glowing materials bake their emission colour. Each prop bakes twice into the same pixels, a wide cage (4 × extrusion) then the tight one, so the few rays the tight cage misses keep a colour. Margin 6 px; the empty atlas is dark grey, so mip levels on phones never bleed a bright colour.
5. **Export**: `<prop>.glb` with UVs and two untextured white materials (`props_atlas`; `props_glow` with emissive 1), so the image is never duplicated into twelve GLBs; the lossless atlas is `tools/art/source/props_atlas.png`, and `tools/art/ktx2.sh color` encodes it as ETC1S KTX2 at 1024, 512 and 256 px (158, 60 and 22 KB).

`--preview <dir>` also writes `high-<prop>.glb`, textured `low-<prop>.glb` (for `tools/art/board_render.py`) and `atlas-street_0.png`, a sheet of all twelve.

| Prop         | High → low triangles | Kept as geometry                                                                                                    |
| ------------ | -------------------- | ------------------------------------------------------------------------------------------------------------------- |
| `lamp_post`  | 598 → 204            | bell base and column (8 sides), lantern base, glowing glass, ring, cap, spire, four brackets                        |
| `phone_box`  | 488 → 142            | plinth, body, corner posts, cornice, crossed vaults, crown, glowing signs                                           |
| `post_box`   | 558 → 148            | one 10-sided lathe: plinth, body, cap rim and dome                                                                  |
| `bench`      | 636 → 96             | seat and back as one slab each, two cast-iron end plates                                                            |
| `bus_stop`   | 364 → 138            | arched roof, fascia, four posts, glass as back-to-back quads, bench on two legs, poster box with a glowing art quad |
| `planter`    | 600 → 86             | box, rim, shrub dome                                                                                                |
| `stall`      | 728 → 176            | cart body and lip, grill, bun case, two wheels, handle, stand, pole, eight-panel umbrella                           |
| `bin`        | 538 → 128            | one 10-sided lathe with the lid                                                                                     |
| `bollard`    | 496 → 188            | one 10-sided lathe with the knob                                                                                    |
| `tree_round` | 520 → 188            | trunk, crown and three lobes                                                                                        |
| `tree_tall`  | 540 → 192            | trunk, lumpy column, one side bump                                                                                  |
| `tree_small` | 496 → 176            | trunk, three branches, flat crown and two lobes                                                                     |

The lamp post and the bollard sit above a third of their high count: the lamp's brackets and the bollard's knob are silhouette.

**Client**: `render/propAtlas.ts` loads `props_atlas-<propAtlas>.ktx2` through `loadKtx2` (`render/ktx2.ts`) with `flipY = false` (glTF UVs) in sRGB, in parallel with the GLBs (`loadCityAssets`). The size comes from the quality profile: desktop 1024, phone 512, low 256. `StreetLife` draws two `BatchedMesh`es over the same instances: solid faces in a `MeshStandardMaterial` mapped with the atlas, glow faces in an unlit `MeshBasicMaterial` with the same map (two draw calls). Smashables share one atlas-mapped material across their `InstancedMesh`es. Broken-prop chunks keep their recipe colours (`render/shatter.ts`), so the atlas does not change them.

### Facade kit

`tools/art/facade_kit.py` builds `tools/art/source/facade_kit.glb`, five roots in one file. The kit is the **bake source** for the facade atlas, not runtime geometry: Taxiworld targets phones, so whatever can be baked into a texture is (see Facade atlas under [[#Buildings]]). The [[2026-12-03-facade-kit|facade kit spec]] placed the pieces as real geometry near the camera; that plan was dropped on 2026-12-03 before it reached the client. Every root has its origin at the bottom centre of a 4 m bay on the wall plane (x = 0), spans Y −2…+2, stands out at most 0.3 m and never sinks more than 0.05 m. Faces turned into the wall are dropped, and the script refuses to export a root over budget or out of bounds.

| Root                | Bay       | Triangles | What it is                                                                                                                                            |
| ------------------- | --------- | --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `kit_window`        | 4 × 3.5 m | 96        | sash window: chamfered cream frame, glass recessed to x = 0.03 with a glint stripe, glazing bar and meeting rail, sill 0.2 m out, lintel and keystone |
| `kit_window_arched` | 4 × 3.5 m | 136       | the same with a 7-segment arched head and a keystone at the apex                                                                                      |
| `kit_door`          | 4 × 4.2 m | 138       | navy front door with raised panels, brass knob, arched fanlight, cream surround, two stone steps                                                      |
| `kit_shopfront`     | 4 × 4.2 m | 130       | navy shop frame and stall riser, glazing with mullion, transom and glare stripe, glazed wooden door, cream pilasters and cornice; no sign             |
| `kit_sign`          | 4 × 4.2 m | 18        | white chamfered sign board between the pilasters (z 3.4–4.0), tinted by the client                                                                    |

Colours follow the old canvas painting (frame `#F7F5EE`, glass `#2E4A6E` with a `#7FA8CF` glint, shop frame `#1F2A44`, shop glass `#8FC3E6` and glare `#D6EEFB`, door brown and brass). Windows and the door are centred and the rest of the bay is bare wall. `kit_door` and `kit_sign` are not baked yet: the atlas has no door row, and the shader paints the sign band itself.

`tools/art/facade_bake.py` renders seven of the roots into atlas tiles in `client/public/textures/facade/`: `kit_window` → `sash.webp`, `kit_window_arched` → `arched.webp`, `kit_shopfront` → `shopfront.webp`, `kit_classical` → `classical.webp`, `kit_curtain` → `glass.webp`, `kit_gothic` → `gothic.webp`, `kit_office` → `office.webp`. Each tile is 512 × 512 px, an orthographic Cycles render straight at the wall that frames exactly one bay (4 m × 3.5 m, the shopfront 4 m × 4.2 m, so the pixels are not square), with a transparent background. A sun from the top left (1.25) and a white sky (0.6) bake the relief in. The wall is a Cycles shadow catcher, so the shadows of sills, lintels and keystones, and the occlusion around frames, become semi-transparent black that darkens the wall colour in the game. Neighbour bays are rendered too, so shadows carry across bay edges. ImageMagick then quantises each tile to 256 colours, keeps its 8-bit alpha and writes it as lossless WebP (`magick … webp:lossless=true`): sash 24.3, arched 23.5, shopfront 45.0, classical 28.7, gothic 36.2, glass 30.0 and office 14.9 KB. The awning row has no kit root and stays canvas-drawn. The tiles are drawn onto the atlas canvas, never uploaded to the GPU on their own, so WebP suits them where the GPU textures use KTX2 (see [[Graphics Gap]]). The lighting keeps the glass blue enough (blue minus red ≥ 0.19) for the shader's `glassMask`, so curtains, blinds and sky reflections still land on the baked glass.

## Buildings

Footprints stay the physics truth; only the look changes.

- **Style** (`render/facades.ts`, deterministic from the footprint centroid): `townhouse` (pastels), `brick`, `stucco` (pastel stucco), `civic` (Portland/sandstone), `office`, `glass` (blue curtain wall), `gothic` (landmark restyles). Odds by height and footprint area:

  | Footprint and height    | Odds                                                |
  | ----------------------- | --------------------------------------------------- |
  | 40 m and taller         | glass 60 %, office 40 %                             |
  | ≥ 1400 m² and ≥ 14 m    | civic 30 %, brick 30 %, office 20 %, stucco 20 %    |
  | ≤ 320 m² and under 22 m | townhouse 45 %, brick 40 %, stucco 15 %             |
  | everything else         | brick 40 %, townhouse 25 %, stucco 25 %, civic 10 % |

- **Facade atlas** (`render/facadeAtlas.ts`): one canvas, a square tile per row (`facadeTile`: 512 px desktop, 256 phone, 128 low) and 8 rows — sash, classical, curtain glass, gothic, shopfront, awning stripes, office bands, arched. A `facade` vertex attribute picks the upper-floor row and the ground-floor row; the shader repeats a 4 m × 3.5 m bay (4.2 m ground floor) with `textureGrad`. Texture alpha 1 paints the atlas colour, alpha 0 shows the vertex wall colour, and anything between darkens it (baked shadows). Every row except awning is drawn from the baked [[#Facade kit]] tiles (`client/public/textures/facade/`). `loadFacadeTiles(tile)` loads them once per session, in the same loading step as the model library, so the city is never built without them. The match picks its quality profile first, and each WebP is decoded straight to the profile's `facadeTile` (`createImageBitmap` with `resizeWidth`/`resizeHeight`), so the seven decoded tiles that stay loaded take 7.3 MB on desktop, 1.8 MB on phone and 0.46 MB on low; a tile that fails to load is logged once and stays blank (plain wall). The shopfront tile leaves the sign band empty, so the shader's sign board shows there. The awning row is still drawn on the canvas.
- **Facade depth** (`facadeMaterial`, `KIT` in `render/facadeAtlas.ts`): the kit's normal, occlusion and height maps are read from `textures/facade/maps-<tile>.ktx2` in the same atlas layout. The wall shows its relief through one parallax step, and its direct diffuse light is darkened by the baked occlusion. How the maps are baked and encoded is in [[Textures#Facade maps]]. The gothic row repeats a 5.25 m storey with two tall pointed lancets per bay, a full-height buttress strip and a string course.
- **Surfaces** (`WALL_SURFACE` and `KIND_SURFACE` in `render/facades.ts`, set by `setWallSurface` and the roof code in `render/cityGeometry.ts`). Each face carries a `wallSurface` value, which picks a texture in the packs and its tint, relief and grain in `facadeMaterial`:

  | Value | Surface | Pack channel | Metres per repeat | Strength | Relief |
  | ----- | ------- | ------------ | ----------------- | -------- | ------ |
  | 0     | plain   | none         | none              | none     | none   |
  | 1     | brick   | walls R      | 1.8               | 0.55     | 1.6    |
  | 2     | stucco  | walls G      | 3.0               | 0.35     | 1.0    |
  | 3     | stone   | walls B      | 3.0               | 0.45     | 1.4    |
  | 4     | slate   | roofs R      | 2.0               | 0.55     | 0.8    |
  | 5     | clay    | roofs G      | 2.0               | 0.5      | 0.8    |
  | 6     | zinc    | roofs B      | 2.0               | 0.6      | 0.5    |
  | 7     | felt    | roofs A      | 3.0               | 0.65     | 0.5    |

  Vertical faces take their building's kind: brick (brick), townhouse and stucco (stucco), civic and gothic (stone), office and glass (plain). The plinth's faces are stone, gable ends take the wall surface, and a chimney is brick on its sides and stone on top. Every near-horizontal face (normal y at least 0.5 in magnitude) is felt (`setWallSurface`). Pitched roofs take clay or slate from the roof colour (`roofSurface`: a warm hue above 35 % saturation is clay), mansard decks are zinc, and flat decks are felt. The values come from `SURFACE_TEXTURE` in `render/facadeAtlas.ts`. On walls (brick, stucco, stone) relief scales the tilt of the wall normal map; on roofs it scales the height of the derivative bump.

- **UVs in metres**: walls use the length snapped to whole 4 m bays (`wallSpan`) across and the height above the piece's base up. Pitched slopes run along the eave, with the second coordinate measured up the slope from the eave. Gable ends stretch along the eave to the snapped wall span. Flat and mansard decks, and ridge caps, use plan coordinates `(x, -y)`. The shader divides each UV by the surface's metres per repeat.
- **Wall layers**: brick, stucco and stone walls stack four layers over the painted colour, in this order. Each multiplies the colour, so paint colours, tiers and per-building tints still show through. The textures and their packs are in [[Textures#Surface packs]].
  1. **Material**: the brick, stucco or stone tile from the walls pack, as in the table above.
  2. **Weathering and base grime**: the walls pack's A channel adds a 12 m grime layer at strength 0.35, and vertical faces below 6 m darken by a further 0.175 (0.35 × 0.5) at the foot. Base grime and wall occlusion combine by maximum, not by stacking.
  3. **Mottle**: `wall_mottle` (`walldetail` B) on a 6.5 m repeat at strength 0.32 (`MOTTLE`). Its repeat differs from the material's, so it hides the material's tiling and adds tonal variation.
  4. **Drips**: under each window sill on the upper floors, a dark wash with `drip_streaks` (`walldetail` A, 4 m by 4 m) runs down up to 3 m (`DRIPS`). Each window gets its own length (half to the full 3 m), width (75 to 100 % of the sill) and streak offset from its per-window roll. The wash fades out downward and toward the sides, and darkens by at most 0.6 where a streak is darkest and 0.3 between streaks. `SILLS` gives each atlas row its sill height and window centres in the bay: sash and arched at 0.5 m, classical at 0.36 m, gothic at 0.38 m with two lancets. Shopfront, office and curtain-glass rows get no drips. Above the top window row the drips hang from the parapet.

  Weathering and mottle are offset per building by a hash of its vertex colour, so neighbouring buildings do not show the same pattern.

- **Wall normals**: brick and stone read `wallrelief` (RG and BA) and stucco reads `walldetail` RG, at the material's own coordinates, one sample per fragment. The tilt is scaled by the surface's relief and by the distance contrast below, then applied in the wall's tangent frame (across the wall and up). Mip filtering averages the normals out with distance, and the distance contrast makes up part of that, so the bricks and joints still catch the light at 40 m. There is no hard cut-off. Where the facade atlas paints a window, frame or shopfront, the kit's baked normal is used and the wall normal is masked out.
- **Roof relief**: the sampled grain drives a derivative normal, scaled by the surface's relief. It is full within 10 m and fades to none at 40 m (`ROOF_RELIEF_FADE`).
- **Distance contrast**: grain contrast rises from 1 at mip 1 by 0.45 per mip, up to 2.2, using the mip the GPU samples under anisotropy (`DISTANT_CONTRAST`). It also scales the wall normal tilt.
- **Cost**: a brick, stucco or stone wall fragment reads three more texels than before the wall layers: its normal map, the mottle and, on window rows, the drips. Every quality profile gets the same layers. Download and GPU memory are in [[Graphics Gap#Wall layers (2026-12-03)]].
- **Shopfronts**: shop chance is 85 % for townhouse, brick and stucco, 50 % for office, 20 % for civic. A shop's ground floor shows a sign band in one of 8 colours (`SIGN_COLORS`, one per building, encoded in the fraction of the `facade` row value) with cream letter strokes.
- **Parapet**: an outward 0.35 m cornice band from 0.6 m below to 0.45 m above the roof, in the trim colour. The 0.6 m below is always blank wall above the top window row (see Body height under Slopes). Desktop adds a shadow soffit under the band (trim × 0.62). Never on **party walls** (`Building.party`, see [[City Pipeline#Overlaps and party walls]]): those walls get no band, and the neighbouring open walls' bands end flush with the party wall plane (`parapetRing` offsets each wall by its own distance), so cornices never stick into the building next door. A band is also clipped where it runs along a neighbouring footprint: `slabSpans` and `openSpans` in `render/cityGeometry.ts` cut the band against the neighbours' polygons, and only open stretches of 0.5 m or more keep it (`ABUT_MIN_SPAN`). Band corners reach at most √2 × the overhang (`overhangRing`), about 0.5 m for the parapet.
- **Coping**: with cornices on, a street-facing wall carries a stone coping 0.12 m out and 0.18 m deep, at 1.15 × the plinth stone (`COPING_OVERHANG`, `COPING_DEPTH`, `COPING_TONE`). It uses the same neighbour clipping and corner limit as the parapet.
- **Shop awnings**: on shop buildings, walls ≥ 4.5 m that are not party walls and whose outside (4 m out) is within 4 m of a road edge get 1–3 striped awnings (one per 5 m of wall, keep rate 60 %). Only walls that keep their shopfront get awnings (see Slopes below). The slope runs 1.4 m out from 3.3 m down to 2.7 m above the facade start, with a 0.35 m valance, in the building's sign colour. Awnings never hang over a carriageway: each one is shortened in 0.1 m steps until its outer edge stays 0.2 m clear of every road edge (the drop shrinks with it, so the pitch stays the same), and dropped when less than 0.6 m is left. Awnings are visual only; cars never touch them.
- **Slopes** (`buildingParts`, `terraceSlices`, `plinth`): every building stands level, like a real terrace on a hill. The renderer samples the drawn terrain (`surfaceHeight`, the triangulated mesh) every 1 m along every wall. A wall is **street-facing** when its outside (4 m out) is within 4 m of a road edge, the same test as for awnings, but without the length limit.
  - **Facade start**: the highest ground along the street-facing walls plus 0.15 m (along every wall when the building has no street frontage). The shopfront row starts there, so shops sit at street level and back walls may run into a hill behind.
  - **Terrace steps**: when the ground along the street-facing walls falls more than 1.5 m, the footprint is cut across the slope into strips: one per 1 m of fall, at most 8, each at least 4 m wide, cut along the steepest street wall. A strip that still falls more than 1.5 m along another street (corner buildings) is cut once more along that street. Concave footprints split into one piece per wing. Each piece gets its own facade start and the same body height, so floors, cornices and roofs step down the hill together. Civic and gothic buildings and restyled landmarks are never cut: they stand on one level plinth, however steep the ground. Walls on a cut are treated as party walls (no cornice, no coping, gable ends on pitched roofs) and show plain wall colour where they rise above the lower step.
  - **Plinth**: one level block of plain stone (wall colour mixed 75 % into `#8E8577`, × 0.85) from 0.3 m under the lowest ground of the piece (or under `base`, whichever is lower) up to the facade start, so no wall floats over a dip. Street-facing walls get a coping lip at its top (0.12 m out, 0.18 m deep, stone × 1.15), where cornices are drawn (desktop and phone).
  - **Basement storeys**: a wall whose highest ground is at least one storey (3.5 m, gothic 5.25 m) plus 0.6 m below the facade start shows whole basement storeys in the upper-floor window row, aligned so a storey line meets the facade start, with at least 0.6 m of stone below the lowest one. No window row is ever cut by the ground.
  - **Shopfronts**: a wall keeps its shopfront only where the plinth under it is at most 1.2 m high (facade start minus the lowest ground along that wall); elsewhere the 4.2 m ground band shows the upper-floor window row stretched to fit, with no sign board, so the storeys above stay level with the shopfront walls. Awnings go only on walls that keep a shopfront and hang from their piece's facade start.
  - **Body height**: measured from the lowest facade start, `base + height` minus that start, then snapped to the nearest whole storeys: the 4.2 m ground floor on shop buildings, whole storeys above it (at least one without shops) and 0.6 m of blank wall on top, which the parapet band covers. So every window row is whole and the parapet never covers a window. Every piece uses this body height above its own facade start. A restyled landmark keeps its exact roof (pinnacles and roof models sit on it): its storeys are rounded down instead and the plinth rises to meet them. Physics is unchanged: walls are 2D footprints.

> [!note] Why one body height, not whole-storey steps
> Before 2026-12-01 every piece's roof sat `top − highest` above its own start, about 5 m on the National Gallery (a 14 m fall across its footprint), so pieces showed one cut window row under stepped parapets. Rounding the step between pieces to whole storeys was tried in review: on Essex Street and Bedford Street it turns 1 m steps into 3.5 m stone wedges and loses the shopfronts, so steps stay at 1 m of fall and only the body height is shared. Measuring the gallery's restyle height from its highest ground (instead of its front on Trafalgar Square) was tried too: it became a seven-storey block that hid the portico's dome, so restyle heights stay measured from the street at the spec's anchor. London has 416 k building triangles (423 k before), as civic and gothic blocks are no longer cut.

> [!note] Why 1.5 m
> At a 2.5 m threshold most terraces on London's 6–11 % streets (Essex Street, Bedford Street) stayed one block, with a plinth up to 2.6 m high at the downhill end and no shopfronts. At 1.5 m they step and keep their shops; the city has about 30 % more building triangles than before this change (London: 326 k → 423 k), most of it from the extra steps and plinth walls.

- Footprints come from mapgen already free of overlaps and 0.2 m apart where terraces meet, so no two walls or roofs of different buildings are coplanar. The steps of one building share their cut plane, but the two walls there face opposite ways, so back-face culling only ever draws one of them.
- **Roof shapes** (`roofShapes`: desktop and phone, where `roofDetail` is off on phone; low keeps flat roofs). The shape roll is cumulative:

  | Style     | Pitched                         | Mansard    |
  | --------- | ------------------------------- | ---------- |
  | townhouse | below 0.45, footprints ≤ 600 m² | below 0.8  |
  | brick     | below 0.5, footprints ≤ 600 m²  | below 0.75 |
  | stucco    | never                           | below 0.45 |
  | others    | never                           | never      |

  A pitched roof is inset up to 5 m from the eaves and rises 0.75 m per metre of inset, in one of four tile colours (one is red-brown `#9A4A3A`). A mansard rises 2.4 m with a 1.3 m inset. Roofs over 12 corners stay flat. **Party walls** keep their gable ends in the wall colour, without surface grain. Under a corniced party or cut gable, a quad in the same colour fills the strip from the building's top up to the eaves, so the gable sits on the wall and not in the air above the parapet band (`roofGeometry`).

- **Roof detail** (`roofDetail`, desktop only): two chimneys on townhouses and brick, which rise through pitched and mansard roofs (roof rise + 1.5 m). A chimney is a brick box with a stone top face and no pots. Its four feet take the roof height under each corner from the roof triangles (`chimney`, `surfaceUnder`), so it stands on the roof at every corner, and it is dropped if any corner misses the roof. The two chimneys sit 20 % and 80 % along the longest edge, pulled 35 % toward the centroid (`roofDetail`). Roof boxes sit at one deck height and are not sampled per corner. Stucco takes chimneys or a plant box at even odds; civic, glass and office take a plant box; gothic takes none. A plant box needs a flat roof over 8 m tall. Phone keeps pitched and mansard roofs but draws no chimneys, roof furniture, flat-roof tone bands or edge trims.
- **Flat roof variety** (desktop, `roofDetail`): the tone bands and ridge strips carry no texture (surface 0), and each flat roof picks one of 8 slate, warm-grey and light-grey tones per footprint; roofs of 900 m² or more have an 18 % chance of a green roof (`#6E9A4E`). Flat roofs without a cornice (glass, some offices) get a 0.5 m edge trim in the trim colour. Flat roofs of 600 m² or more split into 2–4 alternating light/dark tone bands along the long axis (`roofPatches`), with low ridge strips between bands. Big flat roofs (≥ 900 m²) and big mansards pick only warm greys, browns, olive or green (22 %), never blue slate. Flat roofs and mansard top decks of 300 m² or more carry `roofFurniture()`: ridge strips first, then a lift housing, skylight strips and plant boxes, the count scaling with area, laid out deterministically from the centroid inside the footprint without overlaps.
- **City check** (`render/cityCheck.ts`): `cityDefects` builds the whole city through `buildCityGeometry` with a `record` callback, then reports per building: furniture corners outside the footprint, corners with no roof below or with the roof more than 0.1 m away (floating or buried), a chimney cap out of line with its base, slab corners past the footprint, and slab strips over a neighbour's roof. `render/cityCheck.test.ts` runs it on the London blocks at desktop and phone detail and expects no defects.
- Floors of the extrusions are dropped. Everything merges into the 256 m chunks.

## Streets

- Asphalt ribbons (`ROAD_COLORS` in `render/cityGeometry.ts`: major `#5C5C60`, minor `#636366`, service `#6A6A6C`, pedestrian `#D8D2C6`) with a 0.45 m kerb each side: a 10 cm face up from the road edge with a 3 cm bevel at its top, then a slope down to the pavement. The terrain itself is pavement-coloured, parks grass, plazas paving, river banks embankment stone, and is sunk 0.1 m below every carriageway so it never shows through the asphalt.
- Terrain colours (`render/terrainGeometry.ts`): pavement slabs `#BBB3A4`, plazas `#CCBFA6`, outskirts `#B3A893`.
- **Ground detail** (`render/groundDetail.ts`): the ground pack is one texture with asphalt in R, paving slabs in G, plaza stone blocks in B and foliage in A. Terrain and road ribbons carry a `surface` weight (asphalt, slab, plaza, grass), and the shader samples the pack in world space on a 4 m tile, with strengths 0.25, 0.4, 0.36 and 0.35. Asphalt also gets 37 m wear patches (strength 0.3) from the foliage channel, sampled with a four-level LOD bias so only the low frequencies remain. Slab and plaza tiles get a warm/cool tint of 6 % (red up, blue down) that follows the same wear. The pack is 512 px on desktop and phone and 256 px on low. See [[Textures#Surface packs]].
- Road layers paint in a fixed order without depth writes: kerbs, then pedestrian, service, minor and major asphalt, then markings. At a junction the bigger road wins and the side road's kerbs are painted over, so junctions read as one clean surface.
- **Junction patches** (`render/junctionPatches.ts`): every node shared by two or more major/minor/service roads (bridges excluded) gets a fan of asphalt over the convex hull of the arms' corners at the node (`node ± width/2` across each arm), painted right after the roads of its busiest kind. Ribbons end square at a node, so without it two roads meeting at an angle left a notch of pavement at the outer corner; the hull turns it into a chamfered corner.
- **Markings** (`render/streetMarkings.ts`): two-way minor roads a white dashed centre line (3 m dash, 6 m period); two-way major roads a double yellow centre and, from 10 m wide, white dashed lane lines at ± width/4. One-way roads never get a centre line: they split into `round(width / 3.5 m)` lanes with a white dashed line between each pair (a 7 m half of a dual carriageway gets one, a 4.5 m one-way street none). Lines stop `clearance + 5 m` before every junction (a node shared by two or more major/minor/service roads). Centre lines are 0.3 m wide; double yellow lines are 0.18 m wide with 0.22 m between them.
- **No doubled centre lines**: no two yellow centre lines from different roads run parallel (|cos| ≥ 0.9) within 20 m of each other for 10 m or more in any of the four London maps. Before one-way roads were marked, London had 71 such pairs, Westminster 21, Covent Garden 21 and Soho 28.
- **Zebra crossings**: at junctions with three or more arms, 65 % by position hash, one per arm, `clearance + 2 m` out from the node: 0.6 m stripes, 3 m long, 1.1 m pitch. Skipped when the crossing would land on any other road at the same level (within its half width + 3 m), or within 20 m (`ZEBRA_SPACING`) of a crossing already painted at another junction, so closely spaced side streets and dual carriageways get one set of crossings instead of a ladder of them. Pedestrians cross the road at these points, and at the same junction mouths where no zebra is painted (see [[Vehicles and Characters#Walkers]]).
- Markings drape on terrain or on bridge decks and draw as one mesh after the asphalt.
- **Bridges** (`buildBridges`, from the physics `bridgeSpans`): each crossing is one solid stone slab with a 1.8 m fascia (`#B8AC94`) down its sides. Its top is asphalt (the colour of the crossing's road kind) across every carriageway and the gap between them, 0.14 m above the physics deck, with a 1.5 m footway (`#CFC6B4`) along each outer edge, kerbed 0.06 m higher. Two one-way carriageways crossing together read as one wide road: no kerb, footway or parapet between them. The bridge roads' own ribbons are not drawn; their lane markings are. Continuous 1.1 m parapets (`#D9CFB8`, top `#EDE6D6`, 0.5 m thick) follow exactly the physics rails, so every visible parapet blocks the cab. Wall piers span the slab width (1.2 m inset, 3 m thick, with a 0.8 m cap) about every 40 m, only where the slab's underside is at least 1.5 m above the ground and never on a street underneath. Each abutment is the same slab from the ground up to its ramp; over its last 4 m the top drops to 0.8 m below the physics surface at the tip, so the street ribbon covers the join (the road ribbons write no depth, so a slab edge above the sunk road bed showed as a dark ambient-occlusion band across the street).
- **Superstructure** (visual only, no physics): spans at least 150 m long carry steel over the deck, one bay per pier interval, skipped where the deck stands less than 4 m above the ground at the bay's middle. A position hash picks the style per bridge, a through truss (7.5 m Pratt-style sides on the parapets, ~5 m panels, top struts across every second panel) or bowstring arches (rise 24 % of the bay, 8–14 m, hangers every ~4 m, struts across only where the arch is at least 6.5 m up), and the colour: green `#4E7A62`, blue-grey `#5E7C8C` or oxide red `#9C4A35`. Members stand on the deck edges and nothing crosses the road lower than 5.5 m. All of it merges into the one bridge mesh, so it adds no draw calls. In London, Waterloo Bridge gets green arches and Westminster Bridge a green truss; short bridges stay plain.
- **Route ribbon**: the planned route is a 3.2 m glowing chevron strip on the road, yellow while hunting and green while carrying, chevrons flowing toward the target (static with reduced motion), fading out 110–150 m from the cab. See [[Navigation]].

## Street life

`render/scatter.ts` places static props deterministically (position hashes, never `Math.random`):

| Rule                 | Where                                                                                                                                                                                                                                            |
| -------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Lamp posts           | major/minor roads, every 15 m, alternate sides, 0.9 m out                                                                                                                                                                                        |
| Trees                | only tree-lined streets, picked per road: 35 % of major roads (every 14 m both sides, 75 %), 20 % of minor roads (every 16 m, 65 %); 75 % of a street's trees share one species                                                                  |
| Shopfronts           | major/minor, every 8 m per side, where a wall stands 5 m or more past the road edge: 1.3 m off the wall; planter 50 %, bench 35 %, post box 15 % (55 %)                                                                                          |
| Mid-pavement row     | major/minor, every 8 m per side: benches on odd steps; trees on even steps only on the 25 % of roads picked as tree-lined. Middle of the pavement when the wall is 11 m or more out; 8 m out when no wall is within 24 m; none in between (60 %) |
| Bus stops            | major roads every 190 m, facing the road                                                                                                                                                                                                         |
| Phone / post boxes   | major every 130 m / major and minor every 150 m (40 %)                                                                                                                                                                                           |
| Benches, planters    | pedestrian streets; park and plaza edges facing inwards; plaza-edge planters every 14 m (75 %)                                                                                                                                                   |
| Park trees           | edge ring every 8 m (90 %) plus a jittered 11 m grid (75 %). Parks and plazas are planted before streets, so street props never take their spots                                                                                                 |
| Plaza grid           | 13 m grid inside the plaza: 50 % trees, 30 % benches, 20 % planters, turned in 90° steps (40 %)                                                                                                                                                  |
| Flower bed (planter) | centre of parks ≥ 1500 m²                                                                                                                                                                                                                        |

The percentages in brackets are keep rates before density. Trees, shopfronts, the mid-pavement row and the plaza grid scale their rate by density. Lamp posts and bus/phone/post boxes scale by min(1, 1.6 × density), so lamps keep every spot on desktop and 56 % on low.

A spot is rejected when it is on any road (half width + clearance), inside a footprint, blocked by a wall or in water (`CollisionWorld`), within 7 m of a junction, 9 m of a landmark, 16 m of a landmark model, 3 m of a spawn point, 1.5 m of a smashable, in a ramp's 40 m run-up / 20 m landing lane, or overlapping another prop. Density scales the keep rates per quality profile.

All scatter props render as **one solid `BatchedMesh` plus one glow `BatchedMesh`** (two draw calls, per-instance frustum culling, both mapped with the [[#Prop atlas]]); instances further than the scatter radius from the camera are hidden (rechecked every 8 m of camera travel). Smashables (`stall`, `bin`, `bollard`) keep their `InstancedMesh` per kind and broken-prop mirroring, with the atlas look; ramps are yellow/black hazard stripes with red sides.

## City edge

Where a road crosses the [[City Pipeline#Perimeter|perimeter]] a **blockade** closes it; everywhere else a **site hoarding** runs along the line (`render/closures.ts`):

| Model              | Look                                                                           | Placement                                                               |
| ------------------ | ------------------------------------------------------------------------------ | ----------------------------------------------------------------------- |
| `road_barrier`     | 2 m red/white striped double board on white posts, black feet, amber lamp      | tiled across the blockade width, stretched to fit exactly               |
| `traffic_cone`     | 0.8 m orange cone, white band, black base                                      | every ≈ 2.6 m, 2.4–3.0 m in front of the barrier (staggered), city side |
| `road_closed_sign` | "ROAD CLOSED" on white with a red border, legs on sandbags                     | one per blockade, centred, 1.1 m in front, facing into the city         |
| `hoarding_panel`   | 2.4 m purple (`#5B2BC2`) panel, white cap, yellow/black hazard foot, rear post | tiled along the perimeter lines, front facing into the city             |

Panels and barriers are sheared to the terrain slope across their length (`slopeAcross`), so a run down a hill stays continuous; the panel reaches 0.3 m below its origin to hide small dips. All closures are baked into vertex-coloured geometry merged per 256 m chunk (one draw call per chunk, frustum-culled), like the building chunks. Street-life scatter keeps `width / 2 + 4 m` clear of each blockade.

## Landmarks

`LONDON_LANDMARKS` in `render/landmarks.ts` lists hero models by **city landmark id** (only placed when the city has that id) with their real latitude/longitude, projected with the city origin. Each spec can:

- **hide** every footprint containing its anchor point (the model replaces it; physics still uses the footprint),
- **centre** the model on the smallest such footprint and align it to the footprint's longest edge,
- **restyle** a footprint (facade kind and a height measured from the street, never lower than the original unless the spec sets `cap`, which fixes the height, at least 6 m) with optional gothic pinnacles along the roofline: thin (0.5 × 1.15 × 0.5) every 4 m where roof detail is on (desktop), every 9 m on phone and low; an optional `estate` polygon restyles every building of 6 m or more inside it the same way, and hidden footprints never get pinnacles,
- sit **on the roof** of the restyled anchor.

Models with a solid ground box (the Abbey west front, St Martin's steeple) take their position, heading and box from `LANDMARK_SOLIDS` in `shared` (`solidSpec`), and hide the solid building mapgen puts there (see [[City Pipeline#Landmark solids]]). Mapgen cuts generated buildings back to those boxes, so at most 0.5 m² of any building overlaps one.

| Landmark id               | Treatment                                                                                                                                                                                                                                                                       |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `big-ben`                 | `elizabeth_tower` replaces its 15 m footprint; lit clock faces                                                                                                                                                                                                                  |
| `palace-of-westminster`   | gothic restyle capped at 18 m above the street (a long, low river front under Elizabeth Tower) with pinnacles across the whole **estate** (every building ≥ 6 m inside the spec's `estate` lat/lon polygon), `palace_spire` on the roof, `victoria_tower` just south of the map |
| `london-eye`              | `london_eye` replaces the wheel slab and pier; wheel turns once per 240 s, 32 upright pods                                                                                                                                                                                      |
| `trafalgar-square`        | `nelsons_column` replaces the plinth footprint; fountains in its pools                                                                                                                                                                                                          |
| `westminster-abbey`       | gothic restyle + `abbey_west_front` at the west door on its solid, which carves the front out of College Hall's footprint                                                                                                                                                       |
| `national-gallery`        | civic restyle + `gallery_portico` facing the square                                                                                                                                                                                                                             |
| `st-martin-in-the-fields` | `st_martin_steeple` on its 29 × 24 m solid (portico and tower); the 23 × 24 m nave behind it is a civic solid at 16 m, with no body block                                                                                                                                       |
| `cleopatra-s-needle`      | `cleopatras_needle` replaces its footprint                                                                                                                                                                                                                                      |

Small water areas (< 1500 m²) whose centre lies in a plaza get a `fountain` scaled to the pool. Static landmark geometry merges into one mesh; emissive parts (clock faces, fountain spray) into one unlit mesh; the Eye wheel and pods are separate.

## Sky, water and distance

- **Water**: bright blue gradient texture with white sparkle dashes, scrolling; the river continues past the map edge as flat strips where it leaves the bounds (`waterExits`).
- **Boats**: tour boats and launches follow a centreline found by a shore-distance-weighted Dijkstra between the two river exits (`riverPath`), in lanes at ± 30–45 % of the local half width, both directions.
- **Gulls**: flocks of 7 circling the river, Trafalgar, Parliament, Leicester Square and Covent Garden; wings flap by flipping the instance's vertical scale.
- **Outskirts** (`render/skyline.ts`): beyond the bounds, a band of 38 m blocks (27 m buildings + streets) with the same facade material and each block's shop-sign ground row, 13 % parks, 3.5 % towers, leaving river exits open.
- **Painted sky** (`render/sky.ts`, `Stage.setSky` in `render/stage.ts`): one equirectangular panorama per profile, `textures/sky-4096.ktx2` on desktop and `sky-2048.ktx2` on phone and low (`skyTexture` in `render/quality.ts`). The sphere has a radius of 950 m on desktop, 800 m on phone and 650 m on low, which is the far plane less 50 m. It is re-centred on the camera every frame and drawn last: depth is written at the far plane (`gl_Position.z = gl_Position.w`), depth writing is off and fog is off.
- **Sky environment**: `Stage.setSky` renders the same sphere through `PMREMGenerator.fromScene` once per load, at the default 256 cube, and sets `scene.environment` at intensity 0.15. Car paint and glass reflect it.
- **Sky source**: `tools/art/sky/` (see its README). `generate.sh` draws stylised panoramas with Codex, and `compose.py` maps the raw image onto camera elevations (row W/4 is the horizon, row 0 the zenith), wraps it twice around 360° and darkens the ground half. The 4096 source is `tools/art/source/sky.png`. The game file is ETC1S KTX2, flipped vertically before encoding (`tools/art/ktx2.sh color`), because compressed textures ignore `flipY`. `loadSky` sets `flipY` to false.
- **Sky cost**: the 4096 file is 346 KB and the 2048 file 116 KB. On the GPU the desktop sky is 5.6 MB with its mip chain and 9.8 MB with the PMREM target (measured in the buildings run, see `docs/superpowers/ledger/buildings.md`). Phone and low use the 2048 file: 1.4 MB with mips, 5.6 MB with the PMREM target.
- **Background and fog**: `scene.background` and the fog colour are `outdoorSky().horizon`, `#A8D1FD` (`render/environment.ts`). Linear fog runs from 300 m to the profile's fog far (850, 700 and 550 m). `applySkyEnvironment`, which uses the gradient palette, lights only the garage preview, at intensity 0.6.
- **Horizon**: a ring of 90 haze-coloured silhouettes at fog far less 40 m, plus St Paul's dome, the Shard and the BT Tower at fog far less 60 m on their real bearings. Both follow the render camera (`onBeforeRender`) and sit at 0.99999 of the far plane (`BACKDROP_DEPTH`), so they stay behind the city and never cover real geometry. Their colour is the scene fog × 0.86, set every frame (`syncHaze`), and they skip fog.
- The sky's background, fog and lights belong to `stage.ts` (see [[Client]]).

## Quality

| Profile   | Facade detail                               | Scatter density / radius | Outskirts band | Boats / flocks |
| --------- | ------------------------------------------- | ------------------------ | -------------- | -------------- |
| `desktop` | parapets, awnings, roof shapes, roof detail | 1 / 300 m                | 650 m          | 6 / 5          |
| `phone`   | parapets, awnings, roof shapes              | 0.6 / 240 m              | 450 m          | 4 / 3          |
| `low`     | plain walls with windows                    | 0.35 / 170 m             | 300 m          | 3 / 2          |

Measured on London (desktop profile, headless Chrome) before the visual-quality change: 5085 scatter props, building chunks ≈ 229k triangles, roads + kerbs ≈ 313k, markings ≈ 61k; a busy street or Trafalgar view draws **90–145 calls** (shadow pass included) and ≈ 0.8M triangles. The buildings worker measured the visual-quality change at building chunks 209k → 258k triangles on desktop, ≈ 152k on phone and ≈ 66k on low. The graphics-gap run raised the scatter density (denser trees and planters) and was not re-measured. The buildings run changed the roof and wall geometry and the shader, and it was not measured on London. Building chunks on London after the buildings run: desktop 415,561 → 431,117 triangles (+3.7 %, all gable coping); phone 251,985 → 291,155 (+15.5 %) with roof shapes but no roof detail, against 432,457 with full roof detail.

## Related

- [[Art Direction]]
- [[Client]]
- [[City Pipeline]]
