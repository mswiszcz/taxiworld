---
title: Player persona — design
tags:
  - spec
  - characters
  - cosmetics
created: 2026-12-06
status: approved
---

# Player persona — design

Items marked _call_ were decided by Claude during brainstorming and can be overturned by the user.

## Intent

Replace the three fixed drivers (Ruby, Dex, Pearl) with one human model that every player customises into their own **persona**. The player should recognise themselves in the game: in the HUD badge in the top-left corner, in the lobby, and in an end-of-round shot where the cab drifts past the camera.

"Cheap" means cheap **for the renderer**, not cheap to produce. We spend the art effort; the frame budget on phones does not move.

Success: a player builds a persona in under a minute, sees that same person in all three places, and a shift on a phone runs no slower than it does today.

## Relation to the fidelity work

The character art and its renderer are already planned and partly built. This project does **not** redo them; it adds the player-facing customisation on top.

| Already decided or built                                                                                                                            | Where                                                                          |
| --------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------ |
| The kit: 2 bodies and 34 pieces, made with Tripo by the user                                                                                        | [[Tripo Queue#2. Character kit (36)]]                                          |
| Delivery and clean-up: `npm run art:intake`, budgets, one `character_kit` atlas, 18-bone rig, pieces drawn in one main colour so they can be tinted | [[Model Delivery]]                                                             |
| Faces are 3D parts (`eye_l/r`, `brow_l/r`, `mouth`) with expression shape keys, not decals                                                          | [[Model Delivery#Faces]], [[Low-Poly Fidelity Plan]] 2.4                       |
| Detail tiers: H0 hero ≤ 3.2k skinned, H1 rival ≤ 1.6k instanced morph poses, C1 and C2 for crowds                                                   | [[Low-Poly Fidelity Plan]] 2.2                                                 |
| Hero animation set (seated driving, fist, celebrate)                                                                                                | [[Low-Poly Fidelity Plan]] 2.5                                                 |
| Rival drivers leave the baked cab batch and become H1 instanced figures                                                                             | [[Low-Poly Fidelity Plan]] 5.7, [[Fidelity Gap - Vehicles and Characters]] T10 |

What this project adds: the persona data, the piece catalogue and unlocks, the editor, assembling a figure from a persona at each tier, selectable face features, the badge, and the removal of the driver roster.

## Goals

- A persona editor where the player sets: **gender** (body), **hair**, **eyes**, **mouth**, **nose**, **facial hair** (male body only, with its own colour from the hair palette), and **clothing** in every slot (hat, glasses, top, bottom, shoes, gloves).
- Some pieces are free; the rest are locked and bought with cabcoins through the existing shop and wallet.
- The persona is shown:
  - in the HUD badge (top-left),
  - in the lobby: the landing-screen 3D preview and the party room,
  - in the end-of-round drift shot (see [[#Parts and order]], part 5).
- Detail is drawn only when it can be seen. Face parts and small pieces are skipped whenever the figure is small on screen.
- The named drivers, their bios and their catchphrases are removed entirely.

## Non-goals

- Pedestrians and customers built from personas. They use the same kit through the fidelity plan, not through this project.
- Walking or free-roaming animation. The persona sits in the cab or stands in the lobby.
- Emotes.
- Free colour pickers. Colours come from fixed palettes (_call_).

## Anti-goals

- **The editor must not slow the way into the game.** The GDD promises land-and-drive in 5 seconds. A new player gets a ready-made random persona from free pieces and can press Drive without opening the editor (_call_).
- **No frame cost while driving.** Draw calls and skinned meshes must not grow with the number of players in the world.
- A persona that looks different in the badge, the lobby and the cab. All three come from the same data and the same kit.

## Constraints

- Rival cabs are drawn as instanced batches keyed by `car:driver:tier:look` (`WorldView.cabBatch`), with the driver baked in. Free-form personas would make one batch per player, so T10 (drivers out of the cab batch) is a prerequisite for showing rival personas.
- The server is authoritative. A client must not be able to wear a piece it does not own.
- `DriverId` is in the join and roster messages (`shared/src/protocol.ts`), the party store, local storage (`Loadout.driver`) and the `shifts.driver` column.
- The `outfit` cosmetic kind exists today (4 items, a jacket colour each) and players may own them.
- Guests have no stored cosmetics today, and shop purchases need an account.
- Models share a byte budget in `tools/art/budgets.json` (vehicles and characters ≤ 1.5 MB, about half used).

## Approaches

How the pieces get made. The user picked B.

| Approach                  | What it is                                                                                       | Trade-off                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| A. Scripted blocky kit    | Extend `tools/art/characters.py`; every piece is generated by a Blender script on a shared body. | Cheapest to make, always fits. Least detailed look.               |
| **B. Tripo kit (chosen)** | The 36 planned pieces from Tripo, cleaned by intake.                                             | Richest look, matches the boards. Slow and hand-heavy to produce. |
| C. Ready-made free pack   | Drop in a third-party modular character set.                                                     | Fastest, but the style does not match the cabs and city.          |

Why B: production effort is not the constraint, render cost is. Render cost is handled by the detail tiers, not by plainer art.

## Design

### What the player sees

**Editor** (_call_ on layout; opened from the landing screen where the driver picker is today):

```
┌──────────────────────────────┬─────────────────────────────┐
│                              │ Body  Hair  Face  Top       │
│      3D persona, standing    │ Bottom  Shoes  Extras       │
│      beside the cab,         ├─────────────────────────────┤
│      drag to turn            │ [piece] [piece] [piece]     │
│                              │ [piece] [🔒 250] [🔒 400]   │
│                              │ colour: ● ● ● ● ● ●         │
├──────────────────────────────┴─────────────────────────────┤
│  Randomise                                   Done          │
└────────────────────────────────────────────────────────────┘
```

- Tabs follow the slots. **Face** holds eyes, mouth and nose. **Hair** holds hair and, for the male body, facial hair. **Extras** holds hat, glasses and gloves.
- Colour palettes: skin tone, hair colour, beard colour (the hair palette), eye colour, and one colour per clothing piece (_call_; the kit is authored to be tinted).
- Locked pieces can be tried on in the preview. They show their price, and choosing one offers to buy it. A persona cannot be saved while wearing a piece the player does not own (_call_).
- In the lobby the persona **stands beside the cab**, so pants and shoes are visible (_call_). In the cab it is seated.
- The **party room** shows each member's persona badge next to their name (_call_).
- The **leaderboard** drops the driver name and shows name and car only (_call_).

### Face choices

The built pipeline gives each body one 3D face with expression keys. The user wants eyes, mouth and nose to be selectable.

Each choice is a **shape preset of the same face parts**, generated by intake as extra shape keys next to the expression keys (for example eye size, spacing and tilt; mouth width and fullness; nose length and width). A `nose` part is added to the body's face objects. Presets add to expressions, so a chosen face still cheers and winks. No extra Tripo models, no extra draw calls.

### Level of detail

Detail is chosen by **how large the figure is on screen**, which depends on distance and the camera's field of view (this is how "LOD FOV" is read here; _call_). The levels map onto the tiers already adopted.

| Where                                                                 | Tier        | What is drawn                                                                                                                                          |
| --------------------------------------------------------------------- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Editor, lobby, end-of-round shot, the render that makes the HUD badge | H0, full    | Every piece, face parts with presets and expressions                                                                                                   |
| The player's own cab during a shift                                   | H0, reduced | Body, hair, beard, hat, glasses, top, gloves. Face parts, bottom and shoes are not drawn                                                               |
| Rival cabs, near                                                      | H1          | Instanced figure showing at least body, skin tone, hair colour and top colour. More of the persona only if draw calls stay independent of player count |
| Rival cabs, far                                                       | none        | No driver                                                                                                                                              |

- The level switches on projected size, with a margin so it does not flicker at the boundary. Thresholds are tuned live from the cab, not from numbers.
- Face parts are separate from the head mesh at H0 so they can be left out without a second head model.
- The **HUD badge is a picture, not a live model** (_call_). It is rendered once from the full H0 level when the persona changes or the match starts.

### Data

- A persona is plain data in `shared/`: body, skin tone, hair and its colour, beard and its colour, eye, mouth and nose choice, eye colour, and one optional piece with a colour per clothing slot. It has a zod schema like the other client messages.
- A **piece catalogue** in `shared/src/persona.ts` lists every piece with its slot, name and price. Price 0 means free. Every piece fits both bodies (intake refits it, see [[#Decisions]]), except beards, which only the male body wears. At least one piece per required slot (top, bottom, shoes) is free. Face choices and palette colours are free (_call_).
- Ownership uses the existing `inventory` table and shop purchase path. The `outfit` cosmetic kind is removed; clothing pieces replace it.
- The four outfits players may own today map to the four matching tops (`top_blazer`, `top_tweed_jacket`, `top_hivis`, `top_oxford`), carried over by the migration (_call_). These four are not in the Tripo queue yet and need boards and models.
- The server validates a persona when it is saved and when a player joins. Any piece that does not exist or is not owned is dropped; a required slot then takes its default.
- **Accounts** store the persona on the server, next to equipped cosmetics. **Guests** keep it in local storage and may wear free pieces only; registering uploads it (_call_, following how cosmetics treat guests today).
- Protocol: `driver: DriverId` becomes `persona` in the join and roster messages. It is sent once per player, never in snapshots.
- `shifts.driver` and `DriverId`, `DRIVERS`, `DriverSpec` are deleted, with every use.

### Loading and budget

- Kit pieces load on demand: only the pieces worn by a figure that is actually drawn at H0, and the pieces of the editor tab that is open (_call_). The whole kit is never downloaded up front.
- The kit gets its own byte budget group in `budgets.json`, separate from the 1.5 MB vehicles-and-characters cap, because it is not part of the initial download (_call_).

### Poses

- Until the planned hero animation set exists, the seated and standing poses are bone rotations set in code on the 18-bone rig, and the fist pump is an arm rotation with the `fist_r` and `cheer` shape keys (_call_). The animation set replaces them later.

## Parts and order

1. **Kit delivery** (user and art pipeline, already in motion): Tripo bodies and pieces through intake. Added by this project: the four carried-over tops, the `nose` face part, and the face presets in intake.
2. **Persona data**: catalogue, schema, server validation, storage, migration, protocol change, removal of the driver roster.
3. **Renderer**: assemble a persona from the kit at each level, on-demand piece loading, the size-based level switch, the badge render, rival figures (with T10).
4. **Editor and shop**: the editor screen, locks and purchase, party-room badges, leaderboard change.
5. **End-of-round drift shot**: a new camera and car sequence. It does not exist today. It gets its own short design after parts 1 to 4, because it is a camera feature, not a character feature (_call_).

Parts 2 to 4 do not wait for the Tripo deliveries: `intake_standin.py` builds a simple stand-in for **every** catalogue piece, and those go through intake and ship as the kit. Each Tripo delivery then replaces one stand-in with `npm run art:intake` and no code change (_call_).

Docs to update with the work: [[Vehicles and Characters]], [[Tripo Queue]], [[Model Delivery]], [[Asset Backlog]], [[Low-Poly Fidelity Plan]], [[Protocol]], [[Game Rules]], [[Game Design Document#Cars and drivers]], [[Client]], [[Server]].

## Left to the builder

- Exact persona encoding on the wire.
- How the badge render is cached.
- Level thresholds, tuned by driving.
- How much of a persona the H1 rival shows beyond the minimum, within the draw-call rule.
- Prices of locked pieces, following the existing cosmetic price range.
- The size of the kit's byte budget.

## Decisions

The user approved the design on 2026-12-06 with the recommended answers and asked for implementation without a written plan.

1. **Eyes, mouth and nose** are shape presets of the one 3D face, generated by intake. Rejected: separately modelled variants (more art, expression keys for each) and flat decals (reverses the 3D-face decision).
2. **Every piece fits both bodies.** Intake refits a male-fitted piece to the female skeleton automatically; `--body female` stays as the hand-made override for a piece that looks wrong.
3. **Part 5 (end-of-round drift shot) is not part of this implementation.** It gets its own design.
