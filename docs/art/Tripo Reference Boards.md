---
title: Tripo Reference Boards
tags:
  - art
  - tools
---

# Tripo Reference Boards

Orthographic reference boards for every model in [[Vehicles and Characters]], [[Animals]] and [[City and Landmarks]], drawn at the fidelity of the model boards in `docs/gdd/reference/boards/` (vehicle, character and two environment kits) and the concept frames in `docs/gdd/reference/` (see [[Art Direction]]): polished stylised low-poly with crisp bevels, soft studio shading, gloss and emissive glow. Not flat vector art, not voxel blocks. Each board feeds Tripo's multiview image-to-3D: four square views per asset (front, right, back, left).

## Generate

```sh
tools/art/tripo/generate.sh tools/art/tripo/out              # every asset not generated yet
tools/art/tripo/generate.sh tools/art/tripo/out fox bus      # only these
TRIPO_JOBS=5 tools/art/tripo/generate.sh tools/art/tripo/out # parallel Codex runs (default 4)
```

- Needs the `codex` CLI logged in, with `image_generation` enabled (`codex features list`), and `uv`.
- Runs outside the Claude Code sandbox: Codex needs the network, and `sips`/`uv` need the system temp folder.
- An asset whose `board.png` already exists is skipped. To redo one, delete its folder and run it again. A failed run (the log line `FAIL <asset>`, for example when the Codex usage limit is hit) leaves no folder, so running the same command again resumes where it stopped.
- The script takes each image from the Codex session that drew it (`$CODEX_HOME/generated_images/<session id>/`). Codex itself never copies files, so parallel runs can't swap boards.
- `tools/art/tripo/out/` is git-ignored: boards are generated output, about 3 MB per asset.

## How it works

| File          | Role                                                                                                                                                                                                                                                                                               |
| ------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `assets.tsv`  | one row per asset: name, kind (`vehicle`, `part`, `body`, `sheet`, `outfit` (kit pieces), `character`, `animal`, `prop`, `building`, `landmark`), board aspect (`L` 1536×1024, `P` 1024×1536, `S` 1024×1024), subject description                                                                  |
| `generate.sh` | builds the prompt, runs `codex exec` with the style references for the asset's kind attached (see below), then crops the board                                                                                                                                                                     |
| `crop.py`     | splits the 2×2 board at the emptiest row and column near the middle, trims each view to its content and pads all four onto squares of one shared size (8 % margin around the largest view, a shared ground line, the board's own background colour), 1024 px, so proportions between views survive |

| Kind                                   | Style references attached                                                           |
| -------------------------------------- | ----------------------------------------------------------------------------------- |
| `vehicle`, `part`                      | `boards/vehicle-taxi-driver.png`, `london-pickup.png`                               |
| `character`, `body`, `outfit`, `sheet` | `boards/character-driver.png`, `boards/vehicle-taxi-driver.png`                     |
| `animal`                               | `boards/character-driver.png`, `london-pickup.png`                                  |
| `prop`, `building`, `landmark`         | `boards/env-ny-downtown-kit.png`, `boards/env-sf-hill-kit.png`, `london-pickup.png` |

Board layout: top-left **front**, top-right **right** side (the subject's front points to the right edge), bottom-left **back**, bottom-right **left** side. Flat `#E6E6E6` background, no shadows, no labels, orthographic.

Output per asset in `tools/art/tripo/out/<name>/`: `board.png`, `front.png`, `right.png`, `back.png`, `left.png`, `prompt.txt`.

> [!warning] Check the side views
> The prompt spells out which way each side view faces, but check before uploading to Tripo: the front points right in `right.png` and left in `left.png`. If they are swapped, swap the two files.

> [!info] Proportions
> Vehicles, parts and people carry real-world dimensions in `assets.tsv` (the cab is 4.5 × 1.8 × 1.6 m, an adult 1.75 m tall at about six heads), and the prompt tells the model to keep that ratio between the side and front views. All four views of a board are cropped at one scale.

## Assets

Names match the GLB roots where one exists. People, including the player's figure (seated in game), are drawn standing in an A-pose so they can be rigged.

| Kind      | Assets                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| vehicle   | `cabbie`, `roadster`, `hatch` (player taxis); `sedan`, `hatchback`, `van`, `estate`, `compact`, `blackcab`, `bus` (traffic)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| part      | `part_roof_sign`, `part_wheel_alloy`, `part_wheel_slick`, `part_wheel_drift`, `part_bull_bar`, `part_carbon_bonnet`, `part_spoiler_wing`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| body      | `body_base_male`, `body_base_female`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| sheet     | `face_features`: eyes, brows, mouths and noses as flat decals (one board, not cropped into views)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| outfit    | hair (`hair_spiky`, `hair_tousled`, `hair_neat`, `hair_buzz`, `hair_long_wavy`, `hair_bob`, `hair_ponytail`, `hair_curly`); headwear (`hat_cap_checker`, `hat_cap_plain`, `hat_beanie`, `hat_flat_cap`); eyewear (`glasses_sunglasses`, `glasses_rimmed`, `glasses_heart`); tops (`top_tshirt`, `top_open_shirt`, `top_crop_jacket`, `top_bomber`, `top_hoodie`, `top_tank`, `top_crop_star`); bottoms (`bottom_jeans`, `bottom_cargo`, `bottom_chinos`, `bottom_denim_shorts`, `bottom_pleated_skirt`); shoes (`shoes_lightning`, `shoes_sneakers`, `shoes_dress`, `shoes_boots`); `gloves_fingerless`; facial hair (`beard_moustache`, `beard_goatee`, `beard_chin`, `beard_short`, `beard_full`, `beard_long`, `beard_braid`) |
| character | presets built from those pieces: `driver`, `driver_outfit_blazer`, `driver_outfit_tweed`, `driver_outfit_hivis`, `driver_outfit_oxford`, `ped_casual_man`, `ped_casual_woman`, `ped_glasses_man`, `ped_purple_hair_woman`, `ped_cap_man`, `ped_yellow_woman`                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| animal    | `dog`, `cat`, `fox`, `squirrel`, `pigeon`, `duck`, `swan`, `horse` (with cavalry rider), `gull`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| prop      | trees and plants (`tree_round`, `tree_tall`, `tree_small`, `tree_autumn`, `bush`, `potted_plant`, `planter`); street furniture (`lamp_post`, `traffic_light`, `phone_box`, `post_box`, `bench`, `bus_stop`, `stall`, `bin`, `bollard`, `banner_pole`); barriers (`road_barrier`, `water_barrier`, `crowd_barrier`, `guardrail`, `traffic_cone`, `road_closed_sign`, `hoarding_panel`); gameplay (`chevron_sign`, `boost_pad`, `ramp`, `pickup_marker`, `pickup_arch`, `coin`, `crate_stack`, `barrel`); `boat_tour`, `boat_small`, `cloud`                                                                                                                                                                                       |
| building  | `townhouse_stucco`, `terrace_brick`, `corner_shop`, `office_block`: London modules as a look target for the procedural facades                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| landmark  | `elizabeth_tower`, `london_eye`, `nelsons_column`, `fountain`, `abbey_west_front`, `gallery_portico`, `st_martin_steeple`, `cleopatras_needle`, `victoria_tower`, `palace_spire`, `palace_pinnacle`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |

> [!note] Customisable cars
> Player cars are customised in game: paint and roof-sign colour (`shared/src/cosmetics.ts`), bull bar, carbon panels and tyres (`shared/src/tuning.ts`). So the three player taxis are drawn as clean base bodies in one paint colour with no decals or livery. The checker strip and roof sign stay separate parts, and each customisation part has its own board. The four alternative tops (`top_blazer`, `top_tweed_jacket`, `top_hivis`, `top_oxford`) match the outfit cosmetics that migration 009 turns into tops. They are persona pieces ([[Persona]]).

> [!note] Customisable characters
> Every element of a character is swappable: face, skin, hair and clothing. A character is a base body plus pieces:
>
> - **Base bodies** (`body`) are bald, with sculpted nose and ears but no painted features, in a plain bodysuit and one neutral skin tone, so skin is a material tint.
> - **Face** features are decals from the `face_features` sheet (eyes, brows, mouth, nose), not geometry. Facial hair is a piece (`beard_*`).
> - **Pieces** (kind `outfit` in `assets.tsv`, the name `generate.sh` selects on): hair, facial hair, headwear, eyewear, tops, bottoms, shoes and gloves, each drawn alone (no body or head visible) in one main colour so it can be tinted. Every piece fits the same 1.75 m A-pose.
> - The `character` boards (driver, outfits, pedestrians) are preset looks assembled from these pieces, and the target for how a finished character reads.

Some props have no GLB yet (`traffic_light`, `chevron_sign`, `pickup_arch` and the other gameplay props, the extra trees and barriers): they come from the model boards and are what the street kit needs to reach that look.

Roads and terrain are procedural (see [[City and Landmarks#Buildings]]) and get no board.

## Blender or Tripo

A board is a reference, not always a Tripo input. Hard-surface assets (vehicles, car parts, street props, buildings, landmarks) are modelled as Blender scripts in `tools/art/` against their board. The script controls named nodes, material slots, the triangle budget and parts that fit by construction, which Tripo output does not give. Organic assets (character bodies, hair, clothing, animals) go through Tripo and are cleaned up in Blender (decimated, split into pieces, rigged, renamed to the client's node and material names).

Built this way so far: the cab (`tools/art/cabbie.py`, see [[Vehicles and Characters#Regenerate]]) and every street prop and tree that has a board: lamp post, phone box, post box, bench, bus stop, bin, bollard, planter, stall and the three trees (`tools/art/city_props.py`, see [[City and Landmarks#Models]]; the game draws their low-poly atlas versions, see [[City and Landmarks#Prop atlas]]). `tools/art/board_render.py` renders a GLB in the board layout for side-by-side review.

## Related

- [[Art Direction]]
- [[Vehicles and Characters]]
- [[Animals]]
- [[City and Landmarks]]
