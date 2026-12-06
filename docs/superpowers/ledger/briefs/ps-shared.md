# ps-shared: switch the shared protocol from driver to persona

Read `ps-common.md` in this directory first.

After this task `server/` and `client/` will NOT typecheck. That is expected: later tasks fix them. Only `shared/` must be green.

## Changes (exact)

1. `shared/src/roster.ts`: delete `DriverSpec`, `DRIVER_IDS`, `DriverId`, `DRIVERS` and everything only they use. Cars stay untouched.
2. `shared/src/protocol.ts`:
   - remove the `DRIVER_IDS` / `DriverId` imports; import `personaSchema` from `./persona.ts`;
   - hello fields: replace `driver: z.enum(DRIVER_IDS)` with `persona: personaSchema`;
   - `RosterEntry`: replace `driver: DriverId` with `persona: string`;
   - `PartyMemberView`: replace `driver: DriverId` with `persona: string`;
   - `PartyResultEntry`: delete the `driver` field;
   - `LeaderboardEntry`: delete the `driver` field.
     `persona: string` on the two views is the encoded form (`encodePersona`).
3. `shared/src/cosmetics.ts`:
   - remove `"outfit"` from `STYLE_KINDS`;
   - remove the ids `outfitNavyBlazer`, `outfitTweedBrown`, `outfitHiVis`, `outfitOxfordRed` from `COSMETIC_IDS` and their entries from `COSMETICS`;
   - `ShopItemId` becomes `TuningPartId | CosmeticId | PersonaPieceId`; `SHOP_ITEM_IDS` appends `PERSONA_PIECE_IDS`;
   - `shopPrice(id)`: tuning part → its price; persona piece (`id in PERSONA_PIECES`) → `PERSONA_PIECES[id].price`; otherwise the cosmetic's price;
   - add `export function isPersonaPiece(id: ShopItemId): id is PersonaPieceId` next to `isTuningPart`, and use it in `shopPrice`.
     Keep the append-only comment.
4. `shared/src/cabBuild.ts`: remove `"outfit"` from `LONDON_KINDS`; `BUILD_VERSION` becomes `"2"` and `BUILD_PATTERN` becomes `/^2([hl])([0-9a-z]{0,64})$/`.
5. `shared/src/shopApi.ts`: `ShopState` gains `persona: string | null` (the stored encoded persona; `null` when none is stored).
6. Tests in `shared/src/*.test.ts`: update fixtures that used `driver` or outfits (`protocol.test.ts` hello fixture uses `persona: encodePersona(defaultPersona("male"))`; expected parsed value is the `Persona` object). Add tests:
   - hello with a malformed persona string is rejected;
   - `shopPrice("top_hoodie")` is the catalogue price and `isShopItemId("top_hoodie")` is true;
   - a version-1 build string (`"1h"`) no longer parses with `cabBuildSchema`.
7. `rg -n "outfit|DriverId|DRIVER_IDS|DRIVERS|DriverSpec" shared/` must return nothing afterwards (the word "outfit" inside `persona.ts` does not occur).

## Report as open questions (do not fix)

Run `rg -n "SHOP_ITEM_IDS|isShopItemId|STYLE_KINDS" server/src client/src --glob '!*.test.ts'` and list each hit with one line on whether adding persona pieces to `SHOP_ITEM_IDS` or removing `outfit` changes its behaviour. Bound: at most 30 hits.

## Fence

`shared/src/roster.ts`, `protocol.ts`, `cosmetics.ts`, `cabBuild.ts`, `shopApi.ts` and their `*.test.ts` files. NOT `persona.ts`, NOT `persona.test.ts`, nothing outside `shared/`.

## Done check

```
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx tsc -p shared --noEmit
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx vitest run --project shared
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx eslint shared
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx prettier --check shared
```

If the vitest project name differs, find it in the root vitest config. Fix until all four pass, at most 3 attempts.
