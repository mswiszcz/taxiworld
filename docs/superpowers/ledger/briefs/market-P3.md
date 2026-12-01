# P3 — portal: billing + admin pages (haiku)

Workspace `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-p3`, branch `ads-p3`, base `0beffe22049bb85d97c44d998594ff0c8b401bec`. Read `market-common.md` first, then spec "API" (billing, admin rows), "Payments", "Portal pages".

Read: `portal/src/page.ts`, `portal/src/api.ts`, `portal/src/dom.ts`, `portal/src/money.ts`, `portal/src/router.ts`, `portal/src/main.ts`, `portal/src/styles.css`, `portal/src/pages/login.ts`.

## Build (replace the stubs)

1. `pages/billing.ts`: current balance (`formatMicros(me.balanceMicros)`, refreshed via `ctx.refreshMe()` on load); top-up form (amount in £, `poundsToPence`, min/max from `AD_MIN_TOPUP_PENCE`/`AD_MAX_TOPUP_PENCE` shown in the hint) → `api.checkout` → `window.location.assign(url)`; 503 shows "Payments are not available yet." When the hash has `paid=1`, show "Payment received. Your balance updates as soon as Stripe confirms it." and refresh once after 3 s. Ledger table (date, reason label: Top-up / Impressions / Refund, amount signed `formatMicros`). Empty state.
2. `pages/admin.ts` (if `!ctx.me?.admin` render "Admins only." and stop): tabs Review queue / Live / Advertisers.
   - Review queue: `adminCreatives("pending")`, each card with preview (`creativePreview`), name, kind, company, email, Approve button, Reject with a required reason textarea. Live: `adminCreatives("approved")` with Pull + required reason. Buttons disable while their request runs; on success remove the card; errors in `role="alert"` on the card. Before Pull, `confirm("Pull this creative from every city now?")`.
   - Advertisers: list (company, email, balance, joined) with a Refund form per row: amount £, confirm dialog "Refund £X to <company>? This sends money back through Stripe and cannot be undone.", `requestId = crypto.randomUUID()` generated once per form submission attempt and reused on retry after a 502 (keep it until success or the amount changes); show result.
3. Pure helpers in `portal/src/adminActions.ts`: `refundRequestState` (holds amount + requestId; new id only when amount changes or after success) and `ledgerLabel(reason)`. Unit-test them.

Rules: never `innerHTML` with server data (company, email, names, notes are user input); labels on every input; 44 px targets; 360 px width; new classes prefixed `pa-` appended to `styles.css`.

## Tests (`portal/src/adminActions.test.ts`)

Same amount retry keeps requestId; changed amount → new id; after success → new id; ledger labels.

## Fence

`portal/src/pages/billing.ts`, `portal/src/pages/admin.ts`, `portal/src/adminActions.ts` (+test), append-only to `portal/src/styles.css`.

## Done check

Same as P2: portal vitest, `tsc -p portal`, eslint, prettier, portal build — exit 0.
