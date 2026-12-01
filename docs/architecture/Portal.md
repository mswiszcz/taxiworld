---
tags:
  - architecture
  - advertising
  - portal
aliases:
  - Advertiser portal
---

# Portal

The advertiser portal in `portal/` is where advertisers sign up, upload creatives, run campaigns, top up their balance and read reports. It is a vanilla TypeScript Vite app, like the [[Client]]: no framework, hash routing, DOM built with the `h` helper in `portal/src/dom.ts`. The server side is described in [[Advertising]].

## Running it

| Mode       | URL                                | How it is served                                                                                                                                                                                                              |
| ---------- | ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dev        | `http://localhost:5174/advertise/` | Vite on port 5174 (`strictPort`), base `/advertise/`, `/api` proxied to `http://localhost:3000` (`portal/vite.config.ts`). `npm run dev` at the repo root starts it with the server and client.                               |
| Production | `<PUBLIC_URL>/advertise/`          | The Fastify server serves `portal/dist` under `/advertise` when `NODE_ENV=production` and the directory exists (`server/src/main.ts`, `server/src/app.ts`). Build with `npm run build -w portal` or the root `npm run build`. |

## Pages

Hash routes, parsed by `parseRoute` in `portal/src/router.ts`:

| Hash              | Page                                | Who sees it                                                                           |
| ----------------- | ----------------------------------- | ------------------------------------------------------------------------------------- |
| `#/login`         | Log in                              | Logged-out users. Logged-in users go to creatives.                                    |
| `#/signup`        | Sign up                             | Logged-out users. Logged-in users go to creatives.                                    |
| `#/terms`         | Advertiser terms and content policy | Everyone.                                                                             |
| `#/creatives`     | Creatives list and upload           | Logged-in advertisers. The default route.                                             |
| `#/campaigns`     | Campaign list                       | Logged-in advertisers.                                                                |
| `#/campaigns/new` | New campaign form                   | Logged-in advertisers.                                                                |
| `#/campaigns/:id` | Edit campaign and report            | Logged-in advertisers, owners only (the server answers 404 otherwise).                |
| `#/billing`       | Balance, top-up, ledger             | Logged-in advertisers.                                                                |
| `#/admin`         | Review queue and advertisers        | Admins only. The nav item is hidden for others, and the route redirects to creatives. |

Any other hash, or a path with extra segments, shows "Page not found" (`portal/src/main.ts`).

Logged-out users are redirected to `#/login` on every route except login, signup and terms (`redirectTarget` in `portal/src/main.ts`).

## Auth

- The advertiser token is stored in `localStorage` under `taxiworld.ads.token` (`portal/src/api.ts`). Every request sends it as `Authorization: Bearer`.
- A `401` response clears the stored token. Log out does the same and calls `POST /api/ads/auth/logout`.
- Reads and writes to storage are wrapped in try/catch (`localTokenStore`). A read that fails returns no token, so the user sees the login page. A write that fails is ignored, so the session lasts only until reload.
- Advertiser sessions live in Redis on the server (see [[Advertising#Accounts and admins]]). Player tokens are rejected by the `/api/ads` guards.

## Page contract

Every page is a function in `portal/src/pages/`:

```ts
type Page = (root: HTMLElement, ctx: PageContext, route: Route) => void | Promise<void>;
```

- `root` is the element the page renders into.
- `ctx` carries `api` (the typed client from `portal/src/api.ts`), `me` (the signed-in advertiser or `null`), `navigate(hash)` and `refreshMe()`.
- `route` is the parsed route. Pages that take an id (`campaign`) read it from here.
- Pages are registered in the `PAGES` map in `portal/src/main.ts`. Adding a route means adding it to `Route` in `router.ts` and to `PAGES`.
- A new render cancels the previous one through a render counter, so a slow response never paints over a newer page.

Money on screen comes from `formatMicros` in `portal/src/money.ts`. Amounts are micros on the wire and pence in forms.
