---
tags:
  - architecture
  - characters
  - cosmetics
  - client
  - server
aliases:
  - Player persona
---

# Persona

A persona is the human figure a player wears in the game. Each player builds one in the editor or takes a random one. It appears in the HUD badge, the landing preview, the party room and the cab they drive. The contract is `shared/src/persona.ts`. Design rationale is in [[2026-12-06-persona-design]].

## Data

`Persona` holds:

- `body`: `male` or `female`.
- Traits, each an index into a fixed palette or preset list: `skin` (8 tones), `hairColor` (10), `eyeColor` (6), `eyes` (6 presets), `mouth` (5), `nose` (5).
- `wear`: at most one piece per slot. Slots are `hair`, `hat`, `glasses`, `top`, `bottom`, `shoes`, `gloves` and `bag`. Each entry has a piece id and a colour index. Hair takes `hairColor`, so its colour index is always 0.

The first preset of each face feature is the modelled face. The others are shape keys named `<feature>_<preset>` on the body.

`PERSONA_PIECE_IDS` lists 38 pieces. Each piece has a slot, a name and a price. Price 0 means free. Non-zero prices run from 80 to 260 cabcoins.

Required slots are `top`, `bottom` and `shoes`. Each has at least one free piece.

## Wire string

`encodePersona` writes a fixed-length base-36 string of 24 characters:

| Part    | Characters | Meaning                                                                                                               |
| ------- | ---------- | --------------------------------------------------------------------------------------------------------------------- |
| Version | 1          | Always `1` (`PERSONA_VERSION`)                                                                                        |
| Body    | 1          | `m` or `f`                                                                                                            |
| Traits  | 6          | One digit per trait, in `TRAITS` order                                                                                |
| Slots   | 16         | Per slot, in `PERSONA_SLOTS` order: the piece's position in `SLOT_PIECES` plus one (0 = empty), then the colour index |

`personaSchema` checks the pattern and decodes the string. Its result is untrusted. Pass it through `sanitisePersona` before use.

Lists are append-only. Reordering a slot, a piece list or a palette changes the meaning of stored strings.

## Sanitising and ownership

`sanitisePersona(input, owned)` returns a persona the owner may wear:

- A piece that does not exist, sits in the wrong slot, or is neither free nor in `owned` is dropped.
- A dropped required slot takes the default piece for its body.
- A dropped optional slot stays empty.
- Out-of-range indices fall back to the default trait value.
- An unknown body becomes `male`.

`owned` is the set of piece ids in the player's inventory. Guests have an empty set, so they wear free pieces only.

`randomPersona` builds a persona from free pieces only. Bots, and a player with no saved persona, use it.

## Storage

| Owner   | Where                                                  | Notes                                                                                              |
| ------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Account | `personas` table (`server/migrations/010_persona.sql`) | One row per user. Written by `PUT /api/persona` after sanitising. Returned as `ShopState.persona`. |
| Guest   | Local storage, key `taxiworld.loadout`                 | Holds the persona with the car and body. Free pieces only.                                         |

Guests get a random free persona the first time they load the client. When an account's save fails, the local persona is kept and the loadout carries `personaUnsaved` until a later save succeeds.

Pieces are shop items. `ShopItemId` includes every `PersonaPieceId`. They are bought through `POST /api/shop/buy` and held in `inventory`, the same as other shop items. The buy route refuses free pieces. The equip route refuses persona pieces, because a piece is worn through the persona.

Migration 009 does three things:

- Owned outfits become the matching tops: `outfitNavyBlazer` gives `top_blazer`, `outfitTweedBrown` gives `top_tweed_jacket`, `outfitHiVis` gives `top_hivis` and `outfitOxfordRed` gives `top_oxford`.
- Equipped outfits are removed. An equipped outfit is not carried into a persona.
- `shifts.driver` is dropped.

## Join and sync

On `hello`, the server sanitises the sent persona against the player's owned pieces. It then stores the encoded result on the cab profile (`server/src/http/gameSocket.ts`). The sent persona is never trusted as is.

Clients send the persona as a string in `hello`. The server returns it in the roster (`RosterEntry.persona`) and in party member views. It is sent once per player. Snapshots do not carry it.

On the client, `PersonaSync` (`client/src/game/personaSync.ts`) keeps the local copy and the account copy in step. The local copy changes at once and is what the game joins with. Saves run one at a time. Only the newest request waits. A response is applied only when no newer persona was chosen meanwhile.

Client rules, as they stand:

- After a persona is saved in a session, a later shop response never replaces it.
- Signing in to an existing account replaces a guest's persona and shows a notice.
- Without an account, the stored persona holds free pieces only.
- A failed model load is retried on the next request.

## Shop and editor

The editor (`client/src/game/personaEditor.ts`, `client/src/ui/personaEditor.ts`) has tabs for body, hair, face, top, bottom, shoes and extras. Face holds eyes, mouth and nose. Extras holds hat, glasses, gloves and bag. Colours come from fixed palettes. Locked pieces show their price and can be tried on in the preview. Choosing one offers a purchase.

`lockedPieces` lists the pieces a persona wears that the owner does not own.

## How the client draws it

The renderer is in `client/src/render/persona/`.

### Kit files

`kit.ts` loads the files a figure needs:

- Body: `body_base_male` or `body_base_female`.
- Piece: `<piece>.glb` for male, `<piece>_f.glb` for female.
- Atlas: `textures/character_kit-{1024,512,256}.ktx2`, one shared texture.

One material exists per (material kind, colour). Figures share it. A failed load logs one warning per file. The next request tries again.

### Piece tint

A piece file may hold two materials, loaded as two meshes on the same skeleton:

- `tint`: the main area. The player's slot colour multiplies the atlas, whose texels there are a neutral light grey.
- `detail`: trim that keeps its own colours (an undershirt, buttons, soles). It never takes the slot colour and renders white × atlas.

`pieceMaterialTint` (`kit.ts`) holds this rule. Every piece material that is not `detail` takes the slot colour, so a file with one material under any other name is tinted as before. Body materials do not go through this rule.

On figures, multiply tinting darkens: an atlas grey of 0.8 (sRGB) turns hair `#6b4423` into `#54341a` and cloth `#f4f1ea` into `#c3c1bb` before lighting. Rival layers draw without the atlas, so their colours stay the palette value.

### Figure and pose

`PersonaFigure` (`figure.ts`) assembles one persona on the 18-bone rig from `pose.ts`. Every skinned mesh of a piece file is bound to the body skeleton and gets its material by the piece tint rule; a mesh whose bones the body lacks is skipped. The rig is posed in code. The seated pose solves the arms to the steering wheel with a two-bone solve. The hips sink below the seat so the tallest hair and hats stay under the roof. `look(target, amount)` turns the head toward a world point for the shift-end driver shot: the yaw, capped by `headYaw`, is shared 40/60 between the `neck` and `head` bones about the rig's up axis and survives the fist pump; `lookAhead` restores the rest pose. Garage, editor and rival figures never call it.

### Detail levels

`selectDetail` (`detail.ts`) picks a level from the figure's projected height in pixels:

| Level   | Starts at   | What is drawn                                                    |
| ------- | ----------- | ---------------------------------------------------------------- |
| `full`  | 220 px      | Every piece and every face part with its presets and expressions |
| `cab`   | 60 px       | No face parts, no bottom, no shoes, no bag                       |
| `rival` | 14 px       | Rival figures only: hair, hat and top, as instanced layers       |
| `none`  | below 14 px | Nothing                                                          |

A level holds until the figure falls 10 % below its own threshold, so it does not flicker at a boundary.

The own cab's driver never drops below `cab`. `cabFigureDetail` keeps it at `full` or `cab`.

### Rivals

`RivalDrivers` (`rivals.ts`) draws other players' drivers as pre-posed instanced figures. It makes one instanced layer per model file it has seen, with per-instance colour. A piece file with a `detail` material gets a second layer without per-instance colour, so its trim stays white. The draw calls therefore depend on the catalogue, not on the number of players. Each rival gets its persona's tints.

Rival cabs are not baked with a driver. The cab batch key is `car:tier:look`.

### Badge

`personaBadge` (`badge.ts`) renders a transparent PNG of the persona at `full` detail, head and shoulders, through one shared small renderer. `BadgeQueue` renders one at a time and caches each result by persona and size. A failed render is not cached. The renderer gives up its WebGL context when the queue drains.

The landing card renders the badge at 128 px. The HUD shows the badge picture, not a live figure.

### Editor stage

`PersonaStage` (`stage.ts`) shows one persona standing at `full` detail on its own canvas. Drag or the arrow keys turn it. It idles round slowly unless reduced motion is asked for. `dispose` gives back the WebGL context.

## Art pipeline

Source models are made by Tripo and cleaned by intake. Run from the repo root:

- `npm run art:intake -- <file>.glb` delivers one body or piece. The asset name is the file name and must be in `QUEUE` in `tools/art/intake_core.py`.
- `npm run art:kit:standin` builds a stand-in for every body and piece with `tools/art/intake_standin.py`. It runs each through intake, then `art:check`. Every stand-in female piece is removed and refit first. The kit replaces deliveries too.
- `npm run art:intake:dryrun` runs the intake checks on fixtures. It confirms a hand-fitted `top_tshirt_f.glb` is kept.

Intake for a body (`intake.py`):

- Scales to 1.75 m (male) or 1.68 m (female) and checks facing.
- Fits an 18-bone armature from the mesh and writes rigid segment weights.
- Writes expression and eye and mouth preset shape keys for the face parts `eye_l`, `eye_r`, `brow_l`, `brow_r` and `mouth`. Writes nose presets when the file has the optional `nose` part.
- Writes hand shapes `fist`, `thumbs_up` and `point` for each hand.
- Writes every shape key at value 0.

Intake for a piece:

- Checks the piece against the body it was fitted on. Each region has a z range and a width range, measured from the body. A hat or hair piece must sit in the head region. A top may be at most 1.6 times the hand reach plus 0.1 of the body height wide.
- Samples 60,000 surface points, spread by area, for the fit check. A raw mesh above 60,000 triangles is collapsed to 60,000 before the bake. The raw mesh is kept for the sampling.
- Weights each vertex from the nearest point of the body surface, sampled to about 6,000 points. Face parts follow the head alone. Each piece kind uses only the bones listed for it.
- Writes `<name>_f.glb` automatically for a male piece. It is the same piece refit to the female skeleton.
- A female file carries `asset.extras.fit`: `auto` when intake wrote it, `hand` for a `--body female` delivery. A file without the marker counts as `hand`. A male delivery overwrites only an `auto` file.

## Budgets

`tools/art/budgets.json` has a `character kit` group: the nine character families (body, hair, hat, glasses, top, bottom, shoes, gloves, bag). Its `maxBytes` is 1,660,000. It is marked `onDemand`. Vehicles and characters have their own group.

## Known limits

- Stand-ins ship for every piece until the Tripo deliveries replace them. The four tops `top_blazer`, `top_tweed_jacket`, `top_hivis` and `top_oxford` still need boards and models. See [[Tripo Queue]].
- Frame time against `main` is not measured: the headless browser renders in software.
- Tall hair and hats reach into the cab's headliner when seated. From the chase camera the seat back hides most of the driver.
- Party records in Redis written before the persona deploy have no persona for up to 10 minutes.
- Rival figures show hair, hat and top only.
- The end-of-round drift shot is not built. It has its own design.

## Related

- [[Protocol]] for the `hello`, roster and party message shapes.
- [[Server]] for the `personas` table and the shop routes.
- [[Client]] for the render pipeline around the figure.
- [[Vehicles and Characters]] for the rest of the character art.
- [[Model Delivery]] for the delivery checklist.
- [[Cab Customisation]] for the cab's own cosmetics.
