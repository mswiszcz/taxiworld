---
title: Local Setup
tags:
  - setup
---

# Local Setup

1. `npm install` at the repo root.
2. Create `.env` from `.env.example`. `DATABASE_URL` and `REDIS_URL` are required; `decima env` writes the Postgres line for this project.
3. `npm run dev` — server on `:3000` (loads the root `.env`, runs migrations at startup), client on `:5173` proxying `/api` and `/ws` to the server.
4. Open `http://localhost:5173`, create an account, pick a car and driver, press **Drive**, then **Enter** to start a shift.

> [!warning] Redis on Decima
> Decima's shared Redis requires a password and `decima env` emits no `REDIS_URL` for host runs. Inside a Decima box it is provided; on the host point `REDIS_URL` at a Redis you control.

> [!note] Claude Code sandbox
> `tsx` cannot open its IPC pipe inside the sandbox and `~/.npm` is read-only there — see `CLAUDE.md`. Run the dev server outside the sandbox.

See [[Server]], [[Client]], [[City Pipeline]].
