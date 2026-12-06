# pi-items: a shop item is a model plus a fixed colour

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/persona-items`, branch `feat/persona-items`, base `2a2c9a34`. Work only there, absolute paths, even if a system note names another directory. Read `ps-common.md` in this directory first (workers do not commit; no new dependencies; never read `.env` files and never name them in a command; foreground commands wrapped in `timeout`; `trash` not `rm`; `rg` not `grep`; temp files in `$TMPDIR`; prefix npm with `npm_config_cache=$TMPDIR/npm-cache`).

## Why (the user's decision)

Models accept any colour (the tint work on this base). But the player does not pick clothing colours: "in game we will consider blue jacket as a separate item from gold, black or any other jacket". So the catalogue unit becomes an **item** = one model (piece) + one fixed colour, with its own name, price and ownership. Hair colour, skin and eyes stay free traits.

## Read first

- `shared/src/persona.ts` and `persona.test.ts` (all of it), `shared/src/shopApi.ts`, `shared/src/cosmetics.ts`, `shared/src/protocol.ts` (persona use).
- `server/src/http/shop.ts`, `server/src/db/loadouts.ts`, `server/migrations/010_persona.sql`, `server/src/db/personaMigration.test.ts`, `server/src/http/gameSocket.ts` (hello sanitising).
- `client/src/game/personaEditor.ts`, `client/src/ui/personaEditor.ts`, `client/src/game/personaSync.ts`, `client/src/render/persona/kit.ts` (`pieceMaterialTint`, `isDetail`), `figure.ts`, `rivals.ts`, `testKit.ts`.
- `docs/architecture/Persona.md`.

## Contract (`shared/src/persona.ts`)

`PERSONA_PIECE_IDS` stays: a piece is a model file, and the renderer keeps loading by piece id. Remove `PIECE_ROWS` names and prices, `PERSONA_PIECES[..].name/price`, `CLOTH_COLORS`, `PersonaWear.color` and `paletteSize`. Add:

```ts
export interface PersonaItem {
  id: PersonaItemId;      // hair: the piece id; others: `${piece}_${variant}`
  piece: PersonaPieceId;
  slot: PersonaSlot;
  name: string;           // shop name, e.g. "Gold Blazer"
  color: string | null;   // "#rrggbb"; null only for hair (takes Persona.hairColor)
  price: number;
}
export const PERSONA_ITEM_IDS: readonly [...]   // literal tuple or derived; PersonaItemId is its union
export const PERSONA_ITEMS: Record<PersonaItemId, PersonaItem>
export const SLOT_ITEMS: Record<PersonaSlot, PersonaItemId[]>   // catalogue order, append-only
export const PIECE_ITEMS: Record<PersonaPieceId, PersonaItemId[]>
export interface Persona { ...traits unchanged...; wear: Partial<Record<PersonaSlot, PersonaItemId>> }
export function ownsItem(id: PersonaItemId, owned: ReadonlySet<string>): boolean  // replaces ownsPiece
```

Keep the item table as one readable row list `[piece, variant, name, hex, price]` (hair rows: variant and hex absent). If deriving `PersonaItemId` as a literal union from the rows is awkward, a template-literal or branded string type checked by a `PERSONA_ITEMS` lookup is fine: say which you chose.

Rules:

- `sanitisePersona`: an item that is unknown, in the wrong slot, or neither free nor owned falls back exactly as a piece does today (required slot takes the default, optional slot is dropped).
- `randomPersona`: free items only, same slot odds as today.
- `DEFAULT_WEAR`: male hair_neat, top_tshirt_blue, bottom_jeans_blue, shoes_sneakers_white; female hair_bob, top_tshirt_red, bottom_jeans_blue, shoes_sneakers_white.
- Wire form: `PERSONA_VERSION = "2"`, same 24 characters; per slot the two base-36 digits are ONE number, the item's position in `SLOT_ITEMS[slot]` plus one (00 = empty), so a slot holds 1,295 items. Replace the 35-piece guard with that limit. A version-1 string does not match the schema: no reader for it.
- Append-only comment stays and now covers items.

### Catalogue (use exactly; order within a slot is this order)

Hair (colour null; id = piece id): Neat 0, Spiky 0, Tousled 0, Ponytail 0, Bob 0, Buzz Cut 0, Curly 120, Long Wavy 150.

| piece                | variant: name, hex, price                                                                                                                                                                                                         |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| hat_flat_cap         | brown: Brown Flat Cap #8a5a3c 0 · charcoal: Charcoal Flat Cap #3a3a40 60                                                                                                                                                          |
| hat_cap_plain        | blue: Blue Cap #3f88c5 0 · black: Black Cap #1b1b1f 40 · red: Red Cap #e94f37 40 · white: White Cap #f4f1ea 40                                                                                                                    |
| hat_beanie           | teal: Teal Beanie #1f7a7a 100 · mustard: Mustard Beanie #f2a33a 100 · black: Black Beanie #1b1b1f 100 · pink: Pink Beanie #ff5fa2 120                                                                                             |
| hat_cap_checker      | red: Red Checker Cap #e94f37 180 · blue: Blue Checker Cap #3f88c5 180                                                                                                                                                             |
| glasses_rimmed       | black: Black Glasses #1b1b1f 0 · tortoise: Tortoise Glasses #6b4423 60                                                                                                                                                            |
| glasses_sunglasses   | black: Black Sunglasses #1b1b1f 120 · white: White Sunglasses #f4f1ea 140 · red: Red Sunglasses #e94f37 140                                                                                                                       |
| glasses_heart        | pink: Pink Heart Shades #ff5fa2 220 · red: Red Heart Shades #e94f37 220 · purple: Purple Heart Shades #7a3cff 240                                                                                                                 |
| top_tshirt           | white: White T-Shirt #f4f1ea 0 · blue: Blue T-Shirt #3f88c5 0 · red: Red T-Shirt #e94f37 0 · black: Black T-Shirt #1b1b1f 0 · yellow: Yellow T-Shirt #f5d547 40 · green: Green T-Shirt #44633f 40 · pink: Pink T-Shirt #ff5fa2 40 |
| top_tank             | white: White Tank Top #f4f1ea 0 · orange: Orange Tank Top #f2a33a 0 · black: Black Tank Top #1b1b1f 0 · teal: Teal Tank Top #1f7a7a 40                                                                                            |
| top_open_shirt       | red: Red Open Shirt #e94f37 0 · blue: Blue Open Shirt #3f88c5 0 · green: Green Open Shirt #44633f 40                                                                                                                              |
| top_hoodie           | purple: Purple Hoodie #7a3cff 150 · grey: Grey Hoodie #6f7680 150 · black: Black Hoodie #1b1b1f 150 · teal: Teal Hoodie #1f7a7a 150 · pink: Pink Hoodie #ff5fa2 170                                                               |
| top_bomber           | olive: Olive Bomber #44633f 220 · black: Black Bomber #1b1b1f 220 · navy: Navy Bomber #1f2a44 220 · orange: Orange Bomber #f2a33a 240                                                                                             |
| top_crop_jacket      | yellow: Yellow Crop Jacket #f5d547 200 · pink: Pink Crop Jacket #ff5fa2 200 · white: White Crop Jacket #f4f1ea 200                                                                                                                |
| top_crop_star        | white: White Star Crop Top #f4f1ea 180 · pink: Pink Star Crop Top #ff5fa2 180 · black: Black Star Crop Top #1b1b1f 180                                                                                                            |
| top_blazer           | navy: Navy Blazer #1f2a44 150 · charcoal: Charcoal Blazer #3a3a40 150 · wine: Wine Blazer #7a1f2b 170 · gold: Gold Blazer #c9a227 400                                                                                             |
| top_tweed_jacket     | brown: Brown Tweed Jacket #8a5a3c 120 · grey: Grey Tweed Jacket #6f7680 120 · green: Green Tweed Jacket #44633f 120                                                                                                               |
| top_hivis            | grey: Hi-Vis Vest #6f7680 100 · black: Night Shift Hi-Vis #1b1b1f 100                                                                                                                                                             |
| top_oxford           | red: Oxford Red Varsity #7a1f2b 200 · navy: Navy Varsity #1f2a44 200 · green: Green Varsity #44633f 200                                                                                                                           |
| bottom_jeans         | blue: Blue Jeans #3a5f9a 0 · navy: Dark Jeans #1f2a44 0 · black: Black Jeans #1b1b1f 0 · light: Light Jeans #8fb4dc 40                                                                                                            |
| bottom_chinos        | beige: Beige Chinos #c9b48a 0 · navy: Navy Chinos #1f2a44 0 · olive: Olive Chinos #44633f 40 · grey: Grey Chinos #6f7680 40                                                                                                       |
| bottom_denim_shorts  | light: Light Denim Shorts #8fb4dc 0 · blue: Blue Denim Shorts #3a5f9a 0 · black: Black Denim Shorts #1b1b1f 40                                                                                                                    |
| bottom_cargo         | khaki: Khaki Cargo Trousers #8a8a4f 120 · black: Black Cargo Trousers #1b1b1f 120 · grey: Grey Cargo Trousers #6f7680 120                                                                                                         |
| bottom_pleated_skirt | red: Red Pleated Skirt #e94f37 120 · navy: Navy Pleated Skirt #1f2a44 120 · black: Black Pleated Skirt #1b1b1f 120 · pink: Pink Pleated Skirt #ff5fa2 140                                                                         |
| shoes_sneakers       | white: White Sneakers #f4f1ea 0 · green: Green Sneakers #44633f 0 · black: Black Sneakers #1b1b1f 0 · red: Red Sneakers #e94f37 40 · blue: Blue Sneakers #3f88c5 40                                                               |
| shoes_boots          | black: Black Boots #1b1b1f 100 · brown: Brown Boots #6b4423 100                                                                                                                                                                   |
| shoes_dress          | brown: Brown Dress Shoes #6b4423 140 · black: Black Dress Shoes #1b1b1f 140                                                                                                                                                       |
| shoes_lightning      | red: Red Lightning Kicks #e94f37 260 · blue: Blue Lightning Kicks #3f88c5 260                                                                                                                                                     |
| gloves_fingerless    | black: Black Fingerless Gloves #1b1b1f 90 · red: Red Fingerless Gloves #e94f37 110                                                                                                                                                |
| bag_backpack         | orange: Orange Backpack #f2a33a 110 · blue: Blue Backpack #3f88c5 110 · black: Black Backpack #1b1b1f 110                                                                                                                         |
| bag_shopping         | yellow: Yellow Shopping Bag #f5d547 80 · pink: Pink Shopping Bag #ff5fa2 80 · white: White Shopping Bag #f4f1ea 80                                                                                                                |

Piece order across a slot follows `PERSONA_PIECE_IDS`.

## Server

- Shop buys and lists items by item id; ownership is per item (owning Blue Cap does not give Red Cap). Every place that validated a piece id validates an item id.
- New migration `011_persona_items.sql`: (a) each owned persona piece id becomes the id of that piece's FIRST catalogue item (hair ids are unchanged), skipping rows that would duplicate; (b) every stored persona string is reset to the empty/default state the code already treats as "no persona" (find what that is in 010 and `loadouts.ts`). Write the piece → first item mapping into the SQL literally. Test it in the style of `personaMigration.test.ts`.
- A stored or received string that fails the schema must end as the default persona, never an error to the player: find the existing path and prove it with a test for a version-1 string.

## Client

- Editor state and UI: the slot grid lists ITEMS (one tile per item: its name, its colour shown on the tile, price or owned). The clothing colour row is removed everywhere; the hair colour, skin and eye rows stay. Buying, equipping, guest "free only" storage and the replaced-notice keep working per item.
- Renderer: the tint of a piece's non-detail materials is its item's `color`; hair takes `HAIR_COLORS[persona.hairColor]`. `pieceMaterialTint` and callers change accordingly; the model file is `PERSONA_ITEMS[id].piece`. Do not add brightness compensation.
- Local storage holding a version-1 persona must fall back to the default silently.
- Keep UI logic in `client/src/game/personaEditor.ts`, not the view.

## Tests

Shared: sanitise (unknown item, wrong slot, unowned paid item, owned paid item kept, required slot fallback), encode/decode round trip for every item in every slot, a version-1 string rejected, catalogue invariants that are real logic only (every piece has at least one item; every non-hair item has a colour and every hair item has none; item ids unique). Server: buy one variant, the sibling variant stays unowned and is stripped on hello; migration. Client: editor model per item; tint from item colour; detail untouched. Do not test constants or zod schemas for their own sake. After the tests pass, break each new rule once and report which test went red.

## Docs

`docs/architecture/Persona.md`: replace the piece/colour model with the item model (Obsidian Markdown; every sentence backed by code; list what looks wrong in the code while you write).

## Fence

`shared/src/persona.ts` + test, `shared/src/shopApi.ts`, `shared/src/cosmetics.ts` + test, `shared/src/protocol*.ts` if needed, server shop/loadouts/gameSocket/party files that carry personas + their tests + `server/migrations/011_persona_items.sql` + `server/src/test/*`, client files under `client/src/game/persona*`, `client/src/ui/personaEditor.ts`, `client/src/ui/garage.ts`, `client/src/render/persona/*`, any other client file that fails typecheck because of the contract, `docs/architecture/Persona.md`. Nothing under `tools/art`. No changes to `010_persona.sql`.

## Done check

```
timeout 900 env npm_config_cache=$TMPDIR/npm-cache npx vitest run --project shared --project server --project client
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npm run typecheck
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npm run lint
rg -n "CLOTH_COLORS|ownsPiece|paletteSize" shared server client   # must print nothing
```

Fix until it passes, at most 3 attempts. Zero warnings. If server tests need the database and it is unreachable in your sandbox, say so with the output rather than skipping silently.

## Report

Under 3,000 characters: files changed, the id-type choice, how v1 strings end as default (path:line), the migration's handling of duplicates, the mutation check, done-check results, anything in the code that looked wrong, open questions.
