# T8 — Stripe top-ups, billing, admin refunds (opus)

Workspace `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-t8`, branch `ads-t8`, base `3acfdb6b44ec531ecb42f29c1ccb0ccc167973d0`. Read `market-common.md` first, then spec "Calls" (Stripe, refunds), "API" (billing, webhook, admin advertisers, refund rows), "Payments".

Read: `server/src/ads/types.ts` (`Payments`, `PaymentEvent`), `server/src/ads/ledger.ts` (`AdLedger`: `creditTopup`, `reserveRefund`, `refundParts`, `markRefundPartSent`, `entries`), `server/src/ads/advertisers.ts` (`list`), `server/src/http/adAuth.ts`, `server/src/app.ts`, `server/src/main.ts`, `server/src/config.ts` (`STRIPE_*`, `PUBLIC_URL`), Stripe docs for Checkout Sessions, webhook signature verification (`stripe.webhooks.constructEvent`, `generateTestHeaderString`) and refunds with idempotency keys.

## Dependency

Add `stripe` to `server/package.json` — the newest version published at least 14 days ago (`npm view stripe time --json`), exact pin, `npm_config_cache=$TMPDIR/npm-cache npm install -w server stripe@<v>`. Justification: webhook signature verification and the official API client; no card data touches us.

## 1. `server/src/ads/stripePayments.ts`

`export function createStripePayments(config: { secretKey: string; webhookSecret: string; publicUrl: string }): Payments`:

- `createCheckout`: `mode: "payment"`, one line item `price_data { currency: AD_CURRENCY, unit_amount: amountPence, product_data { name: "Taxiworld Ads balance top-up" } }`, quantity 1, `customer_email`, `client_reference_id = advertiserId`, `metadata.advertiser_id`, success/cancel URLs exactly as spec "Payments". Returns `{ sessionId, url }` (missing url → throw).
- `parseWebhook`: `constructEvent` (throws on bad signature). `checkout.session.completed` with `payment_status === "paid"` and `checkout.session.async_payment_succeeded` → `paid` (`amountPence = amount_total`, `paymentIntent` string id, `currency`). `checkout.session.expired` → `expired`. Anything else (incl. completed but unpaid) → null.
- `refund`: `refunds.create({ payment_intent, amount }, { idempotencyKey })`.

## 2. `server/src/http/adBilling.ts`

`registerAdBillingRoutes(app, { pool, payments: Payments | null, ledger, advertisers, guards, log })`:

- `POST /api/ads/billing/checkout` (advertiser guard, `rateLimit { max: 10, timeWindow: "1 minute" }`): payments null → 503 `paymentsOff`; validate `checkoutSchema`; `createCheckout` (throw → 502 `paymentFailed`, log); insert `ad_topups (checkout_session, advertiser_id, amount_pence)` status open; respond `{ url }`.
- `GET /api/ads/billing/ledger` (advertiser guard): `ledger.entries`.
- `POST /api/ads/stripe/webhook`: register inside its own plugin scope with a content-type parser for `application/json` as raw buffer (`parseAs: "buffer"`, bodyLimit 1 MB) so other routes keep normal JSON parsing. Payments null → 503. Missing/invalid `stripe-signature` → 400 `{ error: "Invalid signature" }`. `paid`: in one `inTransaction`, `SELECT … FROM ad_topups WHERE checkout_session = $1 FOR UPDATE`; unknown → log warn, 200; currency ≠ `AD_CURRENCY` or amount ≠ row amount → log error, 200, no credit; status already `paid` → 200 (idempotent); else set `paid`, `payment_intent`, `paid_at = now()`, `ledger.creditTopup(client, advertiserId, amountPence, sessionId)`. `expired`: update status to `expired` only where `open`. Always `{ received: true }` on 200.
- `GET /api/ads/admin/advertisers` (admin guard): `AdminAdvertiserView[]` newest first.
- `POST /api/ads/admin/advertisers/:id/refund` (admin guard): non-UUID or unknown advertiser → 404; payments null → 503; validate `refundSchema`; step 1 in `inTransaction` with `reserveRefund` → `insufficient` 400 `refundTooLarge`, `unbacked` 400 `refundUnbacked`; step 2 after commit: for each unsent part from `refundParts`, `payments.refund({ paymentIntent, amountPence, idempotencyKey: \`${requestId}:${checkoutSession}\` })`then`markRefundPartSent`(own short query); any Stripe error → log, 502`paymentFailed`(already-sent parts stay marked). Success →`RefundResponse` (`refundedPence`= sum of the request's parts,`balanceMicros` current).
- Wiring: `AppOptions.payments?: Payments | null` (default null); `main.ts` builds `createStripePayments` only when both Stripe keys are set, else logs `info` "Stripe not configured; ad payments disabled". Construct `AdLedger` in `app.ts` if not already present.

## Tests (`server/src/http/adBilling.test.ts` with a fake `Payments`; `server/src/ads/stripePayments.test.ts` for `parseWebhook` only, using a real `Stripe` instance and `stripe.webhooks.generateTestHeaderString` with a test secret — no network)

Checkout: 503 without payments; amount below min → 400; creates open top-up and returns URL; provider throw → 502 and no row. Webhook: bad signature → 400; paid credits balance once (send twice → one ledger row); amount mismatch → no credit; unknown session → 200 no credit; expired marks expired, never un-pays a paid row. Ledger route newest first. Admin: non-admin 403; refund happy path calls fake refund with the right intent/amount/idempotency key and balance drops; too large → 400 and fake not called; provider failure → 502, then retry with same requestId sends only unsent parts and balance is debited once; non-UUID advertiser → 404. parseWebhook: completed+paid → paid event; completed+unpaid → null; expired → expired; tampered body → throws.

## Fence

`server/package.json`, `package-lock.json`, `server/src/ads/stripePayments.ts` (+test), `server/src/http/adBilling.ts` (+test), the lines in `server/src/app.ts` and `server/src/main.ts`.

## Done check

`timeout 600 npx vitest run --project server server/src/http/adBilling.test.ts server/src/ads`, `npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck`, `timeout 600 npx eslint server` — exit 0.
