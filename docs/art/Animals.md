---
title: Animals
tags:
  - art
  - client
  - rendering
---

# Animals

Ambient, cosmetic city wildlife: dogs on leads and dogs chasing balls, pigeon flocks that burst into flight, ducks and swans, squirrels, doorstep cats, foxes and the mounted Household Cavalry. Client only, placed deterministically from the city data (position hashes, never `Math.random`), so every player sees the same animals in the same places. Look follows [[Art Direction]]: chunky blocky toys, flat colours.

> [!info] Not gameplay
> The server knows nothing about these animals. Pigeons that the server sends as an item effect are a separate overlay in `WorldView` ([[Client#Dynamic world (`WorldView`)]]); the gulls are in `ambience.ts` ([[City and Landmarks#Sky, water and distance]]).

## Model

```sh
npm run art:animals
```

Runs `tools/art/animals.py` headless in Blender (outside the Claude Code sandbox) and writes `client/public/models/animals.glb` (≈ 63 KB). Turntables: `tools/art/turntable.py -- client/public/models <out-dir> animals:dog animals:horse …`.

Each animal is an empty root with one mesh per animated part; a part's origin is its pivot. Blender +X is the front, Z up, Y left, origin on the ground (water birds at the waterline).

| Root       | Triangles | Parts                                 | Notes                                                             |
| ---------- | --------- | ------------------------------------- | ----------------------------------------------------------------- |
| `dog`      | 328       | body, head, tail, 4 legs              | `coat` tinted per breed, `coat_dark` patches, red collar          |
| `cat`      | 268       | body, head, tail, 4 legs              | `coat` tinted per cat, green eyes                                 |
| `fox`      | 280       | body, head, tail, 4 legs              | orange, white chest and tail tip, black socks and ears            |
| `squirrel` | 248       | body, head, tail, 4 legs              | grey, big bushy tail; legs move as front and rear pairs (bound)   |
| `pigeon`   | 164       | body, head, wing_l, wing_r            | grey-blue, green neck, pink legs                                  |
| `duck`     | 184       | body, head, tail, wing_l, wing_r      | mallard drake; ducklings are the same model at 0.55 scale         |
| `swan`     | 128       | body, head (neck), wing_l, wing_r     | white, orange beak                                                |
| `horse`    | 396       | body (with rider), head, tail, 4 legs | black horse, rider in red tunic, silver helmet and cuirass, plume |
| `ball`     | 44        | body                                  | tennis-ball yellow                                                |

Budget: ≤ 400 triangles per root (the export flags anything over). Wings are modelled spread; the shader folds them.

## Rendering

`render/fauna/animalLayer.ts` bakes each root into one geometry with per-vertex `part` (body 0, legs 1–4, tail 5, head 6, wings 7–8), `pivot`, `tint` and colour, and draws every species as **one `InstancedMesh`** with two per-instance `vec4`s:

| Attribute | x          | y           | z          | w   |
| --------- | ---------- | ----------- | ---------- | --- |
| `motion`  | leg phase  | tail phase  | tail swing |
| `pose`    | head pitch | wing spread | sit (0..1) |

The vertex shader rotates each part about its pivot: legs swing in a diagonal trot (squirrels bound in pairs), the tail wags sideways, the head pitches (pecking, sniffing, tossing), wings fold down at 0 spread and flap at 1, and `sit` folds the rear legs while the instance matrix pitches the body up about the hips. `tint = 1` multiplies the instance colour, like the traffic and pedestrian tint shader.

**Draw calls**: 9 species layers + 1 contact-shadow layer + 1 `LineSegments` for leads = **11 at most**; animals cast no shadow-map shadows. Measured on London (desktop, headless Chrome): 31–67 animals drawn, **+5 to +6 calls** and +7k to +14k triangles per frame.

## Placement and behaviour

Pure modules: `fauna/placement.ts` (where), `fauna/flock.ts` and `fauna/behaviour.ts` (what they do), `fauna/budget.ts` (how many). `fauna/fauna.ts` wires them to three.js. All placement for London takes ≈ 55 ms once at match start.

| Animal          | Where                                                                                                                            | Behaviour                                                                                                                                                                                                              |
| --------------- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dogs on leads   | beside ~14 % of pavement pedestrians (the crowd's own `CrowdSpots`, read from `WorldView.crowd`, 1.1 m to the owner's left)      | cycle of sitting, sniffing about and standing with a wag; face the cab and wag hard while your cab stands or crawls (< 3 m/s) within 12 m; run along when the owner dodges; a lead from the owner's hand to the collar |
| Ball games      | parks ≥ 2500 m², one 13 m throw line inside the park                                                                             | ball arcs out, dog sprints after it, trots back with it in its mouth, waits, repeat                                                                                                                                    |
| Pigeons         | plazas (Trafalgar Square always three flocks of 12) and pavement flocks of 3–6 every ~140 m along major/minor/pedestrian streets | walk and peck; **burst into flight** when a cab is within 12 m at ≥ 3 m/s or within 3.5 m, circle 7–15 m out at 7–14 m for 8 s, then glide back down to their spots over 2.4 s if the cab has gone                     |
| Ducks and swans | inner edge of the Thames every ~55 m and lakes ≥ 1500 m² (St James's Park) every ~18 m, 3.5–6.5 m from the bank                  | paddle slow ellipses in water (mother + up to 3 ducklings, or 1–2 swans), bob, ducks dabble tail-up, wings stretch now and then                                                                                        |
| Squirrels       | 25 % of park trees                                                                                                               | forage around the tree, dart to the trunk, climb 2.4 m, perch, come down head first; a cab nearby sends them up the tree at once                                                                                       |
| Cats            | doorsteps: walking out from the kerb until the first wall, every ~50 m (20 %)                                                    | sit facing the street with a tail flick                                                                                                                                                                                |
| Foxes           | 4 % of quiet streets (minor/service) ≥ 60 m, 0.7 m outside the kerb                                                              | trot a loop up one pavement and back down the other, crossing the road only at the ends                                                                                                                                |
| Cavalry         | The Mall and Whitehall (longest chain of same-named major road pieces), left lane 1.6 m inside the kerb                          | a column of 4 (scaled by density, min 2) walks the road at 1.6 m/s, 5.5 m apart                                                                                                                                        |
| Sentries        | two mounted guards outside the `horse-guards` landmark, facing Whitehall                                                         | stand still, swish tails, toss heads                                                                                                                                                                                   |

**Reacting to cabs**: a cab within 7 m at ≥ 4 m/s, or heading at the animal at ≥ 6 m/s (within 1.3 s and 3 m of its path), startles it. Cats, foxes, ducks and swans run 3–5 m sideways away from the cab's path for 0.7 s, wait, and walk back home by 4 s. Horses do not move but rear (body and head up) for 1.4 s. Pigeons and squirrels use their own flight and climb.

**Barks**: an excited dog (your cab standing or crawling within 12 m) barks (`audio/bark.ts`: two short filtered sawtooth "woofs", louder when closer), at most once per 3.5 s per dog and 0.7 s overall, through the sound-effects bus so mute applies.

## Quality and culling

Only animals within the radius of your cab (or the camera when you have none) are drawn, nearest first, up to a cap per species; everything drawn is animated.

| Profile   | Radius | Density | Dogs on leads                             | Caps (dog / pigeon / duck / cat / squirrel / swan / horse / fox / ball) |
| --------- | ------ | ------- | ----------------------------------------- | ----------------------------------------------------------------------- |
| `desktop` | 120 m  | 14 %    | 36 / 150 / 40 / 16 / 16 / 12 / 12 / 6 / 6 |
| `phone`   | 90 m   | 10 %    | half                                      |
| `low`     | 60 m   | 7 %     | a quarter                                 |

Density scales the keep rates of every placement rule. Dogs on leads also stop at the crowd's own 100 m / 160 nearest spots.

## Hooks

- `play/match.ts`: builds `Fauna` after `CityView`, adds `fauna.root` to the scene, calls `fauna.update(time, ownCab, cameraPosition)` after `CityView.animate`, disposes it.
- `render/cityView.ts`: `trees` (scatter tree positions, for squirrels).
- `audio/sound.ts`: `Sound.play(voice)` runs a procedural voice on the effects bus.

`Fauna` loads `animals.glb` on its own; until it arrives (or if it fails, logged once) no animals are drawn.

## Related

- [[Art Direction]]
- [[Vehicles and Characters]]
- [[City and Landmarks]]
- [[Client]]
