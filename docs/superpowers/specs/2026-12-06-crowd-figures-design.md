---
title: Crowd figures — design
tags:
  - art
  - tools
date: 2026-12-06
---

# Crowd figures — design

Branch `art/tripo-bodies`. Approved by the user on 2026-12-06.

## Intent

Taxiworld targets Poki, which is played mostly on school PCs, Chromebooks and phones. Characters have to look good where players look closely and cost almost nothing where there are many of them. The download has to stay small.

## Decision

| Who                                     | How they are built                                                    |
| --------------------------------------- | --------------------------------------------------------------------- |
| Players (driver, rivals, editor, badge) | The layered kit and persona, unchanged: [[2026-12-06-persona-design]] |
| Crowd (pedestrians, customers)          | Six whole dressed figures, one mesh each, recoloured per person       |

## Goals

- Six pedestrian figures from Tripo, one per board: `ped_cap_man`, `ped_casual_man`, `ped_casual_woman`, `ped_glasses_man`, `ped_purple_hair_woman`, `ped_yellow_woman`.
- Each figure is a single skinned mesh with clothes, hair and glasses included: ≤ 600 tris near (C1) and ≤ 200 tris far (C2), both made by intake from the same Tripo model.
- Four colour zones per figure (skin, hair, top, bottom) that the game recolours per instance, so six models read as dozens of people with no extra download.
- Faces are painted in the texture. No face parts and no shape keys.
- One shared `crowd` texture atlas for the six figures.
- All six figures and their atlas together stay under 250 KB (_call_; an estimate from the 97 KB body with expressions).

## Non-goals

- Switching the game's crowd drawing to these figures. That is [[Low-Poly Fidelity Plan]] step 5.3 and waits on the phone test (2.3). `pedestrians.glb` stays in the game until then.
- Any change to the persona, its shop, its kit pieces or its renderer.
- Body parts or painted clothing for players. Considered and dropped.

## Anti-goals

- A crowd that needs one draw call per outfit.
- A second set of every garment for the crowd.

## Approaches

| Approach                                                          | What it is                                                                               | Trade-off                                                                                           |
| ----------------------------------------------------------------- | ---------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Painted parts for everyone                                        | Bodies cut into head, torso, hands, feet and three leg shapes; clothes are atlas patches | Cheapest to draw, but a full rework of the finished persona and flat outlines on jackets and skirts |
| Layered kit for players, painted parts for the crowd              | The crowd is assembled from parts with paint copied from the kit                         | Keeps the persona, but two ways of dressing a figure to maintain                                    |
| **Layered kit for players, whole figures for the crowd (chosen)** | Six dressed Tripo figures with colour zones, as older open-world games did               | Simplest path and smallest download; crowd variety is limited to six shapes times colours           |

## Design

- **Input.** A whole dressed figure from Tripo in the same pose as the bodies (arms out about 35°, legs apart), facing +X, named `ped_<name>.glb` in `tools/art/tripo/models/`.
- **Intake.** `npm run art:intake -- tools/art/tripo/models/ped_<name>.glb` normalises the figure to its height (1.75 m men, 1.68 m women), finds the body landmarks, decimates to the two budgets, bakes Tripo's colour into the figure's cell of the `crowd` atlas, rigs it to the 18-bone skeleton with the same weights as the bodies, and marks the colour zones.
- **Colour zones.** Stored the way today's pedestrians store their shirt zone ([[Vehicles and Characters]]: `bakeTinted`, a `tint` attribute), extended from one zone to four. The zone is neutral in the texture so the instance colour reads true. How a zone is found on a Tripo figure (by landmark region and by colour) is left to the builder.
- **Output.** Staged in `tools/art/source/crowd/` until 5.3 defines what the client reads (_call_, as animals are staged today). `art:check` covers the staged files through a `crowd figure` family in `budgets.json`.
- **Stand-in.** `intake_standin.py` gets a dressed pedestrian stand-in so the path is tested before the Tripo models arrive.

## Left to the builder

- How colour zones are detected and stored, within the existing tint mechanism.
- Atlas cell size per figure.
- Whether the far figure keeps the skeleton or is exported in frozen poses, in line with step 2.3.

## Docs to update

[[Tripo Queue]], [[Model Delivery]], [[Low-Poly Fidelity Plan]] (2.2, 5.3, 5.4), [[Vehicles and Characters]].

## Needed from the user

- Six dressed pedestrian images in the style and pose of the body images.
- A male body image with a thicker, raised mouth.
