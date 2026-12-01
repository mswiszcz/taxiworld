# Task R — ad rotation + creatives route (server)

Workspace: /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-r (branch ads/r). Read `ads-common.md` next to this file first.

Also read: `server/src/app.ts` (AppOptions, route registration ~77-95), `server/src/main.ts` (how CITY_DIRECTORY is defined and passed), `server/src/test/app.ts` (buildTestApp), one existing route file + its test (e.g. `server/src/http/public.ts`, `server/src/http/api.test.ts`) for style.

## 1. `server/src/ads/rotation.ts` (new)

```ts
import type { AdAssignment, AdSlot, AdSlotKind } from "@taxiworld/shared";
export type CreativeCatalog = Readonly<Record<AdSlotKind, readonly string[]>>;
export function assignAds(
  slots: readonly AdSlot[],
  creatives: CreativeCatalog,
  round: number,
): AdAssignment[];
export function changedAds(
  previous: readonly AdAssignment[],
  next: readonly AdAssignment[],
): AdAssignment[];
```

assignAds rules:

1. Output follows input slot order, one `[slot.id, creativeId]` per slot.
2. `list = creatives[slot.kind]`; if empty, the slot is omitted.
3. `creativeId = list[(slot.id + round) mod list.length]`, mod always non-negative (round may be any integer, including negative).
   Consequence (test it): with ≥2 creatives every slot changes between round r and r+1; neighbouring ids get different creatives.

changedAds rules: return the entries of `next`, in `next` order, whose slot is missing from `previous` or whose creative differs. Slots only in `previous` are ignored.

## 2. `server/src/ads/houseAds.ts` (new)

```ts
export const HOUSE_CREATIVES: CreativeCatalog = {
  billboard: ["house-parties-wide", "house-shop-wide", "house-advertise-wide"],
  post: ["house-parties-tall", "house-drivers-tall", "house-advertise-tall"],
  wall: ["house-shop-mural", "house-drivers-mural", "house-advertise-mural"],
};
```

No test for this constant.

## 3. `server/src/http/adCreatives.ts` (new) + registration

```ts
export async function adCreativeRoutes(
  app: FastifyInstance,
  options: { directory: string },
): Promise<void>;
```

- `GET /api/ads/creatives/:file`.
- `file` must be `<id>.png` where `<id>` matches `AD_CREATIVE_ID` from `@taxiworld/shared`. Otherwise reply 404 `{ error: "notFound" }`. This blocks path traversal (`..%2F`, `/`, uppercase, other extensions).
- Read `join(directory, `${id}.png`)`. ENOENT → 404 `{ error: "notFound" }`. Other errors propagate (500).
- 200 with `content-type: image/png`, `cache-control: public, max-age=86400`, body = file bytes.
- `AppOptions` gains `adDirectory: string`; `buildApp` registers `adCreativeRoutes` with it, next to the other `/api` routes and before the static/not-found handler.
- `server/src/main.ts`: `AD_DIRECTORY` = `server/ads` resolved the same way CITY_DIRECTORY is resolved; pass it. Create `server/ads/.gitkeep` (art lands later).
- `server/src/test/app.ts` `buildTestApp`: pass a test ad directory (accept an optional override if the helper takes options; otherwise a temp dir).
- Fix every other `buildApp(` call site (`rg -n "buildApp\(" server`).

Tests (`server/src/http/adCreatives.test.ts`): serves an existing png (bytes + headers); 404 when missing; 404 for `..%2Fsecret.png`, `House.png`, `house.jpg`, `house.png.png`? (decide by the regex: `house.png.png` → id `house.png` fails AD_CREATIVE_ID → 404); rotation tests in `server/src/ads/rotation.test.ts` per the rules above.

## Fence

`server/src/ads/rotation.ts`, `rotation.test.ts`, `houseAds.ts`, `server/src/http/adCreatives.ts`, `adCreatives.test.ts`, `server/src/app.ts`, `server/src/main.ts`, `server/src/test/app.ts`, `server/ads/.gitkeep`, other `buildApp(` call sites only for the new option.

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-r
timeout 600 ./node_modules/.bin/vitest run --project server
timeout 600 ./node_modules/.bin/tsc -p server --noEmit
./node_modules/.bin/eslint server/src/ads server/src/http/adCreatives.ts server/src/http/adCreatives.test.ts server/src/app.ts server/src/main.ts server/src/test/app.ts
./node_modules/.bin/prettier --check server/src
```

Fix until it passes, at most 3 attempts.
