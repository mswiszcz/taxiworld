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

A persona is the human figure a player wears in the game. Each player builds one in the editor or takes a random one. It appears in the HUD badge, the showroom preview, the party room and the cab they drive. The contract is `shared/src/persona.ts`. Design rationale is in [[2026-12-06-persona-design]].

## Data

`Persona` holds:

- `body`: `male` or `female`.
- Traits, each an index into a fixed palette or preset list: `skin` (8 tones), `hairColor` (10), `beardColor` (10, the same `HAIR_COLORS` palette), `eyeColor` (6), `eyes` (6 presets), `mouth` (5), `nose` (5).
- `wear`: at most one item per slot. Slots are `hair`, `beard`, `hat`, `glasses`, `top`, `bottom`, `shoes` and `gloves`. Each entry is a `PersonaItemId`.

Only the `male` body wears the `beard` slot (`bodyWears`). Every other slot fits both bodies.

The first preset of each face feature is the modelled face. The others are shape keys named `<feature>_<preset>` on the body.

### Pieces and items

A **piece** is a garment or a hair style. `PERSONA_PIECE_IDS` lists 43 of them. Most pieces are their own model file. The five jackets (`top_blazer`, `top_bomber`, `top_crop_jacket`, `top_tweed_jacket`, `top_oxford`) share one model, `top_jacket`, and differ by a painted **skin**:

- `pieceModel(piece)` gives the model file: `top_jacket` for a jacket, the piece id otherwise.
- `pieceSkin(piece)` gives the jacket's row in the skin sheet, `undefined` for every other piece.

Both read `shared/src/skins.json`, which the art tools read too ([[Model Delivery#Painted skins]]). The piece ids, the items and the wire string did not change when the jackets became skins.

An **item** is what the shop sells and the player wears: one piece in one fixed colour, with its own name, price and ownership. The player never picks a clothing colour; a Blue Cap and a Red Cap are two items. `PERSONA_ITEMS` holds 107 items, built from the row list `ITEM_ROWS`:

| Field   | Hair or beard item                                   | Every other item                        |
| ------- | ---------------------------------------------------- | --------------------------------------- |
| `id`    | the piece id (`hair_curly`, `beard_full`)            | `<piece>_<variant>` (`top_blazer_gold`) |
| `piece` | the piece                                            | the piece                               |
| `slot`  | `hair` or `beard`                                    | the piece's slot                        |
| `name`  | `Curly`, `Full Beard`                                | `Gold Blazer`                           |
| `color` | `null`: hair takes `hairColor`, a beard `beardColor` | `#rrggbb`, fixed                        |
| `price` | cabcoins, 0 = free                                   | cabcoins, 0 = free                      |

The seven beards are `beard_moustache`, `beard_goatee`, `beard_chin`, `beard_short`, `beard_full`, `beard_long` and `beard_braid`. All are free.

`PersonaItemId` is a literal union derived from the rows' types (`RowId` in `persona.ts`), so a misspelt item id fails the type check. `SLOT_ITEMS` lists each slot's items and `PIECE_ITEMS` each piece's items, both in row order.

Hair colour, beard colour, skin and eye colour stay free traits.

Required slots are `top`, `bottom` and `shoes`. Each has free items. The defaults are `hair_neat`, `top_tshirt_blue`, `bottom_jeans_blue` and `shoes_sneakers_white` for `male`, and `hair_bob`, `top_tshirt_red`, `bottom_jeans_blue` and `shoes_sneakers_white` for `female`.

## Wire string

`encodePersona` writes a fixed-length base-36 string of 25 characters:

| Part    | Characters | Meaning                                                                                                                       |
| ------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Version | 1          | Always `3` (`PERSONA_VERSION`)                                                                                                |
| Body    | 1          | `m` or `f`                                                                                                                    |
| Traits  | 7          | One digit per trait, in `TRAITS` order                                                                                        |
| Slots   | 16         | Per slot, in `PERSONA_SLOTS` order, one two-digit base-36 number: the item's position in `SLOT_ITEMS` plus one (`00` = empty) |

A slot holds at most 1,295 items; `persona.ts` throws at load past that. A position past the end of the slot's list decodes as an empty slot. So does a beard on a `female` string.

`personaSchema` checks the pattern and decodes the string. Its result is untrusted. Pass it through `sanitisePersona` before use. A string of an earlier version (version 2 had no beard and a bag slot) does not match the pattern, and no reader for it exists. Where it ends up:

| Path                                                | Result                                                                                                           |
| --------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `hello` (`helloSchema` in `shared/src/protocol.ts`) | The persona field falls back to `defaultPersona("male")` for any value that does not parse, so the player joins. |
| `PUT /api/persona`                                  | Answers 400; the stored persona is unchanged.                                                                    |
| Account copy in `ShopState.persona`                 | `PersonaSync` ignores it and saves the local copy. Migration 013 empties the table anyway.                       |
| Local storage (`loadLoadout`)                       | Replaced by a random free persona and saved.                                                                     |
| Drawing (`parsedPersona`)                           | Draws `defaultPersona("male")`.                                                                                  |

The string is positional. Adding an item after the other rows of its slot keeps every stored string valid. Any other change to the slots, the traits, a palette or the order of a slot's items changes the meaning of stored strings: bump `PERSONA_VERSION` and reset the stored personas in a migration, as 011 and 013 do.

## Sanitising and ownership

`sanitisePersona(input, owned)` returns a persona the owner may wear:

- An item that does not exist, sits in the wrong slot, or is neither free nor in `owned` is dropped.
- A beard on a `female` body is dropped. `beardColor` is kept, so it survives a change of body.
- A dropped required slot takes the default item for its body.
- A dropped optional slot stays empty.
- Out-of-range indices fall back to the default trait value.
- An unknown body becomes `male`.

`owned` is the set of item ids in the player's inventory (`ownsItem`). Owning one item never covers its siblings: owning `top_blazer_navy` does not allow `top_blazer_gold`. Guests own and buy items under their guest id, the same as accounts. A new guest owns none, so it wears free items only.

`randomPersona` builds a persona from free items only. Hair is always worn; each other optional slot with a free item is filled three times in ten. Only a `male` body can get a beard, and it takes the hair colour. Bots, and a player with no saved persona, use it.

## Storage

| Owner   | Where                                                  | Notes                                                                                              |
| ------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Account | `personas` table (`server/migrations/010_persona.sql`) | One row per user. Written by `PUT /api/persona` after sanitising. Returned as `ShopState.persona`. |
| Guest   | Local storage, key `taxiworld.loadout`                 | Holds the persona with the car and body. Free items only.                                          |

Guests get a random free persona the first time they load the client. When an account's save fails, the local persona is kept and the loadout carries `personaUnsaved` until a later save succeeds.

Persona items are shop items. `ShopItemId` includes every `PersonaItemId`; a bare piece id other than a hair id is not a shop item. Items are bought through `POST /api/shop/buy` and held in `inventory`, the same as other shop items. The buy route refuses free items ("That item is free."). The equip route refuses persona items, because an item is worn through the persona.

Migration 010 does three things:

- Owned outfits become the matching tops: `outfitNavyBlazer` gives `top_blazer`, `outfitTweedBrown` gives `top_tweed_jacket`, `outfitHiVis` gives `top_hivis` and `outfitOxfordRed` gives `top_oxford`.
- Equipped outfits are removed. An equipped outfit is not carried into a persona.
- `shifts.driver` is dropped.

Migration 011 (`server/migrations/011_persona_items.sql`) moves to items:

- Each owned non-hair piece id becomes the id of that piece's first item, keeping its `acquired_at`: `top_blazer` gives `top_blazer_navy`, `top_hoodie` gives `top_hoodie_purple`, and so on (the mapping is written out in the file). Hair ids are already item ids and stay.
- A player who already owns that first item keeps the existing row; the piece row is not copied (`ON CONFLICT DO NOTHING`).
- The piece rows are then deleted.
- Every row of `personas` is deleted, which is the state the code reads as "no persona" (`ShopState.persona` is `null`). The next save from the client writes a version-2 string.

Migration 013 (`server/migrations/013_persona_beards.sql`) goes with version 3:

- The six bag items are deleted from `inventory`. The coins spent on them are not refunded.
- Every row of `personas` is deleted again. The next save from the client writes a version-3 string.

## Join and sync

On `hello`, the server sanitises the sent persona against the player's owned items. It then stores the encoded result on the cab profile (`server/src/http/gameSocket.ts`). The sent persona is never trusted as is.

Clients send the persona as a string in `hello`. The server returns it in the roster (`RosterEntry.persona`) and in party member views. It is sent once per player. Snapshots do not carry it.

On the client, `PersonaSync` (`client/src/game/personaSync.ts`) keeps the local copy and the account copy in step. The local copy changes at once and is what the game joins with. Saves run one at a time. Only the newest request waits. A response is applied only when no newer persona was chosen meanwhile.

Client rules, as they stand:

- After a persona is saved in a session, a later shop response never replaces it.
- Signing in to an existing account replaces a guest's persona and shows a notice.
- Without an account, the stored persona holds free items only.
- A failed model load is retried on the next request.

## Shop and editor

The editor (`client/src/game/personaEditor.ts`, `client/src/ui/personaEditor.ts`) has tabs for body, hair, face, top, bottom, shoes and extras. Hair holds hair and, on the `male` body only, the beard (`tabSlots`). Face holds eyes, mouth and nose. Extras holds hat, glasses and gloves.

Each slot lists one tile per item (`slotItems`): the item's name, a dot in its colour (none for hair and beards), and a lock with the price when it is not owned. Hair has a hair colour row under it. The beard has its own row of the same colours, shown only while a beard is worn (`colourTrait`). Skin tone and eye colour sit on the body and face tabs. Choosing the `female` body takes the beard off (`setBody`). There is no clothing colour row. Locked items can be tried on in the preview. Done stays disabled while one is worn; the footer names them and offers one buy button per item. A guest can buy and save pieces the same way; the footer also carries the register invitation.

`lockedItems` lists the items a persona wears that the owner does not own.

## How the client draws it

The renderer is in `client/src/render/persona/`.

### Kit files

`kit.ts` loads the files a figure needs:

- Body: `body_base_male` or `body_base_female`.
- Piece: `<model>.glb` for male, `<model>_f.glb` for female (`pieceFile`). The model is `pieceModel(PERSONA_ITEMS[item].piece)`, so sibling items share one file and all five jackets share `top_jacket.glb`. A beard has the male file only (`beard_full.glb`); no female persona wears one.
- Atlas: `textures/character_kit-{1024,512,256}.ktx2`, one shared texture.
- Skin sheet: `textures/character_jackets-{1024,512,256}.ktx2`, loaded the first time a figure wears a jacket. It holds one row per jacket, the front view on the left half and the back view on the right.

One material exists per (material kind, colour, skin, second colour). Figures share it. A jacket's material maps one row of the sheet: `skinRow` clones the sheet texture (the clone shares the image) with `repeat` (1, 1/6) and `offset` (0, row/6), and the jacket model's UVs span that row. One row texture exists per jacket, shared by its colours. A jacket's material is also patched to read the sheet as a skin (`tintTwice` in `skinTint.ts`, an `onBeforeCompile` hook that replaces the `map_fragment` chunk and adds one uniform): a texel's red channel is the shade and its green channel the share of the second colour, and the fragment draws shade × mix(the item's colour, its second colour, share). Every other textured material maps the kit atlas. A failed load logs one warning per file. The next request tries again.

### Piece tint

A piece file may hold two materials, loaded as two meshes on the same skeleton:

- `tint`: the main area. The item's colour multiplies the atlas, whose texels there are a neutral light grey.
- `detail`: trim that keeps its own colours (an undershirt, buttons, soles). It never takes the item colour and renders white × atlas.

A jacket has only the `tint` part: its skin is a painting of shades (cloth, seams, ribbing, lapels) drawn in the item's colour, so its trims are darker shades of that colour.

An item can carry a **second colour** (`PersonaItem.second`, the sixth entry of its row in `ITEM_ROWS`): catalogue data, not chosen by the player. The areas a skin marks for it take that colour in place of the first. The three varsity items have one (cream sleeves on red and navy, pale gold on green). An item without one draws the marked areas in its main colour, so a skin's marks show only on items that name a second colour.

`itemTint` (`kit.ts`) gives the item's `color`, or `HAIR_COLORS[persona.hairColor]` for a hair item and `HAIR_COLORS[persona.beardColor]` for a beard. `pieceMaterialTint` applies it: every piece material that is not `detail` takes the item's tint, so a file with one material under any other name (`hair`, `beard`) is tinted whole. Body materials do not go through this rule.

On figures, multiply tinting darkens: an atlas grey of 0.8 (sRGB) turns hair `#6b4423` into `#54341a` and cloth `#f4f1ea` into `#c3c1bb` before lighting. There is no brightness compensation. Rival layers draw without the atlas, so their colours stay the item value.

### Figure and pose

`PersonaFigure` (`figure.ts`) assembles one persona on the 18-bone rig from `pose.ts`. Every skinned mesh of a piece file is bound to the body skeleton and gets its material by the piece tint rule for the worn item; a mesh whose bones the body lacks is skipped. The seated pose is solved in code: it solves the arms to the steering wheel with a two-bone solve. The hips sink below the seat so the tallest hair and hats stay under the roof. The idle pose (garage, landing preview, badge portraits) plays one crowd clip from `crowd_anims.glb`, loaded through the kit and fitted to the figure by `crowdRig` (`fitFigure`, `poseFrame`): `pickIdleClip` in `pose.ts` chooses at random with weights — Breathing Idle (`idle_a`) 50%, Sitting Idle On the floor (`floor_idle`) 25%, Sitting Pose On the floor (`floor_pose`) 25% ([[Model Delivery#Crowd clips]]). `PersonaFigure` interpolates between keys, loops the looping clips and holds the floor pose still; the clip's pelvis place puts the sitting figures on the floor. When the clips fail to load the figure rests in the kit's rest pose. `look(target, amount)` turns the head toward a world point for the shift-end driver shot: the yaw, capped by `headYaw`, is shared 40/60 between the `neck` and `head` bones about the rig's up axis and survives the fist pump; `lookAhead` restores the rest pose. Garage, editor and rival figures never call it.

### Detail levels

`selectDetail` (`detail.ts`) picks a level from the figure's projected height in pixels:

| Level   | Starts at   | What is drawn                                                    |
| ------- | ----------- | ---------------------------------------------------------------- |
| `full`  | 220 px      | Every piece and every face part with its presets and expressions |
| `cab`   | 60 px       | No face parts, no bottom, no shoes. The beard is drawn           |
| `rival` | 14 px       | Rival figures only: hair, hat and top, as instanced layers       |
| `none`  | below 14 px | Nothing                                                          |

A level holds until the figure falls 10 % below its own threshold, so it does not flicker at a boundary.

The own cab's driver never drops below `cab`. `cabFigureDetail` keeps it at `full` or `cab`.

### Rivals

`RivalDrivers` (`rivals.ts`) draws other players' drivers as pre-posed instanced figures. It makes one instanced layer per model file it has seen, with per-instance colour. The five jackets are one file, so they share one layer per body and show as the plain jacket in the item's colour, without the skin or the second colour. That is by decision: paintings on other drivers are for a future lobby, not for the game in play. A piece file with a `detail` material gets a second layer without per-instance colour, so its trim stays white. The draw calls therefore depend on the catalogue, not on the number of players. Each rival gets its items' tints.

Rival cabs are not baked with a driver. The cab batch key is `car:tier:look`.

### Badge

`personaBadge` (`badge.ts`) renders a transparent PNG of the persona at `full` detail, head and shoulders, through one shared small renderer. `BadgeQueue` renders one at a time and caches each result by persona and size. A failed render is not cached. The renderer gives up its WebGL context when the queue drains.

The home card renders the badge at 128 px. The HUD shows the badge picture, not a live figure.

### Editor stage

`PersonaStage` (`stage.ts`) shows one persona idling at `full` detail on its own canvas. Drag or the arrow keys turn it. It idles round slowly unless reduced motion is asked for. `dispose` gives back the WebGL context.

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

`tools/art/budgets.json` has a `character kit` group: the nine character families (body, hair, beard, hat, glasses, top, bottom, shoes, gloves). Its `maxBytes` is 1,720,000, counted over the model files; the kit atlas and the skin sheet are textures and fall under the texture rules. It is marked `onDemand`. Vehicles and characters have their own group.

## Known limits

- Every body and piece is a Tripo delivery; no stand-in ships. The blazer, the tweed jacket and the varsity (`top_oxford`) are skins of `top_jacket`, as are the bomber and the crop jacket. `top_hivis` is its own Tripo model. See [[Tripo Queue]].
- All jackets have one cut: waist length with a low band collar. A blazer's lapels and a tweed jacket's length are painted, not modelled.
- A jacket skin is a shade times a mix of two colours. It has no third colour and nothing lighter than the item's colours.
- Frame time against `main` is not measured: the headless browser renders in software.
- Tall hair and hats reach into the cab's headliner when seated. From the chase camera the seat back hides most of the driver.
- Party records in Redis written before the persona deploy have no persona for up to 10 minutes.
- Party records in Redis (`server/src/game/partyStore.ts`) written before a version bump hold persona strings of the earlier version. Clients draw those members as the default persona until they rejoin, which overwrites the member's persona (`Party.join` in `server/src/game/party.ts`), or the record expires after 10 minutes.
- Rival figures show hair, hat and top only; a beard is not drawn on them, and a jacket shows without its skin.
- Part 5 (end-of-round drift shot) is not built.

## Related

- [[Protocol]] for the `hello`, roster and party message shapes.
- [[Server]] for the `personas` table and the shop routes.
- [[Client]] for the render pipeline around the figure.
- [[Vehicles and Characters]] for the rest of the character art.
- [[Model Delivery]] for the delivery checklist.
- [[Cab Customisation]] for the cab's own cosmetics.
