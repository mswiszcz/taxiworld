---
title: Animals
tags:
  - art
  - client
  - rendering
---

# Animals

Ambient, cosmetic city wildlife: dogs on leads, pigeon flocks that burst into flight, ducks and swans, doorstep cats, foxes and the mounted Household Cavalry. Client only, placed deterministically from the city data (position hashes, never `Math.random`), so every player sees the same animals in the same places. Look follows [[Art Direction]]: faceted low-poly silhouettes (`dog`, `cat`, `fox`, `pigeon` and `horse` sculpted to match the Poly Pro / Simpligon pack proportions with painted fur/feather/uniform detail from a shared texture atlas `pack_animals-{1024,512}.ktx2`; `duck` and `swan` kept as simple bevelled toy forms).

> [!info] Not gameplay
> The server knows nothing about these animals. Pigeons that the server sends as an item effect are a separate overlay in `WorldView` ([[Client#Dynamic world (`WorldView`)]]); the gulls are in `ambience.ts` ([[City and Landmarks#Sky, water and distance]]).

## Model

```sh
npm run art:animals
```

Runs `tools/art/animals.py` headless in Blender (outside the Claude Code sandbox), writes `client/public/models/animals.glb` (≈ 266 KB), paints the 1024×1024 atlas `tools/art/source/pack_animals.png`, and encodes `client/public/textures/pack_animals-{1024,512}.ktx2`. Turntables: `tools/art/turntable.py -- client/public/models <out-dir> animals:dog animals:horse …`.

Each animal is an empty root with one mesh per animated part; a part's origin is its pivot. Blender +X is the front, Z up, Y left, origin on the ground (water birds at the waterline).

| Root     | Triangles | Parts                                 | Notes                                                                                                             |
| -------- | --------- | ------------------------------------- | ----------------------------------------------------------------------------------------------------------------- |
| `dog`    | 1026      | body, head, tail, 4 legs              | `coat` tinted per breed (neutral grey in atlas via `ZONE_NEUTRAL`), red collar & tag                              |
| `cat`    | 924       | body, head, tail, 4 legs              | `coat` tinted per cat with tabby stripes, green eyes, S-curved tail                                               |
| `fox`    | 1020      | body, head, tail, 4 legs              | russet fur, cream chest/cheeks/underbelly and brush tip, black socks and ears                                     |
| `pigeon` | 768       | body, head, wing_l, wing_r            | slate plumage, green-purple iridescent neck, dark wingbars, orange eye rings, pink legs                           |
| `duck`   | 184       | body, head, tail, wing_l, wing_r      | mallard drake; ducklings are the same model at 0.55 scale                                                         |
| `swan`   | 128       | body, head (neck), wing_l, wing_r     | white, orange beak                                                                                                |
| `horse`  | 2475      | body (with rider), head, tail, 4 legs | black charger, posed Poly Pro Life Guard rider in scarlet tunic, silver cuirass & helmet, shabraque, plume, reins |

Budget: ≤ 2600 triangles per root (the export flags anything over). Wings are modelled spread; the shader folds them.

## Rendering

`render/fauna/animalLayer.ts` bakes each species root into one merged geometry with per-vertex `skin` (`vec4`: `bone0`, `bone1`, `weight0`, `weight1` assigned procedurally in `fauna/animalRig.ts`), `uv`, `tint` and vertex colour, and draws every species as **one `InstancedMesh`** sampling `pack_animals-{1024,512}.ktx2` (loaded via `loadPackAtlas("animals", ...)` in `fauna.ts`) plus a shared RGBA32F clip-bank `DataTexture` (`animalBones`: 22 bones × 3 texels wide, 24 frames per clip across all species clips) built by `fauna/animalClips.ts`:

| Attribute | x     | y     | z    | w           |
| --------- | ----- | ----- | ---- | ----------- |
| `animA`   | row 0 | row 1 | frac | blend (`w`) |
| `animB`   | row 0 | row 1 | frac | unused      |

The vertex shader performs linear-blend 2-bone GPU skinning across the dual cross-faded clip samples (`mix(posA, posB, blend)`), matching the `crowdBones` pipeline. Procedural clips in `animalClips.ts` solve 2-bone analytical sagittal IK (`solveLeg2Bone`) for all four quadruped legs so stance paws track ground trajectories without floor clipping or sliding, counter-pitch the cavalry rider during rearing (`horse:rear`), fold wings flat along flanks on grounded birds (`idle`/`walk`/`peck`/`dabble`), and drive 2-segment figure-8 wingbeats (`fly`) and soaring glides (`glide`). `fauna.ts` tracks per-animal `AnimState` with smooth heading alignment, flight banking/climb pitch, stride-synced locomotion phase (`clipStrideDistance`), and 0.22–0.32 s clip cross-fades. `tint = 1` multiplies the instance colour (divided by `ZONE_NEUTRAL` when the texture atlas is mapped, matching the pedestrian zone-tint shader).

**Draw calls**: 7 species layers + 1 contact-shadow layer + 1 `LineSegments` for leads = **9 at most**; animals cast no shadow-map shadows. Measured on London (desktop, headless Chrome): 31–67 animals drawn, **+5 to +6 calls** and +7k to +14k triangles per frame.

## Placement and behaviour

Pure modules: `fauna/placement.ts` (where), `fauna/flock.ts` and `fauna/behaviour.ts` (what they do), `fauna/budget.ts` (how many). `fauna/fauna.ts` wires them to three.js. All placement for London takes ≈ 55 ms once at match start.

| Animal          | Where                                                                                                                            | Behaviour                                                                                                                                                                                                              |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dogs on leads   | beside ~14 % of pavement pedestrians (the crowd's own `CrowdSpots`, read from `WorldView.crowd`, 1.1 m to the owner's left)      | cycle of sitting, sniffing about and standing with a wag; face the cab and wag hard while your cab stands or crawls (< 3 m/s) within 12 m; run along when the owner dodges; a lead from the owner's hand to the collar |
| Pigeons         | plazas (Trafalgar Square always three flocks of 12) and pavement flocks of 3–6 every ~140 m along major/minor/pedestrian streets | walk and peck; **burst into flight** when a cab is within 12 m at ≥ 3 m/s or within 3.5 m, circle 7–15 m out at 7–14 m for 8 s, then glide back down to their spots over 2.4 s if the cab has gone                     |
| Ducks and swans | inner edge of the Thames every ~55 m and lakes ≥ 1500 m² (St James's Park) every ~18 m, 3.5–6.5 m from the bank                  | paddle slow ellipses in water (mother + up to 3 ducklings, or 1–2 swans), bob, ducks dabble tail-up, wings stretch now and then                                                                                        |
| Cats            | doorsteps: walking out from the kerb until the first wall, every ~50 m (20 %)                                                    | sit facing the street with a tail flick                                                                                                                                                                                |
| Foxes           | 4 % of quiet streets (minor/service) ≥ 60 m, 0.7 m outside the kerb                                                              | trot a loop up one pavement and back down the other, crossing the road only at the ends                                                                                                                                |
| Cavalry         | The Mall and Whitehall (longest chain of same-named major road pieces), left lane 1.6 m inside the kerb                          | a column of 4 (scaled by density, min 2) walks the road at 1.6 m/s, 5.5 m apart                                                                                                                                        |
| Sentries        | two mounted guards outside the `horse-guards` landmark, facing Whitehall                                                         | stand still, swish tails, toss heads                                                                                                                                                                                   |

**Reacting to cabs**: a cab within 7 m at ≥ 4 m/s, or heading at the animal at ≥ 6 m/s (within 1.3 s and 3 m of its path), startles it. Cats, foxes, ducks and swans run 3–5 m sideways away from the cab's path for 0.7 s, wait, and walk back home by 4 s. Horses do not move but rear (body and head up) for 1.4 s. Pigeons use their own flight.

**Barks**: an excited dog (your cab standing or crawling within 12 m) barks (`audio/bark.ts`: two short filtered sawtooth "woofs", louder when closer), at most once per 3.5 s per dog and 0.7 s overall, through the sound-effects bus so mute applies.

## Quality and culling

Only animals within the radius of your cab (or the camera when you have none) are drawn, nearest first, up to a cap per species; everything drawn is animated.

| Profile   | Radius | Density | Dogs on leads                    | Caps (dog / pigeon / duck / cat / swan / horse / fox) |
| --------- | ------ | ------- | -------------------------------- | ----------------------------------------------------- |
| `desktop` | 120 m  | 14 %    | 36 / 150 / 40 / 16 / 12 / 12 / 6 |
| `phone`   | 90 m   | 10 %    | half                             |
| `low`     | 60 m   | 7 %     | a quarter                        |

Density scales the keep rates of every placement rule. Dogs on leads also stop at the crowd's own 100 m / 160 nearest spots.

## Hooks

- `play/match.ts`: builds `Fauna` after `CityView`, adds `fauna.root` to the scene, calls `fauna.update(time, ownCab, cameraPosition)` after `CityView.animate`, disposes it.
- `audio/sound.ts`: `Sound.play(voice)` runs a procedural voice on the effects bus.

`Fauna` loads `animals.glb` on its own; until it arrives (or if it fails, logged once) no animals are drawn.

## Related

- [[Art Direction]]
- [[Vehicles and Characters]]
- [[City and Landmarks]]
- [[Client]]
