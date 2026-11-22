---
title: City and Landmarks
tags:
  - art
  - rendering
  - client
---

# City and Landmarks

How the city is dressed to match [[Art Direction]]: colourful facades, marked streets, street furniture, hero landmarks, a living sky and river, and a city that runs on to the horizon. Rendering wiring is in [[Client#Render pipeline]].

## Models

Every model is a Blender Python script in `tools/art/`; the GLBs in `client/public/models/` are committed build output.

```bash
npm run art:city        # both scripts
npm run art:landmarks   # tools/art/landmarks.py
npm run art:props       # tools/art/city_props.py
```

Append `--turntables <dir>` after the output folder to also render Eevee previews. Blender must run outside the Claude Code sandbox.

> [!info] Contract
> Units are metres; Blender **X is the model's front**, Z is up, origin at the ground centre. Colour comes only from materials (no textures, UVs or vertex colours), glowing parts use emission. The client bakes each GLB into vertex-coloured geometry (`render/modelBake.ts`), so any number of materials costs one draw call. Shared Blender helpers live in `tools/art/citykit.py`.

| Script          | Models                                                                                                                                                                                                                                                           | Budget                                       |
| --------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------- |
| `landmarks.py`  | `elizabeth_tower`, `london_eye` (`eye_frame`, `eye_wheel`, `eye_capsule`), `nelsons_column`, `fountain`, `abbey_west_front`, `gallery_portico`, `st_martin_steeple`, `cleopatras_needle`, `victoria_tower`, `palace_spire`, `palace_pinnacle`                    | ≤ 15k tris each (actual 36–3.7k), 1.15 MB    |
| `city_props.py` | `tree_round`, `tree_tall`, `tree_small`, `lamp_post`, `phone_box`, `post_box`, `bench`, `bus_stop`, `planter`, `stall`, `bin`, `bollard`, `road_barrier`, `traffic_cone`, `road_closed_sign`, `hoarding_panel`, `boat_tour`, `boat_small`, `gull`, `cloud_a/b/c` | ≤ 800 tris per prop (actual 80–664), 0.48 MB |

## Buildings

Footprints stay the physics truth; only the look changes.

- **Style** (`render/facades.ts`, deterministic from the footprint centroid): `townhouse` (pastels), `brick`, `stucco` (cream), `civic` (Portland/sandstone), `office`, `glass` (blue curtain wall), `gothic` (landmark restyles). Small low footprints become townhouses/brick/stucco, big mid-rise ones civic, 40 m+ glass or office.
- **Facade atlas** (`render/facadeAtlas.ts`): one 128 × 1024 canvas with 8 rows — sash, classical, curtain glass, gothic, shopfront, awning stripes, office bands, arched. A `facade` vertex attribute picks the upper-floor row and the ground-floor row; the shader repeats a 4 m × 3.5 m bay (4.2 m ground floor) with `textureGrad`. Texture alpha 1 paints the atlas colour, alpha 0 shows the vertex wall colour.
- **Parapet**: an outward 0.35 m cornice band from 0.6 m below to 0.45 m above the roof, in the trim colour. Never on **party walls** (`Building.party`, see [[City Pipeline#Overlaps and party walls]]): those walls get no band, and the neighbouring open walls' bands end flush with the party wall plane (`parapetRing` offsets each wall by its own distance), so cornices never stick into the building next door.
- **Shop awnings**: on shop buildings, walls ≥ 4.5 m that are not party walls and whose outside (4 m out) is within 4 m of a road edge get 1–3 striped awnings at 3.1–3.7 m.
- Footprints come from mapgen already free of overlaps and 0.2 m apart where terraces meet, so no two walls or roofs are coplanar.
- **Roof detail**: two brick chimneys on townhouses/brick, one plant box on bigger flat roofs.
- Floors of the extrusions are dropped. Everything merges into the 256 m chunks.

## Streets

- Asphalt `#4A4E5A` ribbons with a 0.45 m bevelled kerb each side: a 6 cm face up from the road edge, then a slope down to the pavement. The terrain itself is pavement-coloured, parks grass, plazas paving, river banks embankment stone, and is sunk 0.1 m below every carriageway so it never shows through the asphalt.
- Road layers paint in a fixed order without depth writes: kerbs, then pedestrian, service, minor and major asphalt, then markings. At a junction the bigger road wins and the side road's kerbs are painted over, so junctions read as one clean surface.
- **Markings** (`render/streetMarkings.ts`): minor roads a white dashed centre line (3 m dash, 6 m period); major roads a double yellow centre and, from 10 m wide, white dashed lane lines at ± width/4. Lines stop `clearance + 5 m` before every junction (a node shared by two or more major/minor/service roads).
- **Zebra crossings**: at junctions with three or more arms, 65 % by position hash, one per arm, `clearance + 2 m` out from the node: 0.55 m stripes, 3 m long, 1.1 m pitch. Skipped when the crossing would land on another road at that junction.
- Markings drape on terrain or on bridge decks and draw as one mesh after the asphalt.
- **Route ribbon**: the planned route is a 3.2 m glowing chevron strip on the road, yellow while hunting and green while carrying, chevrons flowing toward the target (static with reduced motion), fading out 110–150 m from the cab. See [[Navigation]].

## Street life

`render/scatter.ts` places static props deterministically (position hashes, never `Math.random`):

| Rule                 | Where                                                       |
| -------------------- | ----------------------------------------------------------- |
| Lamp posts           | major/minor roads, every 28 m, alternate sides, 0.9 m out   |
| Trees                | major every 17 m both sides (65 %), minor every 24 m (40 %) |
| Bus stops            | major roads every 190 m, facing the road                    |
| Phone / post boxes   | major every 130 m / major and minor every 150 m (40 %)      |
| Benches, planters    | pedestrian streets; park and plaza edges facing inwards     |
| Park trees           | edge ring every 11 m plus a jittered 16 m grid (50 %)       |
| Flower bed (planter) | centre of parks ≥ 1500 m²                                   |

A spot is rejected when it is on any road (half width + clearance), inside a footprint, blocked by a wall or in water (`CollisionWorld`), within 7 m of a junction, 9 m of a landmark, 16 m of a landmark model, 3 m of a spawn point, 1.5 m of a smashable, in a ramp's 40 m run-up / 20 m landing lane, or overlapping another prop. Density scales the keep rates per quality profile.

All scatter props render as **one `BatchedMesh`** (one draw call, per-instance frustum culling); instances further than the scatter radius from the camera are hidden (rechecked every 8 m of camera travel). Smashables (`stall`, `bin`, `bollard`) keep their `InstancedMesh` per kind and broken-prop mirroring, now with the GLB look; ramps are yellow/black hazard stripes with red sides.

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
- **restyle** a footprint (facade kind and a height measured from the street, never lower than the original) with optional gothic pinnacles every 9 m along the roofline,
- sit **on the roof** of the restyled anchor, or add a stone **body** block behind the model.

| Landmark id               | Treatment                                                                                                               |
| ------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| `big-ben`                 | `elizabeth_tower` replaces its 15 m footprint; lit clock faces                                                          |
| `palace-of-westminster`   | gothic restyle 24 m above the street with pinnacles, `palace_spire` on the roof, `victoria_tower` just south of the map |
| `london-eye`              | `london_eye` replaces the wheel slab and pier; wheel turns once per 240 s, 32 upright pods                              |
| `trafalgar-square`        | `nelsons_column` replaces the plinth footprint; fountains in its pools                                                  |
| `westminster-abbey`       | gothic restyle + `abbey_west_front` at the west door                                                                    |
| `national-gallery`        | civic restyle + `gallery_portico` facing the square                                                                     |
| `st-martin-in-the-fields` | `st_martin_steeple` + a civic body replacing the church footprint                                                       |
| `cleopatra-s-needle`      | `cleopatras_needle` replaces its footprint                                                                              |

Small water areas (< 1500 m²) whose centre lies in a plaza get a `fountain` scaled to the pool. Static landmark geometry merges into one mesh; emissive parts (clock faces, fountain spray) into one unlit mesh; the Eye wheel and pods are separate.

## Sky, water and distance

- **Water**: bright blue gradient texture with white sparkle dashes, scrolling; the river continues past the map edge as flat strips where it leaves the bounds (`waterExits`).
- **Boats**: tour boats and launches follow a centreline found by a shore-distance-weighted Dijkstra between the two river exits (`riverPath`), in lanes at ± 30–45 % of the local half width, both directions.
- **Gulls**: flocks of 7 circling the river, Trafalgar, Parliament, Leicester Square and Covent Garden; wings flap by flipping the instance's vertical scale.
- **Clouds**: low-poly clouds drifting with the wind at 170–260 m, wrapped around the camera.
- **Outskirts** (`render/skyline.ts`): beyond the bounds, a band of 38 m blocks (27 m buildings + streets) with the same facade material, 13 % parks, 3.5 % towers, leaving river exits open.
- **Horizon**: a ring of haze-coloured silhouettes at the fog distance (fog-free, follows the camera, colour = scene fog × 0.86 every frame, so `Stage.setAtmosphere` changes carry over) plus St Paul's dome, the Shard and the BT Tower placed on their real bearings.
- The sky dome colours, lights and fog belong to `stage.ts` (see [[Client]]).

## Quality

| Profile   | Facade detail                  | Scatter density / radius | Outskirts band | Clouds / boats / flocks |
| --------- | ------------------------------ | ------------------------ | -------------- | ----------------------- |
| `desktop` | parapets, awnings, roof detail | 1 / 300 m                | 650 m          | 26 / 6 / 5              |
| `phone`   | parapets, awnings              | 0.6 / 240 m              | 450 m          | 16 / 4 / 3              |
| `low`     | plain walls with windows       | 0.35 / 170 m             | 300 m          | 10 / 3 / 2              |

Measured on London (desktop profile, headless Chrome): 5085 scatter props, building chunks ≈ 229k triangles, roads + kerbs ≈ 313k, markings ≈ 61k; a busy street or Trafalgar view draws **90–145 calls** (shadow pass included) and ≈ 0.8M triangles.

## Related

- [[Art Direction]]
- [[Client]]
- [[City Pipeline]]
