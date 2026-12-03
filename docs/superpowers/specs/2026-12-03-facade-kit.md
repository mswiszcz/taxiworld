---
title: Facade kit pilot
tags:
  - spec
  - art
  - client
date: 2026-12-03
---

# Facade kit pilot

Real 3D window, door and shopfront pieces on building walls near the camera, modelled in Blender, replacing the painted facade bays up close. Chosen by the user over rooftop-only add-ons and a Blender-rendered texture atlas.

## Scope

- Styles: `townhouse`, `brick`, `stucco` (the sash and arched atlas rows). Civic, office, glass and gothic keep paint.
- Profiles: desktop only. Phone and low draw no kit (radius 0).
- Walls: street-facing, not party, not cut. Basement storeys (plinth rows) keep paint.
- Out of scope: cornices (already geometry), awnings (already geometry), roof detail, other cities' styles.

## Contract: `client/public/models/facade_kit.glb`

Built by `tools/art/facade_kit.py` (citykit conventions: metres, Blender X out of the wall, Z up; one joined, flat-shaded mesh per root, colour from materials only, glow by emission).

| Root                | Bay (width × height) | Notes                                                                                   |
| ------------------- | -------------------- | --------------------------------------------------------------------------------------- |
| `kit_window`        | 4 × 3.5              | sash window: frame, sill, lintel, glazing bars, recessed dark glass                      |
| `kit_window_arched` | 4 × 3.5              | as above with an arched head                                                             |
| `kit_door`          | 4 × 4.2              | front door with steps, fanlight and surround, for walls without a shop                   |
| `kit_shopfront`     | 4 × 4.2              | shop window, frame, stall riser, door; no sign board                                     |
| `kit_sign`          | 4 × 4.2              | the shop's sign board only, painted white: the client tints it with the building's sign colour |

- Origin: bottom centre of the bay, on the wall plane (x = 0). Pieces stand out of the wall by at most 0.3 m (x ≤ 0.3) and sink into it by at most 0.05 m.
- Width along Blender Y from −2 to +2. The client stretches each piece to the wall's real bay width (the wall length divided by its whole bay count, `wallSpan`), so nothing may rely on a 4 m width.
- Budget: ≤ 150 triangles per root (`kit_sign` ≤ 20). Thousands are drawn at once.

## Placement (client)

`facadeSlots` runs in the building pass of `cityGeometry.ts`, where walls, facade start, body height, shopfronts and style are known. For every qualifying wall it emits one slot per bay and storey, on the same grid the facade shader paints:

- bays: `n = round(length / 4)` (at least 1), width `length / n`, centred along the wall;
- ground row (shop buildings, walls that keep their shopfront): `kit_shopfront` + `kit_sign` per bay, height 4.2 m from the facade start;
- ground row on walls without a shop: `kit_door` in the middle bay, windows in the others (the painted rows start at the facade start there);
- upper storeys every 3.5 m up to the body top minus the 0.6 m parapet band: `kit_window`, or `kit_window_arched` where the style's window row is the arched one.

A slot is `{ kind, x, y, z, heading, width }` in world terms (y north, z up as in the game's convention), plus the sign colour for `kit_sign`.

## Drawing

One `BatchedMesh` (as `StreetLife`), geometry baked with `bakeSingle`, instances scaled along the wall by `width / 4`. Instances further than the facade radius (desktop 140 m) are hidden, rechecked every 8 m of camera travel. `kit_sign` instances take `setColorAt` with the building's sign colour. Beyond the radius the painted bays remain, aligned to the same grid, so the swap is a change of relief, not of layout.

## Measure before rollout

On London desktop, headless Chrome: a Strand / Trafalgar street view, with and without the kit: triangles, draw calls, frame time (`renderer.info`). Record the numbers in [[City and Landmarks#Quality]]. Roll out to more styles or phone only if the cost is acceptable.

## Docs

- [[City and Landmarks]]: facade kit section (contract, placement, radius, numbers).
- [[Tripo Reference Boards]]: Blender-or-Tripo line.
