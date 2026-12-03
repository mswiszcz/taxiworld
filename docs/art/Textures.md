---
title: Textures
tags:
  - art
  - tools
---

# Textures

Seamless tiling textures for the city and the Blender models: wood, brick, stucco, stone, paving, asphalt, roof slate, roof clay, roof felt, zinc, weathering, foliage and painted metal. They are drawn in neutral, almost grey tones, because the game multiplies them by each surface's own colour. So paint colours, tiers and per-building tints keep working.

The city's surface packs use twelve of them: brick, stucco, stone and weathering on walls; slate, clay, zinc and felt on roofs; and asphalt, paving, stone and foliage on the ground ([[#Surface packs]]). Wood and painted metal are listed in `textures.tsv`, but no pack uses them and no accepted tile is tracked for them. Foliage is used for grass, not for tree canopies.

## Tiles

`tools/art/textures/tiles/` tracks the accepted tiles, twelve RGB PNGs: `asphalt`, `brick_bold`, `foliage`, `lead_zinc`, `paving_slabs`, `roof_clay_tile`, `roof_felt`, `roof_slate_rows`, `stone_ashlar`, `stone_blocks`, `stucco_aged` and `weathering_macro`. `pack.py` resizes any tile that is not 512 px.

## Generate

```sh
tools/art/textures/generate.sh tools/art/textures/out            # every texture
tools/art/textures/generate.sh tools/art/textures/out brick wood_planks
```

Needs the `codex` CLI (image generation) and `uv`, and runs outside the Claude Code sandbox. Each row of `textures.tsv` (name, description) becomes one Codex request with the two environment boards (`docs/gdd/reference/boards/env-*.png`) attached for style. `TEXTURE_JOBS` sets parallel requests (default 3). A texture whose `<name>.png` exists is skipped; a failed request (`FAIL <name>`, for example at the Codex usage limit) leaves nothing, so the same command resumes.

| File                                   | What it does                                                                                                                  |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| `textures.tsv`                         | the texture list                                                                                                              |
| `generate.sh`                          | one Codex request per texture; takes the image from the session that drew it                                                  |
| `tile.py`                              | makes the image tile: blends it with a copy shifted by half its size, the copy winning at the borders, then resizes to 512 px |
| `out/<name>-raw.png`, `out/<name>.png` | Codex's image and the tiling 512 px texture (git-ignored)                                                                     |

## Surface packs

Four greyscale tiles share one RGBA texture per group, one tile per channel:

| Group    | R                 | G                | B              | A                  |
| -------- | ----------------- | ---------------- | -------------- | ------------------ |
| `walls`  | `brick_bold`      | `stucco_aged`    | `stone_ashlar` | `weathering_macro` |
| `roofs`  | `roof_slate_rows` | `roof_clay_tile` | `lead_zinc`    | `roof_felt`        |
| `ground` | `asphalt`         | `paving_slabs`   | `stone_blocks` | `foliage`          |

`tools/art/textures/pack.py` builds them:

- Each tile is converted to luminance (Rec. 709 weights) and resized to 512 px with Lanczos if needed.
- Each channel is centred on a mean of 0.5. It is scaled so the larger of the 2nd and 98th percentile deviations from the mean lands 0.3 away from the mean, then clipped to 0 to 1.
- The group is written as `<group>_pack.png` in the output folder, and encoded as `<group>-512.ktx2` and `<group>-256.ktx2` in `client/public/textures/surface/`, unless `--no-encode` is given.
- The shipped files are `walls-512` 248 KB, `roofs-512` 262 KB and `ground-512` 272 KB, and the 256 px files are 61, 71 and 75 KB.

The shaders read one sample per pixel and use it as a multiplier, `1 + strength × (sample − 0.5) × 2`, so a channel at 0.5 leaves the colour alone.

## KTX2 encoding

`tools/art/ktx2.sh color|data IN.png OUT.ktx2 [SIZE|WIDTHxHEIGHT]` wraps `basisu` (Basis Universal, from Homebrew) and needs ImageMagick for `SIZE`:

| Mode    | Used for                              | Encoding                                  |
| ------- | ------------------------------------- | ----------------------------------------- |
| `color` | colour atlases (the prop atlas)       | ETC1S, sRGB, quality 100, effort 4        |
| `data`  | packed greyscale channels (the packs) | UASTC LDR level 2, RDO 3, linear transfer |

Both write a full mip chain. With `SIZE`, the image is first resized to a square; `WIDTHxHEIGHT` resizes to that rectangle, which the facade maps use. `data` resizes with tiled edges, so the packs tile without a seam at the borders. `color` clamps the edges, which suits an atlas.

On devices whose GPU has no BPTC or ASTC, UASTC transcodes to BC3 or ETC2-EAC. Both lose the channel separation in a pack, so the channels bleed into each other.

## Facade maps

Download added over `main` at `f057980` (seven WebP tiles instead of three, plus the maps file): phone 200,386 B, desktop 357,166 B, low 146,538 B.

`tools/art/facade_bake.py` bakes the facade kit a second time, as surface maps, with the same bays as the colour tiles ([[City and Landmarks#Facade kit]]). Every surface is lit only by an emission override, so each channel holds one quantity:

| Channel | Holds                                                                                         |
| ------- | --------------------------------------------------------------------------------------------- |
| R, G    | tangent-space normal, right (+Y) and up (+Z), mapped to 0..1                                  |
| B       | ambient occlusion within 0.35 m (`AO_DISTANCE`)                                               |
| A       | height from the recess (`RECESS` 0.15 m, value 0) to the proud limit (`PROUD` 0.3 m, value 1) |

The wall plane sits at a height of 0.15 / 0.45 = one third (`WALL_LEVEL`). Glass sits at −0.13 m, 0.02 m in front of the −0.15 m recess limit (`-RECESS + 0.02` in `facade_kit.py`), so the window reveals run from the wall plane down to that limit. The eight rows are stacked in atlas order into `tools/art/source/facade_maps.png`, flipped vertically because compressed textures ignore `flipY`, and encoded with `ktx2.sh data` as `client/public/textures/facade/maps-{512,256,128}.ktx2`, one per quality profile. Each file is `<tile> × 8·<tile>` px, UASTC, with a full mip chain. Shipped sizes: 241.2 KB at 512, 84.4 KB at 256 and 30.6 KB at 128.

The shader (`facadeMaterial` in `render/facadeAtlas.ts`) reads the maps once per facade fragment, with the same `textureGrad` coordinates as the colour atlas, so that is one extra sample per facade fragment. Two effects use them:

- **Parallax**: one step. The sampled height shifts the lookup along the view direction by up to ±0.15 m (`KIT.maxShift`, converted to bay cells in the shader), and the step fades out between 30 m and 70 m (`KIT.parallaxFade`).
- **Occlusion**: the B channel darkens direct diffuse light, at 0.6 strength (`KIT.directOcclusion`). Its exponent rises from 1 at 10 m to 2 at 40 m (`KIT.distantOcclusion`), so distant walls darken more.

GPU memory is 2.7 MiB for `maps-512` and 0.68 MiB for `maps-256`, from `<tile> × 8·<tile>` texels at 1 byte each with the mip chain. Desktop and phone assume BC7 and ETC2 at 1 byte per texel, as in the packs above.

## Rebuild

1. Surface packs: `uv run tools/art/textures/pack.py tools/art/textures/tiles tools/art/source`. This writes `tools/art/source/walls_pack.png`, `roofs_pack.png` and `ground_pack.png`, then the six KTX2 files in `client/public/textures/surface/`.
2. Facade maps: `npm run art:facades` builds the kit, then `tools/art/facade_bake.py` renders the colour tiles and the maps through Blender in background mode.
3. Prop atlas: `npm run art:props`. `prop_atlas.py` writes the lossless `tools/art/source/props_atlas.png`, then `props_atlas-{1024,512,256}.ktx2` into `client/public/textures/` through `ktx2.sh color`.

The client loads these through `render/ktx2.ts`. See [[Client#Render pipeline]].

## Related

- [[Art Direction]]
- [[Tripo Reference Boards]]
- [[Graphics Gap]]
