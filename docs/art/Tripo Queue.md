---
title: Tripo Queue
tags:
  - art
  - tools
date: 2026-12-07
status: archived
---

# Tripo Queue

The assets that go through Tripo image-to-3D, per the split in [[Tripo Reference Boards#Blender or Tripo]]: organic assets go to Tripo, and so does the player cab (decided 2026-12-03). Everything else is built in Blender against its board.

Input for each asset: the multiview crops in `tools/art/tripo/out/<name>/{front,right,back,left}.png` (git-ignored). Every board is reviewed and in the gallery.

Export checklist, file names, drop folder and what to model for faces: [[Model Delivery]].

## After Tripo, for every asset (mobile rule)

Steps 1–3 are `tools/art/intake.py` (`npm run art:intake -- tools/art/tripo/models/<name>.glb`, see [[Model Delivery#What intake does]]). The cab is the exception: [[Cab Customisation]] defines its cut.

Taxiworld targets phones, so whatever can be baked is baked:

1. Decimate to the triangle budget below and keep only the silhouette as geometry.
2. UV-unwrap and bake Tripo's texture, plus its relief, into a shared atlas: one for the character kit, one for animals, and the cab on its own.
3. Rename nodes and materials to the client's contract ([[Vehicles and Characters]], [[Animals]]), set the origin, and fix the facing (+X forward).
4. Clothing and hair must fit the base body of the same height (1.75 m male, 1.68 m female). They are delivered already fitted on `body_base_*`; intake checks the fit ([[Model Delivery#Pieces]]).

## 1. Player cab (1)

| Asset    | Budget    | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                |
| -------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `cabbie` | ≤ 6k tris | Tripo gives one textured mesh. Blender has to split out the named nodes the client needs: `body`, `wheel_fl/fr/rl/rr`, `steer_fl/fr`, `driver_seat`, `steering_wheel` and `door_l` hinged at its front edge. It also needs the paint, glass and light material slots, both plates on one height, and a glass-bounded cabin. The current Blender cab (`tools/art/cabbie.py`) stays as the fallback until this one passes in the game. |

> [!info] Cab atlas import
> Export a neutral base-colour atlas on UV0 for paint surfaces. The selected paint colour multiplies the atlas. Use a single shared atlas for remote instancing. Authored roughness and normal maps are used on the close rig; remote batches carry the base-colour atlas and tint. The current Hackney uses a temporary projected finish until the authored UVs and maps arrive.

## 2. Character kit (superseded 2026-12-09)

Retired on 2026-12-09: player personas now use the modular pack character kit built by `tools/art/pack_persona.py` (`npm run art:persona`) from the purchased Poly Pro Universe pack, sharing the `pack_characters` atlas (`[[Persona]]`, `[[2026-12-09-pack-persona-design]]`). The Tripo character intake/fit scripts, `shared/src/skins.json`, `character_kit-*`, and `character_jackets-*` textures have been removed.

## 3. Animals (9)

| Assets                                                         | Budget                                                                                                  |
| -------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `cat`, `dog`, `fox`, `horse`, `duck`, `swan`, `pigeon`, `gull` | Each like a pedestrian, ≤ 600 tris; birds less. They need the rig and animation names from [[Animals]]. |

## 4. Crowd figures (6)

Retired on 2026-12-07: the crowd figures come from the purchased pack ([[Model Delivery#Crowd figures]]), and their `ped_*` rows left `tools/art/tripo/assets.tsv`.

## Not Tripo (Blender)

- **Vehicles:** `blackcab`, `bus`, `compact`, `estate`, `hatch`, `hatchback`, `roadster`, `sedan`, `van`.
- **Car parts:** all seven `part_*` boards.
- **Props:**
  - Done: the twelve street props on the atlas.
  - Still to build or rebuild against their board: `banner_pole`, `boat_small`, `boat_tour`, `boost_pad`, `chevron_sign`, `coin`, `crowd_barrier`, `hoarding_panel`, `pickup_arch`, `pickup_marker`, `potted_plant`, `ramp`, `road_barrier`, `road_closed_sign`, `traffic_cone`, `traffic_light`, `water_barrier`.
  - From the purchased pack, rows removed from `assets.tsv`: trees, `bush`, `lamp_post`, `bench`, `bin`, `bollard`, `crate_stack`, `barrel`, `guardrail`.
- **Landmarks:** all eleven (`tools/art/landmarks.py`).
- **Buildings:** `corner_shop`, `office_block`, `terrace_brick`, `townhouse_stucco`. These are references for the baked facade atlas ([[City and Landmarks#Facade kit]]), not models.

## Related

- [[Model Delivery]]
- [[Tripo Reference Boards]]
- [[Art Direction]]
- [[Vehicles and Characters]]
- [[Animals]]
