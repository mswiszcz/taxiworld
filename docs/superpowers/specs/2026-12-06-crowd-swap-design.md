---
title: Crowd swap — design
tags:
  - art
  - client
date: 2026-12-06
---

# Crowd swap — design

Branch `feat/crowd-figures`. Requested by the user on 2026-12-06, ahead of the phone test ([[Low-Poly Fidelity Plan]] 2.3).

## Intent

The six whole crowd figures of [[2026-12-06-crowd-figures-design]] are staged but the game still draws the old box pedestrians from `pedestrians.glb`. The user wants to see the new figures in the game now.

## Goals

- Every place that draws a pedestrian draws one of the six new figures: pavement crowd (near and far), waiting customers, the seated passenger in a cab, and event crowds.
- Each person gets four colours (skin, hair, top, bottom) from small palettes, picked from the member's existing `look` number, so six figures read as many people. Customers keep their fare colour on the top.
- `pedestrians.glb`, its builder code and the old pedestrian budget are deleted. Nothing draws the old figures.
- The phone profile's frame time and draw calls on a busy London street are measured before and after on the remote box and reported.

## Non-goals

- Instanced morph poses, vertex animation textures and the `crowd` block in `QualityProfile` (the rest of plan step 5.3). They still wait on the phone test.
- New crowd behaviour, density or moods.
- Fixing the staged figures' known art flaws (rough far heads, slivers under the skirt).

## Anti-goals

- A second way of animating people. The crowd keeps today's motion and today's instancing.
- More draw calls per person than today plus one.

## Approaches

| Approach                                     | What it is                                                                                               | Trade-off                                                                                         |
| -------------------------------------------- | -------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| **Rigid parts cut by skin weights (chosen)** | At load, each near figure is cut into body, two arms and two legs by its bone weights and drawn as today | Uses the path already proven on phones; shoulders and hips show a seam when a limb swings, as now |
| Instanced morph poses                        | One mesh per figure with baked poses, as plan 5.3 describes                                              | Cleaner joints and fewer draws, but untested on phones; this is what 2.3 exists to decide         |
| Vertex colours instead of the texture        | Bake the atlas into per-vertex colour and reuse `tintMaterial` unchanged                                 | No texture download, but at 600 triangles faces and garment edges turn into blotches              |

## Design

- **Files.** Intake writes crowd figures and the `crowd` atlas to `client/public/models/` (the staging folder `tools/art/source/crowd/` goes away). The atlas ships at 512 px in the same format and through the same loader as the character kit atlas. `art:check` budgets move with the files.
- **Loading.** The twelve figure files join the model library. Intake's quantised export loads with the stock `GLTFLoader`.
- **Parts.** `models/people.ts` cuts a near figure by each triangle's dominant bone: arm bones make `armLeft` / `armRight`, leg bones make `legLeft` / `legRight`, the rest is the body. Pivots are the shoulder and hip joints read from the skeleton. The far file is drawn whole and still. `splitLegs` and the mirrored leg go.
- **Colour.** One textured material for the crowd. Each vertex carries its zone (from the material name: `skin`, `hair`, `top`, `bottom`, `detail`); each instance carries its four zone colours; the shader multiplies the texel by the instance's colour for that zone and leaves `detail` alone. How the four colours travel per instance is left to the builder.
- **Height.** Figures are 1.75 m and 1.68 m instead of 2.06 m. Passenger seat constants, customer marker height and any other constant tied to the old height are corrected.
- **Other users.** `passengers.ts` and `eventDressing.ts` take their figure from the same source, with the same colour rule.

## Left to the builder

- Per-instance storage of the four colours.
- The skin, hair and bottom palettes (tops keep `SHIRT_HEX`).
- Whether a skirt weighted to the legs needs to stay on the body, judged from a capture.

## Docs to update

[[Vehicles and Characters]], [[Model Delivery]], [[Low-Poly Fidelity Plan]] (5.3), [[Client]], [[Tripo Queue]].
