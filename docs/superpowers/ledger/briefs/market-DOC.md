# DOC — documentation for ads projects 2–4 (haiku)

Workspace `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-doc`, branch `ads-doc`, base `6cfe902653bc65fe5cce30b3a2c3d0bf34398dae`. Read `market-common.md` first (skip the server-test rules). Docs are Obsidian-flavoured Markdown (wikilinks `[[Note]]`, frontmatter like the existing notes).

Rule: **every sentence you write needs a line of code behind it.** Read the code, not just the spec. While writing, list anything in the code that looks wrong or contradicts the spec — that list is part of your report.

Read: `docs/superpowers/specs/2026-12-01-advertising-2-4-design.md`, `docs/architecture/Advertising.md`, `Server.md`, `Protocol.md`, `Client.md`, `Local Setup.md`, `docs/gdd/` (find the Advertising section with `rg -n "Advertising" docs/gdd`), `README.md` if present, and the code: `server/src/ads/*.ts`, `server/src/http/ad*.ts`, `server/src/game/world.ts`, `server/src/app.ts`, `server/src/main.ts`, `server/src/config.ts`, `server/migrations/005_advertising.sql`, `shared/src/adsApi.ts`, `shared/src/ads.ts`, `shared/src/protocol.ts` (`adsLoaded`), `client/src/render/adView.ts`, `portal/src/**`, root `package.json`.

## Write

1. `docs/architecture/Advertising.md` — replace "Later projects" with the real system: pieces (accounts, creatives + moderation states, campaigns, selection, catalog refresh/versioning, impression pipeline, ledger, Stripe top-ups, refunds, portal), the **impression methodology** written for advertisers (exact rules and numbers from `shared/src/ads.ts`), money units (micros), pacing, the API table (copy from the spec, corrected to the code), env keys (`PUBLIC_URL`, `AD_ADMIN_EMAILS`, `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` — names and meaning only), how to make someone an admin, how to test Stripe locally (Stripe CLI `stripe listen --forward-to localhost:3000/api/ads/stripe/webhook`, mark "(unverified)" for anything you can't confirm in code), and known limits (pull refreshes the catalog on the node that handled it; other nodes within the 30 s refresh; lost impressions on a failed flush are not charged; no email verification).
2. `docs/architecture/Server.md` — routes and background jobs (catalog refresh 30 s, impression flush 60 s), new tables, the new `AppOptions`.
3. `docs/architecture/Protocol.md` — `adsLoaded` client message.
4. `docs/architecture/Client.md` — `AdView.onShown` / report batching.
5. New `docs/architecture/Portal.md` — the portal app: dev URL (`http://localhost:5174/advertise/`), production path `/advertise/`, pages, auth token storage, page contract.
6. `docs/architecture/Local Setup.md` — `npm run dev` now starts the portal; Stripe keys optional.
7. GDD Advertising section — one short paragraph that paid ads are live via the portal (keep the content policy as is).
   Run `npx prettier --write` on the files you touched.

## Fence

`docs/architecture/*.md`, `docs/gdd/*.md` (Advertising section only). No code.

## Done check

`timeout 600 npx prettier --check docs` → exit 0.

## Report

Files, then **"Looks wrong in code"**: each item `path:line — what and why` (or "none").
