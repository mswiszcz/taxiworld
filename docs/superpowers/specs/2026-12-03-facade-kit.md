---
title: Facade kit
tags:
  - spec
  - art
  - client
date: 2026-12-03
---

# Facade kit

Blender window and shopfront models baked into the facade atlas, so walls gain relief (frames, sills, lintels, keystones, cast shadows) at no geometry cost.

The first plan placed the kit as runtime geometry near the camera. It was dropped the same day: the game targets mobile, and anything that can be baked, textured or UV-mapped is done that way instead of in 3D.

## Source: `tools/art/facade_kit.py`

`tools/art/source/facade_kit.glb`, roots `kit_window`, `kit_window_arched`, `kit_door`, `kit_shopfront`, `kit_sign`. Each is one bay (4 m wide; 3.5 m storey or 4.2 m shop row), origin at the bottom centre on the wall plane, X out of the wall. The GLB is a bake source only, kept out of `client/public` so it never ships.

## Bake: `tools/art/facade_bake.py`

Front-on orthographic Cycles render of one bay per tile, wall as a shadow catcher, so wall pixels stay transparent and cast shadows become semi-transparent dark pixels the facade shader mixes over the wall colour.

| Atlas row | Root                | Tile                            |
| --------- | ------------------- | ------------------------------- |
| sash      | `kit_window`        | `textures/facade/sash.png`      |
| arched    | `kit_window_arched` | `textures/facade/arched.png`    |
| shopfront | `kit_shopfront`     | `textures/facade/shopfront.png` |

The shop sign band stays transparent, so the shader still paints the building's sign colour. `kit_door` and `kit_sign` are not baked: the atlas has no door row, and the shader draws the sign.

## Client

`loadFacadeTiles()` loads the three PNGs once during match loading, alongside `loadLibrary()`. `facadeAtlas` draws them into their rows at the profile's `facadeTile` size (512, 256 or 128 px). A tile that fails to load is logged once and leaves plain wall.

## Check

- In the running game: glass tone under the shader's random tint, and shadows at each quality size.
- Atlas memory per profile is unchanged: the same canvas size as before.

## Docs

[[City and Landmarks]]: Facade atlas bullet and the Facade kit section.
