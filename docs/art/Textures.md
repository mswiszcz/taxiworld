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

`tools/art/ktx2.sh color|data IN.png OUT.ktx2 [SIZE]` wraps `basisu` (Basis Universal, from Homebrew) and needs ImageMagick for `SIZE`:

| Mode    | Used for                              | Encoding                                  |
| ------- | ------------------------------------- | ----------------------------------------- |
| `color` | colour atlases (the prop atlas)       | ETC1S, sRGB, quality 100, effort 4        |
| `data`  | packed greyscale channels (the packs) | UASTC LDR level 2, RDO 3, linear transfer |

Both write a full mip chain. With `SIZE`, the image is first resized to a square. `data` resizes with tiled edges, so the packs tile without a seam at the borders. `color` clamps the edges, which suits an atlas.

On devices whose GPU has no BPTC or ASTC, UASTC transcodes to BC3 or ETC2-EAC. Both lose the channel separation in a pack, so the channels bleed into each other.

## Rebuild

1. Surface packs: `uv run tools/art/textures/pack.py tools/art/textures/tiles tools/art/source`. This writes `tools/art/source/walls_pack.png`, `roofs_pack.png` and `ground_pack.png`, then the six KTX2 files in `client/public/textures/surface/`.
2. Prop atlas: `npm run art:props`. `prop_atlas.py` writes the lossless `tools/art/source/props_atlas.png`, then `props_atlas-{1024,512,256}.ktx2` into `client/public/textures/` through `ktx2.sh color`.

The client loads these through `render/ktx2.ts`. See [[Client#Render pipeline]].

## Related

- [[Art Direction]]
- [[Tripo Reference Boards]]
- [[Graphics Gap]]
