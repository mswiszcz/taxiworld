# P2 — portal: creatives + campaigns pages (haiku)

Workspace `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-p2`, branch `ads-p2`, base `0beffe22049bb85d97c44d998594ff0c8b401bec`. Read `market-common.md` first, then spec "API", "Creative and campaign rules", "Portal pages".

Read: `portal/src/page.ts`, `portal/src/api.ts`, `portal/src/dom.ts`, `portal/src/money.ts`, `portal/src/router.ts`, `portal/src/main.ts`, `portal/src/styles.css`, `portal/src/pages/login.ts` (style reference).

## Build (replace the stubs)

1. `pages/creatives.ts`: upload form (name, kind select showing required pixel size from `AD_FACES[kind].pixels` and the face size in metres, file input `accept="image/png"`), client-side check of PNG size before upload (read `naturalWidth/Height` via an `Image` from `URL.createObjectURL`; mismatch → inline error with the same wording as `AD_ERRORS.wrongSize`; revoke the object URL); submit disables the button while uploading; server errors shown in `role="alert"`. List of own creatives as cards: thumbnail from `api.creativePreview(id)` (object URL, revoked when the page is left — keep a cleanup list returned to main or revoke on next render), name, kind, status badge (pending/approved/rejected/pulled), review note for rejected/pulled. Empty state text: "No creatives yet. Upload one to start a campaign."
2. `pages/campaigns.ts`: table/list of campaigns (name, status, CPM `formatPence`, spent / budget `formatMicros`, markets or "All markets", dates) linking to `#/campaigns/<id>`; "New campaign" link to `#/campaigns/new`; empty state.
3. `pages/campaign.ts` handles both `campaignNew` and `campaign` routes: form (name, markets checkboxes from `PUBLIC_CITIES` — none checked = all, start/end date inputs, total budget £, optional daily budget £, CPM £ with min `AD_FLOOR_CPM_PENCE`, creative multi-select of own creatives grouped by kind with status shown, status active/paused) using `poundsToPence`; create → navigate to the new campaign; edit sends only changed fields (`updateCampaign`). For an existing campaign also a report table from `campaignReport` (day, market, impressions, cost) with totals, and a note: "Impressions are counted by the server when a player's cab sees the ad for at least one second; see the methodology."
4. Pure helpers that the pages use go in `portal/src/campaignForm.ts`: `campaignInputFrom(values: FormValues): { input: CampaignInput } | { error: string }` and `campaignPatchFrom(original: CampaignView, values: FormValues): CampaignPatch | null` (null = nothing changed). Validate with `campaignInputSchema` / `campaignPatchSchema` from shared and surface the first issue message.

Rules: never `innerHTML` with server data; every input has a `<label>`; buttons ≥ 44 px; works at 360 px width; use only existing CSS tokens/classes from `styles.css`, add new classes prefixed `pc-` at the end of `styles.css`.

## Tests (`portal/src/campaignForm.test.ts`)

Valid input → micros/pence correct; empty daily budget → null; bad pounds string → error; end before start → error text; patch with no changes → null; patch only changed fields; creativeIds change detected regardless of order.

## Fence

`portal/src/pages/creatives.ts`, `campaigns.ts`, `campaign.ts`, `portal/src/campaignForm.ts` (+test), append-only to `portal/src/styles.css`.

## Done check

`timeout 600 npx vitest run --project portal`, `timeout 600 npx tsc -p portal --noEmit`, `timeout 600 npx eslint portal`, `timeout 600 npx prettier --check portal`, `npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run build -w portal` — exit 0.
