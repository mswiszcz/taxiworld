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
7. Optional, for the [[Poki]] build: add these keys to `.env`. All are optional, and without them the server behaves as before.
   - `CORS_ORIGINS`: allowed origins, e.g. `http://localhost:8080` to try the Poki zip locally. A portal embed from an allowed origin also turns on the ad bonus.
   - `TRUST_PROXY`: `true`, `false` or proxy IPs/CIDRs, only behind a reverse proxy.
   - `VITE_SERVER_URL` is not a server key: it is read when the client is built (`VITE_SERVER_URL=http://localhost:3000 npm run build:poki`).

> [!warning] Redis on Decima
> Decima's shared Redis requires a password and `decima env` emits no `REDIS_URL` for host runs. Inside a Decima box it is provided; on the host point `REDIS_URL` at a Redis you control.

> [!note] Claude Code sandbox
> `tsx` cannot open its IPC pipe inside the sandbox and `~/.npm` is read-only there — see `CLAUDE.md`. Run the dev server outside the sandbox. To run the gate and the browser off the Mac, see [[Remote Offload]].

## Dev camera

To look at a city without the server: `npm run dev -w client`, then open `http://localhost:5173/dev/city-editor.html?city=london&x=0&y=0&h=40&yaw=0&pitch=-20` (legacy `/dev/camera.html` redirects there). It needs no `.env`, Postgres or Redis. Fly with WASD, Q/E and mouse drag; press `H` to hide UI/overlays; the URL follows the camera. Parameters and the agent workflow: [[Client#Dev camera]].

## The Poki build locally

1. Start the server with `CORS_ORIGINS=http://localhost:8080`.
2. `VITE_SERVER_URL=http://localhost:3000 npm run build:poki` writes `dist/taxiworld-poki.zip`.
3. Unpack it and serve the folder on port 8080 with any static file server, then open `http://localhost:8080/?pokiLogging=1`. The SDK runs in debug mode on `localhost` (placeholder ads).

`npm run dev -w client -- --mode poki` runs the same mode on `:5173` through the Vite proxy, without the double-coins offer. Details: [[Poki#Local testing]].

See [[Server]], [[Client]], [[City Pipeline]].
