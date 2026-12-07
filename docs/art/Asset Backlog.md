---
title: Asset Backlog
tags:
  - art
  - backlog
date: 2026-12-03
---

# Asset Backlog

Every asset still missing before the game reaches the concept frames ([[Graphics Gap]]). Each one has a reviewed reference board in `tools/art/tripo/out/<name>/` ([[Tripo Reference Boards]]).

Rule for all of it: Taxiworld targets phones. Model the silhouette; bake detail, relief and painted art into shared texture atlases ([[Art Direction]]).

## 1. Tripo (46)

The full list, budgets and cleanup steps are in [[Tripo Queue]]:

- the player cab
- the character kit: 2 bodies, 8 hair styles, 4 hats, 3 glasses, 7 tops, 5 bottoms, 4 shoes, gloves, 2 bags
- 9 animals

## 2. Boards still to draw with Codex (4)

| Asset                                                       | Why                                                                                                                                                                                 |
| ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `top_blazer`, `top_tweed_jacket`, `top_hivis`, `top_oxford` | They match the outfit cosmetics that migration 009 turns into tops. Their boards exist only as whole figures (`driver_outfit_*`). The kit needs each top on its own to be wearable. |

## 3. Blender models

Built against a board, as scripts in `tools/art/`, with the low-poly game model baked onto an atlas.

| Group             | Assets                                                                                                                                                                                                                                                                                                                      | State                                                                                                               |
| ----------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| Street props (12) | lamp post, phone box, post box, bench, bus stop, bin, bollard, planter, stall, four trees (round, tall, small blossom, autumn)                                                                                                                                                                                              | Done (prop atlas). Open: the bench's iron ends are solid shapes; about 30 % of the atlas is empty.                  |
| Props (22)        | `banner_pole`, `barrel`, `boat_small`, `boat_tour`, `boost_pad`, `bush`, `chevron_sign`, `coin`, `crate_stack`, `crowd_barrier`, `guardrail`, `hoarding_panel`, `pickup_arch`, `pickup_marker`, `potted_plant`, `ramp`, `road_barrier`, `road_closed_sign`, `traffic_cone`, `traffic_light`, `tree_autumn`, `water_barrier` | To build, or to rebuild against the board where an older model exists. Then add them to the prop atlas.             |
| Vehicles (9)      | `blackcab`, `bus`, `compact`, `estate`, `hatch`, `hatchback`, `roadster`, `sedan`, `van`                                                                                                                                                                                                                                    | Older Blender models exist for some. Rebuild against the boards, ≤ 3k tris each, on a vehicle atlas.                |
| Car parts (7)     | `part_bull_bar`, `part_carbon_bonnet`, `part_roof_sign`, `part_spoiler_wing`, `part_wheel_alloy`, `part_wheel_drift`, `part_wheel_slick`                                                                                                                                                                                    | To build. They fit the cab by construction (named mount points), which is why they are Blender, not Tripo.          |
| Landmarks (11)    | Elizabeth Tower, London Eye, Nelson's Column, fountain, Abbey west front, gallery portico, St Martin's steeple, Cleopatra's Needle, Victoria Tower, palace spire, palace pinnacle                                                                                                                                           | `landmarks.py` predates the boards. Rebuild against them, ≤ 15k tris each, with detail baked into a landmark atlas. |
| Cab fallback      | `cabbie`                                                                                                                                                                                                                                                                                                                    | Blender version done (5.4k tris). Kept until the Tripo cab passes in the game.                                      |

## 4. Textures

| Asset                                                                                            | State                                                                                                                                                                                                                                                                                       |
| ------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Facade rows: `sash`, `arched`, `shopfront`                                                       | Done, baked from the Blender facade kit.                                                                                                                                                                                                                                                    |
| Facade rows: classical, curtain wall, gothic, awning, office; a door row                         | Still painted on a canvas. Bake from new kit pieces, using the `corner_shop`, `office_block`, `townhouse_stucco` and `terrace_brick` boards as reference.                                                                                                                                   |
| Tiling surfaces: asphalt, paving, brick, stucco, stone, roof slate, wood, painted metal, foliage | Generated ([[Textures]]). Used by the game: brick, stucco, stone and roof slate on walls and roofs; asphalt, paving, stone and foliage on the ground ([[Graphics Gap]] step 3). Foliage now covers the prop atlas leaves (trees, hedge, bush). Still unused: wood_planks and painted metal. |
| Face decals (`face_features`)                                                                    | Board done. Cut into a face atlas (eyes, brows, mouths) for the character kit.                                                                                                                                                                                                              |

## 5. Code the assets need

Not assets themselves, but without them the assets above cannot be shown:

- **Textured cars:** done for traffic: the cars and the bus sample the vehicle atlas ([[Vehicles and Characters#Vehicle atlas]]). Player cabs are not on it yet.
- **Character kit:** body, clothing and hair assembly, skin tint and face decals, plus crowd animation that stays cheap on phones ([[Graphics Gap]] step 4).
- **Compressed textures:** done. The prop atlas and the surface packs ship as KTX2 ([[Graphics Gap]] step 1).

## Related

- [[Tripo Queue]]
- [[Graphics Gap]]
- [[Tripo Reference Boards]]
- [[Art Direction]]
