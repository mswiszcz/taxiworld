---
title: Local Setup
tags:
  - setup
---

# Local Setup

1. `npm install` at the repo root.
2. Create `.env` from `.env.example`. `DATABASE_URL` and `REDIS_URL` are required; `decima env` writes the Postgres line for this project.
3. `npm run dev` — server on `:3000` (loads the root `.env`, runs migrations at startup), client on `:5173` proxying `/api` and `/ws` to the server, and the advertiser portal on `:5174` proxying `/api` to the server.
   - Portal: `http://localhost:5174/advertise/`. Sign up there to create an advertiser account. See [[Portal]].
   - Stripe keys are optional. Without `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` the server starts (with them, `PUBLIC_URL` is required too), and top-ups and refunds answer 503. See [[Advertising#Environment]].
4. Open `http://localhost:5173`, create an account, pick a car, optionally edit your persona, press **Drive**, then **Enter** to start a shift.
5. Optional, `WORLD_WORKERS`: how many worker threads run the game worlds. Unset is fine: it defaults to your core count minus one (at most 8). Set `WORLD_WORKERS=0` to run every world on the main thread, which is easier to debug with a single process or a debugger attached. See [[Server#World hosts]].
6. Optional, `CITY_EVENTS_DAY=YYYY-MM-DD`: pins the server's day to a UTC date, for testing one day's events. Unset means the real date. A malformed date stops startup.
7. Optional, for the portal builds ([[CrazyGames]], [[Poki]]): add these keys to `.env`. All are optional, and without them the server behaves as before.
   - `CORS_ORIGINS`: allowed origins, e.g. `http://localhost:8080` to try a portal zip locally. A portal embed from an allowed origin also turns on the ad bonus.
   - `CRAZYGAMES_GAME_ID`: turns on `/api/auth/crazygames`.
   - `TRUST_PROXY`: `true`, `false` or proxy IPs/CIDRs, only behind a reverse proxy.
   - `VITE_SERVER_URL` is not a server key: it is read when the client is built (`VITE_SERVER_URL=http://localhost:3000 npm run build:crazygames`).

> [!warning] Redis on Decima
> Decima's shared Redis requires a password and `decima env` emits no `REDIS_URL` for host runs. Inside a Decima box it is provided; on the host point `REDIS_URL` at a Redis you control.

> [!note] Claude Code sandbox
> `tsx` cannot open its IPC pipe inside the sandbox and `~/.npm` is read-only there — see `CLAUDE.md`. Run the dev server outside the sandbox. To run the gate and the browser off the Mac, see [[Remote Offload]].

## Dev camera

To look at a city without the server: `npm run dev -w client`, then open `http://localhost:5173/dev/camera.html?city=london&x=0&y=0&h=40&yaw=0&pitch=-20`. It needs no `.env`, Postgres or Redis. Fly with WASD, Q/E and mouse drag; the URL follows the camera. Parameters and the agent workflow: [[Client#Dev camera]].

## The CrazyGames build locally

1. Start the server with `CORS_ORIGINS=http://localhost:8080` and a `CRAZYGAMES_GAME_ID`.
2. `VITE_SERVER_URL=http://localhost:3000 npm run build:crazygames` writes `dist/taxiworld-crazygames.zip`.
3. Unpack it and serve the folder on port 8080 with any static file server, then open `http://localhost:8080/`. The SDK treats `localhost` as its local environment (demo ads).

The page and flags (`?useLocalSdk=true`, `?user_response=…`) are in [[CrazyGames#Local testing]]. `npm run dev -w client -- --mode crazygames` runs the same mode on `:5173` through the Vite proxy, without the double-coins offer.

## The Poki build locally

Same steps with `VITE_SERVER_URL=http://localhost:3000 npm run build:poki` (writes `dist/taxiworld-poki.zip`) and no game id. Details and the `?pokiLogging=1` flag: [[Poki#Local testing]].

See [[Server]], [[Client]], [[City Pipeline]].
