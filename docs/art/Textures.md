---
title: Textures
tags:
  - art
  - tools
---

# Textures

Seamless tiling textures for the Blender models and the city: wood, brick, stucco, stone, paving, asphalt, roof slate, foliage and painted metal. They close the last gap to the [[Tripo Reference Boards|reference boards]] after the shapes: the models are flat colour today.

They are drawn in neutral, almost grey tones, because the game multiplies them by each surface's own colour. So paint colours, tiers and per-building tints keep working.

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

> [!warning] Not in the game yet
> The models carry no UVs and the client bakes props and buildings into vertex colours, so nothing samples these textures yet. Using them needs a client change (a tiling sampler keyed by material, in object or world space) and is a separate decision.

## Related

- [[Art Direction]]
- [[Tripo Reference Boards]]
