# T0 — shared contract and compile-through

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/cab-shop`, branch `feat/cab-shop`. Base SHA: the commit `git log -1` shows when you start (subject "Add cab shop spec, ledger and briefs").

Read first: `docs/superpowers/ledger/briefs/cs-common.md`, then the spec's **Contract** section. You implement only the parts listed below. Everything else in the spec belongs to later tasks.

## Changes

1. `shared/src/roster.ts`
   - Add `price: number` to `CarSpec`, after `color`.
   - `CAR_IDS` = `["cabbie", "roadster", "hatch", "bus", "float", "tuktuk", "icecream"]`.
   - `price: 0` on the three existing cabs. Add the four new `CARS` entries with exactly the values in the spec's roster table.
2. `shared/src/cosmetics.ts`
   - `ShopItemId` gains `| CarId`. `SHOP_ITEM_IDS` gains `...CAR_IDS` at the end.
   - Add `isCar` and `ownsCar` exactly as in the spec. `shopPrice` returns `CARS[id].price` for a cab (check `isCar` first).
   - Remove `cars: CAB_ONLY` from `spoilerLip`, `spoilerDelete`, `rimsDish`, `rimsSplit`, `tyresLow`, `tyresBalloon`, `exhaustOval`.
   - Append `rimsWire` then `spoilerWing` at the END of `COSMETIC_IDS` and add their `COSMETICS` entries with the spec's values. Do not add any other new cosmetic (T5 does).
   - Make sure the new exports are exported from the package entry the same way `isTuningPart` is.
3. `shared/src/protocol.ts`: the server error message's `code` union gains `"carLocked"`.
4. Compile-through. Run `npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck` and fix every error with the smallest change that keeps today's behaviour:
   - `client/src/render/models/car.ts` `PLATES`: `bus: "TXW-04"`, `float: "TXW-05"`, `tuktuk: "TXW-06"`, `icecream: "TXW-07"`.
   - `client/src/render/models/library.ts` `MODEL_FILES`: add the four cabs following the existing pattern (`bus.glb`, `float.glb`, `tuktuk.glb`, `icecream.glb`). The files do not exist yet; that is expected.
   - Anywhere that narrows a `ShopItemId` to a cosmetic by excluding tuning parts and persona pieces (for example `cosmeticFor` in `server/src/db/loadouts.ts`, the equip route in `server/src/http/shop.ts`, `client/src/game/garage.ts`): also exclude cabs with `isCar`. In the equip route a cab id must fall into the existing `400 { error: "Unknown item" }` branch.
   - In `server/src/http/shop.ts` buy route, next to the free persona piece check: a cab with price 0 answers `400 { error: "That cab is free." }`.
   - Any other `Record<CarId, …>` literal the compiler reports: add the four ids with the neutral value the existing entries suggest, and list each one in your report.
5. Tests (behaviour only):
   - `shared/src/cosmetics.test.ts`: `ownsCar` — a free cab is owned with an empty set; a paid cab is not owned with an empty set; a paid cab is owned when its id is in the set. `shopPrice("bus")` is 900. `isCar` is true for `"tuktuk"` and false for `"rimsWire"`.
   - `shared/src/roster.test.ts` (new): the sidegrade rule from the spec as two tests ("no paid cab beats the best free cab", "no paid cab is below the worst free cab"), computed from `CARS` and `performanceIndex`, plus "no cab is wider than the physics allows" against `MAX_CAR_RADIUS` (export it from `shared/src/physics.ts` if it is not exported; do not copy the number).
   - `server/src/http/shop.test.ts`: "refuses to buy a free cab" (400, the exact string) and "refuses to equip a cab" (400 "Unknown item"). Follow the file's existing style. If you cannot run the server tests because no database is reachable, say so in the report and still commit the tests.
   - Existing tests that enumerate what you changed (for example a test asserting a spoiler does not fit the roadster, in `client/src/game/garage.test.ts` or `server/src/http/shop.test.ts`): update them to the new rule, do not delete them. Use a still cab-only item such as `hoodScoop` where the test needs one.

## Not yours

No server ownership check at hello, no guest changes, no UI, no art, no docs. Do not touch `tools/`, `client/public/`, migrations, or `docs/` other than nothing.

## Known red (do not fix)

`client/src/render/models/car.test.ts`, `client/src/render/models/cabin.test.ts` and anything else that loads a GLB for the four new cabs. List every other test that fails after your change in the report with one line on why; do not edit tests outside the files named above to make them pass.

## Done check

```
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run lint
npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run --project shared
npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run --project client
npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run --project server server/src/http/shop.test.ts
```

Typecheck, lint and the shared project must be clean. Client: only the known-red files may fail. Fix until it passes, at most 3 attempts. Commit as "Add four cabs and cab shop items to the shared contract".
