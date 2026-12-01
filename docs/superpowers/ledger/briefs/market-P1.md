# P1 — advertiser portal: scaffold, API client, auth pages (haiku)

Workspace `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-p1`, branch `ads-p1`, base `16ca3a069d42f71b689cd08285e87d33cb73bc3e`. Read `market-common.md` first, then the spec sections "Calls" (Portal), "API" and "Portal pages". The server routes do not exist yet; build against the API table and the types in `shared/src/adsApi.ts`.

Read for style: `client/package.json`, `client/vite.config.ts`, `client/tsconfig.json`, `client/vitest.config.ts`, root `package.json`, root `vitest.config.ts`, `client/src/styles.css` (tokens at the top), `eslint.config.js`.

## Build

1. Workspace `portal/`:
   - `package.json`: name `@taxiworld/portal`, private, `"type": "module"`, scripts `dev: vite`, `build: vite build`, `preview: vite preview`; dependency `@taxiworld/shared: "*"`; devDependency `vite` at the exact version the client uses.
   - `vite.config.ts`: `base: "/advertise/"`, `server: { port: 5174, strictPort: true, proxy: { "/api": "http://localhost:3000" } }`.
   - `tsconfig.json` like the client's without three; `vitest.config.ts` with `test: { name: "portal", environment: "node" }`.
   - `index.html` (title "Taxiworld Ads"), `public/fonts/lilita-one-latin.woff2` copied from `client/public/fonts/`.
   - Root `package.json`: add `"portal"` to workspaces; append `&& tsc -p portal --noEmit` to `typecheck`; `dev` runs server, client and portal (`concurrently -k -n server,client,portal … "npm run dev -w portal"`); `build` builds client then portal. Root `vitest.config.ts`: add the portal project. Run `npm_config_cache=$TMPDIR/npm-cache timeout 600 npm install` once so the lockfile knows the workspace; report if it is denied.
2. `portal/src/api.ts`:
   ```ts
   export class ApiError extends Error { constructor(readonly status: number, message: string) }
   export interface TokenStore { get(): string | null; set(token: string | null): void } // localStorage key "taxiworld.ads.token", wrapped in try/catch
   export function createApi(fetchFn: typeof fetch, tokens: TokenStore): Api
   ```
   `Api` has one typed method per row of the spec API table except the webhook and the public creative file: `signup, login, logout, me, uploadCreative(kind, name, file: Blob), creatives, creativePreview(id): Promise<Blob>` (previews need the token, so no plain URL), `createCampaign, campaigns, updateCampaign(id, patch), campaignReport(id), checkout(amountPence), ledger, adminCreatives(status), approveCreative(id), rejectCreative(id, note), pullCreative(id, note), adminAdvertisers, refund(id, amountPence, requestId)`. Paths, methods and bodies exactly as the table; upload sends the Blob with `content-type: image/png` and `kind`/`name` as URL-encoded query. Every call sends `authorization: Bearer <token>` when a token exists. Non-2xx → `ApiError(status, body.error ?? "Request failed")`; 401 also clears the token. `signup`/`login` store the returned token; `logout` clears it even if the request fails. 204 → `undefined`.
3. `portal/src/router.ts`: `type Route = { page: "login" | "signup" | "terms" | "creatives" | "campaigns" | "campaignNew" | "billing" | "admin" } | { page: "campaign"; id: string } | { page: "notFound" }`; `parseRoute(hash: string): Route` (`""`/`#`/`#/` → creatives; `#/billing?paid=1` → billing, query ignored; unknown → notFound). `PUBLIC_PAGES = ["login", "signup", "terms"]`.
4. `portal/src/money.ts`: `formatMicros(micros) → "£12.34"` (round half up to pence, negative as "−£1.20"), `formatPence(pence)`, `poundsToPence(input: string): number | null` (accepts "20", "20.5", "20.50", rejects >2 decimals, negatives, empty).
5. `portal/src/dom.ts`: `h(tag, attrs?, ...children: (Node | string | null)[])` creating elements with `textContent` for strings. Never use `innerHTML` with any server data (company, names, review notes are user input).
6. `portal/src/main.ts` + `portal/src/styles.css`: shell with a top bar ("Taxiworld Ads", nav: Creatives, Campaigns, Billing, Admin only when `me.admin`, balance, Log out), page outlet, `hashchange` routing; logged-out users are sent to `#/login` except public pages; logged-in users visiting login/signup go to `#/creatives`. Page contract (other tasks implement pages against it):
   ```ts
   export interface PageContext {
     api: Api;
     me: AdvertiserView | null;
     navigate(hash: string): void;
     refreshMe(): Promise<void>;
   }
   export type Page = (root: HTMLElement, ctx: PageContext, route: Route) => void | Promise<void>;
   ```
   in `portal/src/page.ts`. Pages: `pages/login.ts`, `pages/signup.ts` (email, company, password, terms checkbox linking `#/terms`, shows server error text), `pages/terms.ts` (advertiser terms: ads are reviewed before going live; banned categories exactly: gambling, alcohol, tobacco and vaping, adult content, political content, weapons, anything aimed at children; prepaid CPM, balance refundable on request; impressions counted by the server per the published methodology). Stubs `pages/creatives.ts`, `pages/campaigns.ts`, `pages/campaign.ts`, `pages/billing.ts`, `pages/admin.ts`, each exporting a `Page` that renders only an `h1` (later tasks replace them).
   Styling: reuse the client tokens (`--night`, `--panel`, `--taxi`, `--ink`, `--muted`, `--line`, `--stop`, `--go`) and Lilita One for headings only; body text system-ui; readable forms (labels above inputs, 44 px min touch targets, visible focus ring); mobile ≥ 360 px wide without horizontal scroll; errors in `role="alert"`.

## Tests (`portal/src/*.test.ts`, node environment, fake `fetch`)

api: bearer header sent; signup stores token; 401 clears token; error body text surfaces in `ApiError`; upload sends query + content type; logout clears token on network failure; 204 handled. router: every route incl. `#/campaigns/<uuid>` and query string. money: formatting and parsing edge cases.

## Fence

`portal/**`, root `package.json`, `package-lock.json`, root `vitest.config.ts`.

## Done check

`timeout 600 npx vitest run --project portal`, `npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck`, `timeout 600 npx eslint portal`, `timeout 600 npx prettier --check portal package.json`, `npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run build -w portal` — exit 0.
