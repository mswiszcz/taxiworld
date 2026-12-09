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

A persona is the human figure a player wears in the game. Each player builds one in the editor or takes a random one. It appears in the HUD badge, the showroom preview, the party room and the cab they drive. The contract is `shared/src/persona.ts`. Design rationale is in [[2026-12-06-persona-design]] and [[2026-12-09-pack-persona-design]].

## Data

`Persona` holds:

- `body`: `male` or `female`.
- Traits, each an index into a fixed palette: `skin` (8 `SKIN_TONES`), `hairColor` (10 `HAIR_COLORS`), `beardColor` (10 `HAIR_COLORS`), `topColor` (16 `CLOTHING_COLORS`), `bottomColor` (16 `CLOTHING_COLORS`). Face expression presets and `eyeColor` are removed; facial features (`detail`) are baked into the head mesh.
- `wear`: at most one item per slot. Slots (`PERSONA_SLOTS`) are `hair`, `beard`, `hat`, `glasses`, `top`, `bottom` and `shoes` (7 slots; `gloves` removed). Each entry is a `PersonaItemId`.

Only the `male` body wears the `beard` slot (`bodyWears`). Every other slot fits both bodies.

### Items

Every outfit slot holds modular pieces derived from the Poly Pro Universe pack (`tools/art/pack_persona.py`). An **item** is what the shop unlocks and the player wears: one style (`top_police`, `hat_cap_01`, `bottom_skirt_denim`, etc.) with its own name, price, and optional `hidesHair` flag (true on all 8 hats so hair is omitted cleanly when worn). Players tint `skin`, `hairColor`, `beardColor`, `topColor`, and `bottomColor` freely from palette swatches instead of buying separate per-colour variants.

`PERSONA_ITEMS` holds **103 items** built from `ITEM_ROWS`:

- **Hair (22):** `hair_m_01`–`hair_m_12`, `hair_f_01`–`hair_f_10` (all free on starter subsets, paid above; both bodies can wear all 22)
- **Beard (6):** `beard_01`–`beard_06` (free, `male` only)
- **Hat (8):** `hat_cap_01`–`hat_firefighter` (all set `hidesHair: true`)
- **Glasses (5):** `glasses_01`–`glasses_05`
- **Top (24):** `top_casual`–`top_boss`
- **Bottom (22):** `bottom_casual`–`bottom_firefighter`
- **Shoes (16):** `shoes_sneakers`–`shoes_fire_boots` (pack-native colours)

`PersonaItemId` is a literal union derived from `ITEM_ROWS` in `shared/src/persona.ts`, so a misspelt item id fails the type check. `SLOT_ITEMS` lists each slot's items in row order.

Required slots are `top`, `bottom` and `shoes`. The defaults are `hair_m_01`, `top_casual`, `bottom_casual` and `shoes_sneakers` for `male`, and `hair_f_01`, `top_casual`, `bottom_casual` and `shoes_sneakers` for `female`.

## Wire string

`encodePersona` writes a fixed-length base-36 string of **21 characters**:

| Part    | Characters | Meaning                                                                                                                       |
| ------- | ---------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Version | 1          | Always `4` (`PERSONA_VERSION`)                                                                                                |
| Body    | 1          | `m` or `f`                                                                                                                    |
| Traits  | 5          | One digit per trait (`skin`, `hairColor`, `beardColor`, `topColor`, `bottomColor`)                                            |
| Slots   | 14         | Per slot, in `PERSONA_SLOTS` order, one two-digit base-36 number: the item's position in `SLOT_ITEMS` plus one (`00` = empty) |

`personaSchema` checks the 21-character pattern and decodes the string. Pass its result through `sanitisePersona` before use. Earlier versions (version 3 and below) do not match `personaSchema` and fall back cleanly:

| Path                                                | Result                                                       |
| --------------------------------------------------- | ------------------------------------------------------------ |
| `hello` (`helloSchema` in `shared/src/protocol.ts`) | Non-matching personas fall back to `defaultPersona("male")`. |
| `PUT /api/persona`                                  | Answers 400; the stored persona is unchanged.                |
| Account copy in `ShopState.persona`                 | Migration `016_pack_persona.sql` empties `personas`.         |
| Local storage (`loadLoadout`)                       | Replaced by a random free persona and saved.                 |
| Drawing (`parsedPersona`)                           | Draws `defaultPersona("male")`.                              |

Adding an item at the end of its slot keeps existing v4 strings valid; changing slots, traits, palettes or item order requires bumping `PERSONA_VERSION` and adding a migration.

## Sanitising and ownership

`sanitisePersona(input, owned)` returns a persona the owner may wear:

- An item that does not exist, sits in the wrong slot, or is neither free nor in `owned` is dropped.
- A beard on a `female` body is dropped (`beardColor` is kept across body toggles).
- A dropped required slot takes the default item for its body.
- A dropped optional slot stays empty.
- Out-of-range trait indices fall back to the body default.
- An unknown body becomes `male`.

`owned` is the set of item ids in `inventory`. Buying one style unlocks that piece across every colour swatch. Guests get a random free persona via `randomPersona` on first load.

## Storage

| Owner   | Where                                                  | Notes                                                                                              |
| ------- | ------------------------------------------------------ | -------------------------------------------------------------------------------------------------- |
| Account | `personas` table (`server/migrations/010_persona.sql`) | One row per user. Written by `PUT /api/persona` after sanitising. Returned as `ShopState.persona`. |
| Guest   | Local storage, key `taxiworld.loadout`                 | Holds the persona with the car and body. Free items only.                                          |

Migration `016_pack_persona.sql` deletes legacy persona item rows (`hair_%`, `beard_%`, `hat_%`, `glasses_%`, `top_%`, `bottom_%`, `shoes_%`, `gloves_%`) from `inventory` and clears `personas` (`DELETE FROM personas;`) for version 4.

## Join and sync

On `hello`, the server sanitises the sent persona against the player's owned items and stores the encoded v4 string on the cab profile (`server/src/http/gameSocket.ts`). Clients send it once in `hello`; the server broadcasts it in the roster (`RosterEntry.persona`) and party member views. Snapshots do not carry it.

`PersonaSync` (`client/src/game/personaSync.ts`) keeps local and account state aligned, syncing one save at a time.

## Shop and editor

The editor (`client/src/game/personaEditor.ts`, `client/src/ui/personaEditor.ts`) runs as an in-garage docked panel (`.persona-dock`) alongside the live 3D garage showroom instead of a modal dialog, using **6 tabs**: `Body`, `Hair`, `Top`, `Bottom`, `Shoes`, and `Extras` (`Face` removed):

- `Body`: `Body A` / `Body B` and `SKIN_TONES` swatches (frames the full standing persona via `persona` focus).
- `Hair`: hair styles + `HAIR_COLORS` swatches; on `male` also beard styles + `HAIR_COLORS` swatches (zooms into `personaHead`).
- `Top`: top styles + `CLOTHING_COLORS` swatches (zooms into `personaTop`).
- `Bottom`: bottom styles + `CLOTHING_COLORS` swatches (zooms into `personaBottom`).
- `Shoes`: shoe styles in pack-native colours (zooms into `personaShoes`).
- `Extras`: hat styles (all hide hair) and glasses styles (zooms into `personaHead`).

Switching tabs or changing an item/colour smoothly glides the garage camera (`showroomShots.ts`) to frame that zone while the character stays planted in world space (`FIGURE_FACING`) and keeps standing (`idle_a`). Locked items can be previewed live on the garage figure; `Done` stays disabled while wearing an unowned piece, with buy buttons in the footer.

## How the client draws it

The renderer lives in `client/src/render/persona/`.

### Kit files & shading

`kit.ts` loads modular GLBs and the shared character atlas:

- Body: `body_base_male.glb` or `body_base_female.glb` (head and neck mesh with `skin` and `detail` materials).
- Piece (`pieceFile`): `<item>.glb` (`male`) or `<item>_f.glb` (`female`), except beards (`beard_01`–`beard_06`) which have the male file only.
- Atlas: `createPersonaKit(quality)` calls `loadPackAtlas("characters", quality)` to share the cached `pack_characters-{1024,512}.ktx2` texture with `crowdMaterial` (no extra persona texture download).
- Shading (`PersonaKit.material`): `MeshStandardMaterial` with `flatShading: true`, `side: DoubleSide`, `roughness: 0.85`. `skin` and `tint` materials sample the 0.8 sRGB neutral grey ramp on `pack_characters` and multiply linear tint RGB by `1 / ZONE_NEUTRAL` (matching `crowdMaterial`) so rendered colours match palette swatches; `detail` materials render white (`#ffffff`) × atlas to preserve badges, faces, and pack trim.

### Figure and pose

`PersonaFigure` (`figure.ts`) mounts the body on the 18-bone rig (`pose.ts`) and binds worn pieces via `skeletonFor`. `shown(slot)` skips `bottom` and `shoes` at `cab` detail and skips loading/drawing `hair` when a worn `hat` has `hidesHair: true`. Seated poses solve arms to the steering wheel via two-bone IK and lower hips into `driver_seat`. The idle pose (garage, landing preview, badge portraits) always plays the standing breathing clip `IDLE_CLIP` (`idle_a`) from `crowd_anims.glb`, loaded through the kit and fitted to the figure by `crowdRig` (`fitFigure`, `poseFrame`); floor sitting clips are reserved for park-lawn crowd pedestrians and never used in the garage. When clips fail to load, the figure rests in the kit's rest pose. `look(target, amount)` yaws `neck` (40%) and `head` (60%).

### Detail levels

`selectDetail` (`detail.ts`) chooses `full` (≥ 220 px), `cab` (≥ 60 px, omitting `bottom` and `shoes`), `rival` (≥ 14 px, instanced `hair`/`hat`/`top` + `body`), or `none`.

### Rivals

`RivalDrivers` (`rivals.ts`) bakes seated static geometry per `(body, item)` bucketed into `skin`, `tint`, and `detail`, drawing instanced layers (`InstanceLayer`) bound to the shared `pack_characters` atlas with `ZONE_NEUTRAL` compensation on `tintedMat` and skipping `hair` when a rival's hat sets `hidesHair`.

### Badge & garage stage

`personaBadge` (`badge.ts`) renders headless offscreen PNGs queued one at a time by `BadgeQueue` (shown at 80–128 px in cards/HUD). The garage preview (`garagePreview.ts`) stands the full-detail figure beside the driver's door, level with the `driver_seat` mark (`showroomFigureSpot`), at fixed world facing (`FIGURE_FACING`, never turning toward the camera), and `GaragePreview.showPersona` swaps outfits live in place while preserving idle breathing phase (`idleTime` / `idleElapsed`).

## Art pipeline & budgets

`tools/art/pack_persona.py` (`npm run art:persona`) splits the 40 `SK_Char_*` meshes and 38 head attachments from `3dmodels/package/src/FBX/Individual Assets/Characters/`, exports 202 quantized GLBs (**3,704,672 bytes** total), enforces a 4-bone skin limit and clean arm separation at `Z_WAIST = 0.940`, and verifies every output with `tools/art/budgets.json` (`character kit` `onDemand` group, `maxBytes: 4350000`).

| Family              | Files         | Tris cap |
| ------------------- | ------------- | -------- |
| `character body`    | `body_base_*` | 600      |
| `character hair`    | `hair_*`      | 950      |
| `character hat`     | `hat_*`       | 950      |
| `character glasses` | `glasses_*`   | 300      |
| `character top`     | `top_*`       | 1,600    |
| `character bottom`  | `bottom_*`    | 1,050    |
| `character shoes`   | `shoes_*`     | 400      |
| `character beard`   | `beard_*`     | 260      |

## Related

- [[Protocol]] for `hello`, roster, and party message shapes.
- [[Server]] for `personas`, `inventory`, and migration `016_pack_persona.sql`.
- [[Client]] for the render pipeline around figures.
- [[Vehicles and Characters]] for crowd figures and cab seating.
- [[Model Delivery]] for pack art pipelines (`pack_persona.py`, `pack_crowd.py`, `animals`).
- [[Cab Customisation]] for cab cosmetics.
