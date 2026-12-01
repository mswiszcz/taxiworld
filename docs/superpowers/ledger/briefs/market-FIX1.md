# FIX1 — review fixes (opus)

Workspace `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-fix1`, branch `ads-fix1`, base `cecd7996859eeec229fe9d6b37b9e0ea0e93ff7f`. Read `market-common.md` first, then the review report `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/c5295aa9-e7cb-407c-b29d-58193e48921f/scratchpad/ads-review.md` and the spec `docs/superpowers/specs/2026-12-01-advertising-2-4-design.md`.

A docs worker is editing `docs/` in parallel: do not touch `docs/`. List every behaviour you change at the end of your report so the lead can update the docs.

## Fixes (numbered; do all)

1. **S2-2 admin takeover.** Admins become advertiser **ids**, not emails: config key `AD_ADMIN_IDS` (comma-separated UUIDs, invalid entries rejected at startup with a clear message) replaces `AD_ADMIN_EMAILS` everywhere (`config.ts`, `main.ts`, `AppOptions.adAdmins` stays the name but holds ids, `adGuards`, `advertiserView`, `.env.example` if present — key name only). The operator signs up, then lists their id. Tests: replace `TEST_ADMIN_EMAIL` with a helper that signs up an advertiser and makes it admin — e.g. pass a mutable `string[]` as `adAdmins` and push the new id (document that in `server/src/test/advertisers.ts` by naming, not comments). Add a test: signing up with any email never yields admin.
2. **S2-1 stranded refunds.** Add `GET /api/ads/admin/refunds/unsent` (admin): one row per (advertiser, request_id) that still has `ad_refund_parts` with `sent_at IS NULL`: `{ requestId, advertiserId, company, amountPence /* sum of that request's parts */, unsentPence }`, oldest first. Retrying is the existing refund route with the same `requestId` (amount ignored on replay — confirm with a test). Add `UnsentRefundView` to `shared/src/adsApi.ts`, `unsentRefunds()` to `portal/src/api.ts`, and in `portal/src/pages/admin.ts` (Advertisers tab) an "Unfinished refunds" list with a Retry button per row that calls `refund(advertiserId, amountPence, requestId)` (same confirm/disable/error pattern as the refund form; never `innerHTML`). Also keep the portal refund form's requestId in `sessionStorage` keyed by advertiser id until success, so a reload doesn't mint a new id (wrap storage in try/catch).
3. **S3-1 refund retry after 24 h.** In `createStripePayments().refund`: create refunds with `metadata: { taxiworld_refund: idempotencyKey }`; before creating, list refunds for that payment intent (`refunds.list({ payment_intent, limit: 100 })`) and return without creating when one already carries that metadata value. Test with a fake Stripe client injected into `createStripePayments` (add an optional `client` parameter used only by tests is acceptable) — no network.
4. **S3-3 creative serving headers.** Every creative image response (public file, owner/admin preview, and house files from the static plugin via its `setHeaders`) sends `x-content-type-options: nosniff` and `content-security-policy: default-src 'none'; sandbox`. Public DB creatives use `cache-control: public, max-age=300` (pulled creatives disappear within 5 minutes). Tests assert the headers.
5. **S3-5 return URL.** `PUBLIC_URL` has no default. `main.ts` builds Stripe payments only when `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` **and** `PUBLIC_URL` are set; when the two Stripe keys are set but `PUBLIC_URL` is missing, startup fails with "PUBLIC_URL is required when Stripe is configured". Test via `loadConfig` or a small exported helper — no process spawning.

## Fence

`server/src/**`, `shared/src/adsApi.ts`, `portal/src/api.ts`, `portal/src/api.test.ts`, `portal/src/pages/admin.ts`, `portal/src/adminActions.ts` (+test), `.env.example` (key names only — it is unreadable in the sandbox; if you cannot edit it, say so).

## Done check

`timeout 600 npx vitest run --project server`, `timeout 600 npx vitest run --project portal`, `npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck`, `timeout 600 npx eslint server portal shared`, `timeout 600 npx prettier --check server portal shared` — all exit 0.
