# T9 — admin moderation routes (haiku)

Workspace `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-t9`, branch `ads-t9`, base `67dd0ac606254d290e8e3e366e47abbf7cd2278a`. Read `market-common.md` first, then spec "Calls" (creative states, pull), "API" (admin creative rows).

Read: `server/src/ads/creatives.ts` (`listByStatus`, `setStatus`), `server/src/ads/catalog.ts` (`refresh`), `server/src/http/adAuth.ts`, `server/src/app.ts` (where the catalog is built), `server/src/test/advertisers.ts`.

## Build `server/src/http/adModeration.ts`

`registerAdModerationRoutes(app, { creatives, catalog: Pick<AdCatalog, "refresh">, guards, log })`, all behind `guards.admin`:

- `GET /api/ads/admin/creatives?status=` — `status` default `pending`, must be in `CREATIVE_STATUSES` else 400 `{ error: "Unknown status" }`.
- `POST …/:id/approve` — `setStatus(id, ["pending", "rejected", "pulled"], "approved", null)`.
- `POST …/:id/reject` — body `reviewNoteSchema`; `setStatus(id, ["pending"], "rejected", note)`.
- `POST …/:id/pull` — body `reviewNoteSchema`; `setStatus(id, ["approved"], "pulled", note)`.
  `"missing"` → 404 `AD_ERRORS.notFound`; `"wrongState"` → 409 `AD_ERRORS.notState` with `{status}` = the required source state(s) joined with " or " (approve: "pending or rejected or pulled"). After a successful approve or pull, `await catalog.refresh()`; a refresh error is logged (`log.error({ err }, "ad catalog refresh failed")`) and does not fail the request. Add the register call in `server/src/app.ts`.

## Tests (`server/src/http/adModeration.test.ts`, admin via `buildTestApp(db, { adAdmins: [TEST_ADMIN_EMAIL] })`, creatives seeded by SQL)

Non-admin → 403; no token → 401; queue lists pending oldest first with company/email; `?status=approved`; bad status → 400; approve → status approved, reviewNote null; reject without note → 400; reject → note stored; pull approved → pulled; pull pending → 409 exact text "Creative is not approved"; approve unknown id → 404; approve pulled works (reinstate); approve/pull trigger exactly one catalog refresh (spy via a fake catalog passed through — if app wiring makes that hard, test `registerAdModerationRoutes` on a bare Fastify app with fakes for the refresh assertions only).

## Fence

`server/src/http/adModeration.ts` (+test), the call in `server/src/app.ts`.

## Done check

`timeout 600 npx vitest run --project server server/src/http/adModeration.test.ts`, `timeout 600 npx tsc -p server --noEmit`, `timeout 600 npx eslint server` — exit 0.
