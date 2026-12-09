---
title: Textures
tags:
  - art
  - tools
---

# Textures

Seamless tiling textures for the city and the Blender models: wood, brick, stucco, stone, paving, asphalt, roof slate, roof clay, roof felt, zinc, weathering, wall mottle, drip streaks, foliage and painted metal. They are drawn in neutral, almost grey tones, because the game multiplies them by each surface's own colour. So paint colours, tiers and per-building tints keep working.

The city's surface packs hold fourteen of them: brick, stucco, stone, weathering, mottle and drip streaks on walls (the shader reads only the mottle since the clean-walls pass; weathering and drip streaks ride along unread, see [[#Tiles]]); slate, clay, zinc and felt on roofs; and asphalt, paving, stone and foliage on the ground ([[#Surface packs]]). Brick, stucco and stone also give the walls their normal maps ([[#Wall normal maps]]). `wood_planks` and `painted_metal` are listed in `textures.tsv`, but no pack uses them and no accepted tile is tracked for them. Foliage is used for grass, and on the prop atlas for leaves (see [[#Prop atlas surfaces]]).

## Tiles

`tools/art/textures/tiles/` tracks the accepted RGB PNGs. The surface pack tables list the city and garage tiles, and the prop atlas uses six more tiles (`wood_grain`, `cast_iron`, `painted_steel`, `canvas`, `cast_stone` and `bark`). `pack.py` resizes any tile that is not 512 px.

After the clean-walls pass ([[Graphics Gap#Clean walls (2026-12-06)]]) the shader samples only `wall_mottle` (`walldetail` B, as large soft tone) and the normal maps. The A channels of the walls pack (`weathering_macro`) and of `walldetail` (`drip_streaks`) are shipped but unread, until the packs are rebuilt without them.

`weathering_macro`, `wall_mottle` and `drip_streaks` were painted by Codex on 2026-12-03 for the wall layers. The new `weathering_macro` has rain streaks and three or four soft soot patches, where the old one was an almost even grey. `wall_mottle` is soft blotches of mixed size with no direction. `drip_streaks` is dense vertical stains of varied width and length. Each was accepted on its first roll.

## Prop atlas surfaces

`prop_atlas.py` multiplies a tiling tile into each prop's baked colour before the prop atlas is written. The tile is projected along the three object axes in metres, so the grain or weave keeps its scale on every prop. It is converted to a grey image whose 2nd and 98th percentiles span 0 to 1, then applied as `1 + strength × (2 × sample − 1)`.

Two tables pick the tile per role: `SURFACES` maps a role (for example `iron` or `leaf`) to a tile, its side in metres and its strength, and `PROP_SURFACES` overrides that for one prop and role (for example `stall` `red` uses `canvas`). Painted props use strength 0.12, so the paint keeps its colour. The layout and UVs are unchanged, and two bakes are byte-identical.

What shows in the game:

- Light paint wear on `post_box`, `phone_box`, the `flower_cart` body and the `bus_stop` roof.
- No visible change on the black iron and the `flower_cart` canopy.

`wood_planks` and `painted_metal` are not used by the prop atlas.

## Generate

```sh
tools/art/textures/generate.sh tools/art/textures/out            # every texture
tools/art/textures/generate.sh tools/art/textures/out brick wood_planks
```

Needs the `codex` CLI (image generation) and `uv`, and runs outside the Claude Code sandbox. Each row of `textures.tsv` (name, description) becomes one Codex request with the two environment boards (`docs/gdd/reference/boards/env-*.png`) attached for style. `TEXTURE_JOBS` sets parallel requests (default 3). A texture whose `<name>.png` exists is skipped; a failed request (`FAIL <name>`, for example at the Codex usage limit) leaves nothing, so the same command resumes.

| File                                   | What it does                                                                 |
| -------------------------------------- | ---------------------------------------------------------------------------- |
| `textures.tsv`                         | the texture list                                                             |
| `generate.sh`                          | one Codex request per texture; takes the image from the session that drew it |
| `tile.py`                              | makes the image tile, then resizes to 512 px (see below)                     |
| `out/<name>-raw.png`, `out/<name>.png` | Codex's image and the tiling 512 px texture (git-ignored)                    |

`tile.py` blends the image with three copies of itself, shifted by half its size across, down, and both ways. The weights are set per axis: the original wins in the middle and a shifted copy wins at the borders, where its content is the original's continuous centre. Each shifted copy has its own seam through the middle of the tile, and its weight there is zero, so no seam is left inside the tile. Before 2026-12-03 it blended a single diagonal copy, which left a faint seam across the middle. The tiles accepted before then still carry that seam.

The accepted `garage_hazard` image was cropped to two stripe periods along each axis before running `tile.py`. The half-tile shifts then keep the light and dark bands aligned.

## Surface packs

Each group packs greyscale tiles into the channels of one RGB or RGBA texture.

| Group             | R                 | G                 | B                 | A                  |
| ----------------- | ----------------- | ----------------- | ----------------- | ------------------ |
| `walls`           | `brick_bold`      | `stucco_aged`     | `stone_ashlar`    | `weathering_macro` |
| `roofs`           | `roof_slate_rows` | `roof_clay_tile`  | `lead_zinc`       | `roof_felt`        |
| `ground`          | `asphalt`         | `paving_slabs`    | `stone_blocks`    | `foliage`          |
| `garage`          | `garage_floor`    | `garage_blocks`   | `roller_shutter`  | —                  |
| `garage2`         | `garage_dado`     | `garage_ceiling`  | `garage_steel`    | —                  |
| `garage_markings` | `garage_hazard`   | `garage_baypaint` | `garage_baypaint` | —                  |

`garage_markings` repeats the bay paint in B to fill the RGB pack. The markings encode paint contrast and wear in greyscale for tinting. `garage2` and `garage_markings` are wired into the showroom materials in `showroomRoom.ts` ([[Client#Garage]]).

Two more packs hold the wall layers. A normal map takes two channels, its X and Y, so a pack holds two normal maps, or one plus two greyscale tiles:

| Group        | R               | G               | B                | A                |
| ------------ | --------------- | --------------- | ---------------- | ---------------- |
| `wallrelief` | `brick_bold` X  | `brick_bold` Y  | `stone_ashlar` X | `stone_ashlar` Y |
| `walldetail` | `stucco_aged` X | `stucco_aged` Y | `wall_mottle`    | `drip_streaks`   |

`tools/art/textures/pack.py` builds them:

- Each tile is converted to luminance (Rec. 709 weights) and resized to 512 px with Lanczos if needed.
- Each channel is centred on a mean of 0.5. It is scaled so the larger of the 2nd and 98th percentile deviations from the mean lands 0.3 away from the mean, then clipped to 0 to 1.
- A normal-map entry (`Normal(tile)` in `PACKS`) fills two channels, as described in [[#Wall normal maps]].
- The group is written as `<group>_pack.png` in the output folder, and encoded as `<group>-512.ktx2` and `<group>-256.ktx2` in `client/public/textures/surface/`, unless `--no-encode` is given.

Shipped KTX2 file sizes in bytes

| Group             |  512 px | 256 px |
| ----------------- | ------: | -----: |
| `walls`           | 246,103 | 61,584 |
| `roofs`           | 262,040 | 70,721 |
| `ground`          | 271,543 | 75,011 |
| `wallrelief`      | 181,990 | 50,218 |
| `walldetail`      | 245,871 | 62,569 |
| `garage`          | 192,082 | 50,377 |
| `garage2`         | 152,706 | 42,704 |
| `garage_markings` | 161,836 | 41,907 |

The shaders read one sample per pixel and use it as a multiplier, `1 + strength × (sample − 0.5) × 2`, so a channel at 0.5 leaves the colour alone. How the walls use the two wall-layer packs is in [[City and Landmarks#Buildings]].

## Wall normal maps

`pack.py` derives a tangent-space normal map from each wall colour tile, so the relief lines up with the painted bricks and joints. The steps, all in texels of the 512 px tile:

1. **Joints.** The tile's luminance minus an 8 px Gaussian blur of it (`JOINT_BLUR`) gives the local detail. A texel is joint where that detail passes the tile's threshold, on the joint side: lighter for brick, whose mortar is light, and darker for stone and stucco. The result is a soft mask, the body, that is 1 on the bricks or blocks and 0 in the joints.
2. **Bevel.** The body mask blurred by the bevel radius and multiplied by the depth gives the joint profile: the joints are recessed and the brick and block edges are rounded.
3. **Face.** Each texel's luminance, minus the average of the body texels around it, is blurred by 3 px (`FACE_BLUR`) and scaled. This adds a gentle undulation across each face, which follows the painted light and dark patches and ignores the joints.
4. **Normal.** Central differences of the height give the slope. The normal is (−slope across, −slope down the rows, 1), normalised, and X and Y are stored as 0.5 + 0.5 × value.

Every blur runs through an FFT and every difference uses `np.roll`, so the filters wrap around the edges and the normal map tiles exactly as the colour tile does. No scipy is needed. The values are in `RELIEF`:

| Tile           | Joints  | Threshold | Depth  | Bevel  | Face |
| -------------- | ------- | --------- | ------ | ------ | ---- |
| `brick_bold`   | lighter | 0.08      | 4 px   | 2.5 px | 12   |
| `stone_ashlar` | darker  | 0.05      | 2.5 px | 1.5 px | 8    |
| `stucco_aged`  | darker  | 0.14      | 1.5 px | 2 px   | 4    |

Brick reads as bevelled bricks in recessed mortar, stone as flat blocks with thin joints, and stucco as almost flat render with its rustication lines. The stucco threshold is high enough that the painted drip stains do not become grooves.

Y follows the image rows. KTX2 textures are not flipped, so row 0 is at v = 0, which is the foot of the wall. The shader's tangent frame has Y pointing up the wall, along increasing v, so the stored Y matches it.

`tools/art/textures/test_pack.py` tests the derivation: joints are recessed on both joint sides, a tile without joints stays flat, the height and the normal map are unchanged by a shift around the edges, and the tilt points away from a rising slope. Run it with `uv run --with pytest --with numpy --with pillow pytest tools/art/textures`.

## KTX2 encoding

`tools/art/ktx2.sh color|data IN.png OUT.ktx2 [SIZE|WIDTHxHEIGHT]` wraps `basisu` (Basis Universal, from Homebrew) and needs ImageMagick for `SIZE`:

| Mode          | Used for                                         | Encoding                                  |
| ------------- | ------------------------------------------------ | ----------------------------------------- |
| `color`       | colour atlases (the 512 and 256 px prop atlases) | ETC1S, sRGB, quality 100, effort 4        |
| `color-uastc` | the 1024 px prop atlas (desktop)                 | UASTC LDR level 2, RDO 3, sRGB            |
| `data`        | packed greyscale channels (the packs)            | UASTC LDR level 2, RDO 3, linear transfer |

Both write a full mip chain. With `SIZE`, the image is first resized to a square; `WIDTHxHEIGHT` resizes to that rectangle, which the facade maps use. `data` resizes with tiled edges, so the packs tile without a seam at the borders. `color` clamps the edges, which suits an atlas.

On devices whose GPU has no BPTC or ASTC, UASTC transcodes to BC3 or ETC2-EAC. Both lose the channel separation in a pack, so the channels bleed into each other.

The prop atlas modes are in `KTX2_MODES` (`prop_atlas.py`): `color-uastc` at 1024 and `color` at 512 and 256. ETC1S gave green fringes on the barrel hoops and red bleed on the flower cart at 1024. UASTC at 1024 fixes both, at a higher size. PSNR at 1024 is 28.2 dB for ETC1S and 39.7 dB for UASTC. Sizes, before and after this change:

| Atlas | Before (ETC1S) | Now               |
| ----- | -------------- | ----------------- |
| 1024  | 175,617 B      | 715,376 B (UASTC) |
| 512   | 71,350 B       | 84,903 B (ETC1S)  |
| 256   | 24,971 B       | 26,759 B (ETC1S)  |

Desktop GPU memory for the 1024 atlas is unchanged at 1.40 MB.

## Facade maps

Download added over `main` at `f057980` (seven WebP tiles instead of three, plus the maps file): phone 200,386 B, desktop 357,166 B, low 146,538 B.

The atlas has nine rows (`ATLAS_ROWS` in `render/facades.ts`). Row 8 (`dormer`) is a 4 × 2.8 m tile. Storey height per row (`storeyMetres` in `render/facadeAtlas.ts`) is 5.25 m for gothic, 2.8 m for dormer, and 3.5 m for the rest.

The atlas and the maps share one tile size. `atlasTile` halves the wanted tile (`facadeTile`: 512, 256 or 128 px) while `tile × 10` is above the probed `MAX_TEXTURE_SIZE`, and it never goes below 128 px. `probeMaxTextureSize` (`play/match.ts`) reads the limit from a WebGL2 context, and a device without WebGL2 is treated as unlimited. The colour canvas (`facadeAtlas`) and the maps file (`loadFacadeMaps`, `maps-<tile>.ktx2`) both use the stepped-down tile.

`tools/art/facade_bake.py` bakes the facade kit a second time, as surface maps, with the same bays as the colour tiles ([[City and Landmarks#Facade kit]]). Every surface is lit only by an emission override, so each channel holds one quantity:

| Channel | Holds                                                                                         |
| ------- | --------------------------------------------------------------------------------------------- |
| R, G    | tangent-space normal, right (+Y) and up (+Z), mapped to 0..1                                  |
| B       | ambient occlusion within 0.35 m (`AO_DISTANCE`)                                               |
| A       | height from the recess (`RECESS` 0.15 m, value 0) to the proud limit (`PROUD` 0.3 m, value 1) |

The wall plane sits at a height of 0.15 / 0.45 = one third (`WALL_LEVEL`). Glass sits at −0.13 m, 0.02 m in front of the −0.15 m recess limit (`-RECESS + 0.02` in `facade_kit.py`), so the window reveals run from the wall plane down to that limit. The ten rows are stacked in atlas order into `tools/art/source/facade_maps.png`, flipped vertically because compressed textures ignore `flipY`, and encoded with `ktx2.sh data` as `client/public/textures/facade/maps-{512,256,128}.ktx2`, one per quality profile. Each file is `<tile> × 10·<tile>` px, UASTC, with a full mip chain. Shipped sizes: 440.9 KB at 512, 145.8 KB at 256 and 49.3 KB at 128 (241.2, 84.4 and 30.6 KB before the dormer and louvre rows).

The shader (`facadeMaterial` in `render/facadeAtlas.ts`) reads the maps once per facade fragment, with the same `textureGrad` coordinates as the colour atlas, so that is one extra sample per facade fragment. Two effects use them:

- **Parallax**: one step. The sampled height shifts the lookup along the view direction by up to ±0.15 m (`KIT.maxShift`, converted to bay cells in the shader), and the step fades out between 30 m and 70 m (`KIT.parallaxFade`).
- **Occlusion**: the B channel darkens direct diffuse light, at 0.6 strength (`KIT.directOcclusion`). Its exponent rises from 1 at 10 m to 2 at 40 m (`KIT.distantOcclusion`), so distant walls darken more.

GPU memory is `<tile> × 10·<tile>` texels at 1 byte each with the mip chain (4/3 of the base level). Desktop and phone assume BC7 and ETC2 at 1 byte per texel, as in the packs above.

The dormer row adds these GPU memory amounts, per quality profile (MB, decimal, mip chains included):

| Profile | Colour canvas | Maps  | Tile bitmaps |
| ------- | ------------- | ----- | ------------ |
| Desktop | +1.40         | +0.35 | +1.05        |
| Phone   | +0.35         | +0.09 | +0.26        |
| Low     | +0.09         | +0.02 | +0.07        |

The colour canvas is RGBA, so the row costs `tile² × 4 × 4/3` bytes with its mip chain. The maps cost `tile² × 4/3`. The tile bitmap is `tile² × 4` bytes with no mip chain.

## Rebuild

1. Surface packs run with `uv run tools/art/textures/pack.py tools/art/textures/tiles tools/art/source`. This writes one `<group>_pack.png` per group in `tools/art/source/` and sixteen KTX2 files in `client/public/textures/surface/`. `basisu` output is not byte-for-byte stable between runs, so restore any pack whose tiles did not change (`git checkout -- client/public/textures/surface/<group>-*.ktx2`).
2. Facade maps: `npm run art:facades` builds the kit, then `tools/art/facade_bake.py` renders the colour tiles and the maps through Blender in background mode.
3. Prop atlas: `npm run art:props`. `prop_atlas.py` writes the lossless `tools/art/source/props_atlas.png` and the cell layout `tools/art/source/props_atlas.json`, then `props_atlas-{1024,512,256}.ktx2` into `client/public/textures/` through `ktx2.sh` (`KTX2_MODES`: `color-uastc` at 1024, `color` below).

The client loads these through `render/ktx2.ts`. See [[Client#Render pipeline]].

## Related

- [[Art Direction]]
- [[Tripo Reference Boards]]
- [[Graphics Gap]]
