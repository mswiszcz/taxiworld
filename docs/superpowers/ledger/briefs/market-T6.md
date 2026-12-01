# T6 — creative upload, listing, serving (haiku)

Workspace `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-t6`, branch `ads-t6`, base `b44fee60fbd348644e062e2adf80883eafbf3777`. Read `market-common.md` first, then spec "Calls" (creatives), "API" (creative rows), "Creative and campaign rules".

Read: `server/src/http/adCreatives.ts` (+ test), `server/src/http/adAuth.ts` (`adGuards`, `advertiserOf`), `server/src/ads/png.ts` (`pngDimensions`), `server/src/app.ts`, `server/src/test/advertisers.ts` (`signUpAdvertiser`, `TEST_ADMIN_EMAIL`), `server/src/db/wallet.ts` (style).

## 1. `server/src/ads/creatives.ts`

```ts
export interface CreativeImage {
  advertiserId: string;
  status: CreativeStatus;
  image: Buffer;
}
export type StatusChange = CreativeView | "missing" | "wrongState";
export class AdCreativeRepository {
  constructor(pool: Pool);
  create(input: {
    advertiserId: string;
    kind: AdSlotKind;
    name: string;
    image: Buffer;
  }): Promise<CreativeView>; // id = "ad-" + randomBytes(12).toString("hex"), status pending
  listForAdvertiser(advertiserId: string): Promise<CreativeView[]>; // created_at desc, id desc
  image(id: string): Promise<CreativeImage | null>; // any status
  approvedImage(id: string): Promise<Buffer | null>; // status approved only
  listByStatus(status: CreativeStatus): Promise<AdminCreativeView[]>; // created_at asc, joined advertiser company + email
  setStatus(
    id: string,
    from: readonly CreativeStatus[],
    to: CreativeStatus,
    note: string | null,
  ): Promise<StatusChange>;
  // single UPDATE … WHERE id = $1 AND status = ANY($2) RETURNING; sets review_note = note, reviewed_at = now(); 0 rows → "missing" if the id doesn't exist, else "wrongState"
}
```

Ids that fail `AD_CREATIVE_ID` or don't start with `ad-` → treat as missing without querying (P4). `createdAt` ISO string.

## 2. Routes in `server/src/http/adCreatives.ts`

Change `registerAdCreativeRoutes(app, { directory, creatives, guards })`:

- House files keep being served by `@fastify/static` but with `wildcard: false` (it registers one route per file found at startup) and the existing `allowedPath`; keep the not-found handler `{ error: "notFound" }`.
- `GET /:file` (param route, only reached when no house file matched): `<id>.png` with an `ad-` id → `approvedImage`; found → `image/png`, `cache-control: public, max-age=86400`; else 404 `{ error: "notFound" }`.
- `GET /:id/preview` (guard `advertiser`): owner or `advertiserOf(request).admin` → bytes, `cache-control: private, no-store`; otherwise 404 `{ error: AD_ERRORS.notFound }`.
- `POST /` (guard `advertiser`, `config: { rateLimit: { max: 30, timeWindow: "1 hour" } }`, `bodyLimit: AD_MAX_CREATIVE_BYTES`): query via `creativeUploadQuerySchema` (400 first issue message); body via a content-type parser for `image/png` registered inside this plugin scope only (`parseAs: "buffer"`); other content types → 415 `{ error: AD_ERRORS.notPng }`; body over the limit → 413 `{ error: AD_ERRORS.tooLarge }` (map Fastify's `FST_ERR_CTP_BODY_TOO_LARGE` / `FST_ERR_CTP_INVALID_MEDIA_TYPE` in a scoped error handler; keep other errors' default behaviour); `pngDimensions` null → 400 `notPng`; dimensions ≠ `AD_FACES[kind].pixels` → 400 `AD_ERRORS.wrongSize` with `{width}`, `{height}`, `{kind}` filled from the required size. Success 201 `CreativeView`.
- `GET /` (guard `advertiser`): own list.
- `server/src/app.ts`: construct `AdCreativeRepository` and pass it plus the guards built by T1. Update the call only.

## Tests (`server/src/http/adCreatives.test.ts`, extend; PNGs from `pngjs`)

Existing house-file tests stay green. Upload billboard 2048×512 → 201 pending; wrong size → 400 exact text "Creative must be exactly 2048×512 pixels for a billboard"; JPEG bytes with image/png type → 400 notPng; `application/json` → 415; 3 MB + 1 byte → 413; missing token → 401; bad kind → 400; list shows only own creatives, newest first; public `GET /api/ads/creatives/<id>.png` → 404 while pending, 200 after setting status approved via SQL; preview: owner 200, other advertiser 404, admin 200 (`buildTestApp(db, { adAdmins: [TEST_ADMIN_EMAIL] })`); `ad-../x.png`-style and non-ad ids → 404; repository `setStatus` missing vs wrongState.

## Fence

`server/src/ads/creatives.ts`, `creatives.test.ts` (optional), `server/src/http/adCreatives.ts`, `adCreatives.test.ts`, the one call in `server/src/app.ts`.

## Done check

`timeout 600 npx vitest run --project server server/src/http/adCreatives.test.ts server/src/ads`, `timeout 600 npx tsc -p server --noEmit`, `timeout 600 npx eslint server` — exit 0.
