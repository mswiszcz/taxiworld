---
title: Tripo Queue
tags:
  - art
  - tools
date: 2026-12-07
---

# Tripo Queue

The assets that go through Tripo image-to-3D, per the split in [[Tripo Reference Boards#Blender or Tripo]]: organic assets go to Tripo, and so does the player cab (decided 2026-12-03). Everything else is built in Blender against its board.

Input for each asset: the multiview crops in `tools/art/tripo/out/<name>/{front,right,back,left}.png` (git-ignored). Every board is reviewed and in the gallery.

Export checklist, file names, drop folder and what to model for faces: [[Model Delivery]].

## After Tripo, for every asset (mobile rule)

Steps 1–3 are `tools/art/intake.py` (`npm run art:intake -- tools/art/tripo/models/<name>.glb`, see [[Model Delivery#What intake does]]). The cab is the exception: [[Cab Customisation]] defines its cut.

Taxiworld targets phones, so whatever can be baked is baked:

1. Decimate to the triangle budget below and keep only the silhouette as geometry.
2. UV-unwrap and bake Tripo's texture, plus its relief, into a shared atlas: one for the character kit, one for the crowd figures, one for animals, and the cab on its own.
3. Rename nodes and materials to the client's contract ([[Vehicles and Characters]], [[Animals]]), set the origin, and fix the facing (+X forward).
4. Clothing and hair must fit the base body of the same height (1.75 m male, 1.68 m female). They are delivered already fitted on `body_base_*`; intake checks the fit ([[Model Delivery#Pieces]]).

## 1. Player cab (1)

| Asset    | Budget    | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                |
| -------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `cabbie` | ≤ 6k tris | Tripo gives one textured mesh. Blender has to split out the named nodes the client needs: `body`, `wheel_fl/fr/rl/rr`, `steer_fl/fr`, `driver_seat`, `steering_wheel` and `door_l` hinged at its front edge. It also needs the paint, glass and light material slots, both plates on one height, and a glass-bounded cabin. The current Blender cab (`tools/art/cabbie.py`) stays as the fallback until this one passes in the game. |

> [!info] Cab atlas import
> Export a neutral base-colour atlas on UV0 for paint surfaces. The selected paint colour multiplies the atlas. Use a single shared atlas for remote instancing. Authored roughness and normal maps are used on the close rig; remote batches carry the base-colour atlas and tint. The current Hackney uses a temporary projected finish until the authored UVs and maps arrive.

## 2. Character kit (45)

The kit is for players: the driver, rivals, the persona editor and the badge. Characters are fully customisable: face, skin, hair and clothing are separate pieces on a base body. The crowd does not use the kit; it has its own whole figures ([[#4. Crowd figures (6)]]). The current pedestrian budget is ≤ 600 tris for a whole assembled figure. Suggested split: body 300, hair 80, top 100, bottom 70, shoes 30, one accessory 20.

| Group       | Assets                                                                                                                                                                  |
| ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Bodies (2)  | `body_base_male`, `body_base_female`                                                                                                                                    |
| Hair (8)    | `hair_neat`, `hair_spiky`, `hair_tousled`, `hair_ponytail`, `hair_bob`, `hair_buzz`, `hair_curly`, `hair_long_wavy`                                                     |
| Hats (4)    | `hat_flat_cap`, `hat_cap_plain`, `hat_cap_checker`, `hat_beanie`                                                                                                        |
| Glasses (3) | `glasses_sunglasses`, `glasses_rimmed`, `glasses_heart`                                                                                                                 |
| Tops (11)   | `top_tshirt`, `top_open_shirt`, `top_crop_jacket`, `top_bomber`, `top_tank`, `top_hoodie`, `top_crop_star`, `top_blazer`, `top_tweed_jacket`, `top_hivis`, `top_oxford` |
| Bottoms (5) | `bottom_jeans`, `bottom_cargo`, `bottom_chinos`, `bottom_denim_shorts`, `bottom_pleated_skirt`                                                                          |
| Shoes (4)   | `shoes_lightning`, `shoes_sneakers`, `shoes_dress`, `shoes_boots`                                                                                                       |
| Gloves (1)  | `gloves_fingerless`                                                                                                                                                     |
| Beards (7)  | `beard_moustache`, `beard_goatee`, `beard_chin`, `beard_short`, `beard_full`, `beard_long`, `beard_braid`                                                               |

Beards are for the male body only: intake writes no female file for them ([[Model Delivery#Female fit]]). Each is one piece of at most 150 triangles in a 64 px atlas cell, material `beard`, placed by hand on the `skull` anchor ([[Model Delivery#Placements]]) and tinted like hair with a colour of its own.

Not Tripo: `face_features` is a decal sheet for the face texture, and skin is a tint.

> [!question] Gap: the four carried-over tops
> `top_blazer`, `top_tweed_jacket`, `top_hivis` and `top_oxford` match the outfit cosmetics that migration 009 turns into tops. The boards `driver_outfit_blazer`, `_tweed`, `_hivis` and `_oxford` show whole figures, so the tops have no garment board of their own. Either draw four garment boards with Codex (cheap) or cut the tops out of whole-figure Tripo models (more Blender work). Until they are delivered, `intake_standin.py` ships a stand-in for each.

The five driver boards (`driver` and the four `driver_outfit_*`) are assembly references: they show which kit pieces make each named character. They are not Tripo inputs. The six `ped_*` boards are Tripo inputs now, not only assembly references: each one becomes a whole crowd figure ([[#4. Crowd figures (6)]]).

## 3. Animals (9)

| Assets                                                                     | Budget                                                                                                  |
| -------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `cat`, `dog`, `fox`, `squirrel`, `horse`, `duck`, `swan`, `pigeon`, `gull` | Each like a pedestrian, ≤ 600 tris; birds less. They need the rig and animation names from [[Animals]]. |

## 4. Crowd figures (6)

Pedestrians and customers are six whole dressed figures, one per `ped_*` board, recoloured per person in the game (decided 2026-12-06, [[2026-12-06-crowd-figures-design]]). The character kit stays for players.

| Assets                                                                                                              | Budget                                                                  |
| ------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------- |
| `ped_cap_man`, `ped_casual_man`, `ped_casual_woman`, `ped_glasses_man`, `ped_purple_hair_woman`, `ped_yellow_woman` | ≤ 600 tris near and ≤ 200 tris far, both made by intake from one model. |

- **One mesh per figure:** clothes, hair, hat and glasses are part of the model. The face is painted in the texture: no separate face parts.
- **Empty hands:** no bag in the hand, no phone, no cup.
- **Pose:** the same as the bodies: arms about 35° from vertical, legs apart, facing +X.
- **Colours:** skin, hair, top and bottom each in one plain colour, because the game recolours those four zones.
- **Status:** all six are delivered, taken in and drawn by the game since 2026-12-06 ([[2026-12-06-crowd-swap-design]], [[Vehicles and Characters#Drawing]]).
- **Skirts and loose garments** stay on the body while the legs swing under them, so a new figure in a long coat or dress works without extra modelling.

Delivery rules and what intake does with them: [[Model Delivery#Crowd figures]].

## Not Tripo (Blender)

- **Vehicles:** `blackcab`, `bus`, `compact`, `estate`, `hatch`, `hatchback`, `roadster`, `sedan`, `van`.
- **Car parts:** all seven `part_*` boards.
- **Props:**
  - Done: the twelve street props on the atlas.
  - Still to build or rebuild against their board: `banner_pole`, `barrel`, `boat_small`, `boat_tour`, `boost_pad`, `bush`, `chevron_sign`, `coin`, `crate_stack`, `crowd_barrier`, `guardrail`, `hoarding_panel`, `pickup_arch`, `pickup_marker`, `potted_plant`, `ramp`, `road_barrier`, `road_closed_sign`, `traffic_cone`, `traffic_light`, `tree_autumn`, `water_barrier`.
- **Landmarks:** all eleven (`tools/art/landmarks.py`).
- **Buildings:** `corner_shop`, `office_block`, `terrace_brick`, `townhouse_stucco`. These are references for the baked facade atlas ([[City and Landmarks#Facade kit]]), not models.

## Related

- [[Model Delivery]]
- [[Tripo Reference Boards]]
- [[Art Direction]]
- [[Vehicles and Characters]]
- [[Animals]]
