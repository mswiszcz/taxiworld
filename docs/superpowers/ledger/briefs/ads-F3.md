# Task F3 — server review fixes

Workspace: /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-f3 (branch ads/f3). Base: given in your prompt. Read `ads-common.md` (ignore its base SHA) and findings S2-2, S3-2, S3-9 and S3-10 in `ads-review.md` next to this file.

## 1. City JSON revalidation (S2-2)

- `server/src/http/public.ts` `GET /api/cities/:id` sends `cache-control: public, max-age=3600` today. Change it to `cache-control: no-cache` plus a strong `ETag`, which is the sha1 hex of the exact response body, in quotes. When the request's `If-None-Match` equals the ETag, reply `304` with no body.
- Compute the hash once per city, where `server/src/cities/cityStore.ts` loads and caches the city (read it), not on every request.
- In `cityStore.ts`, a loaded city whose `adSlots` is not an array fails the load loudly. Use the same failure path an unreadable or invalid file already uses (read how load errors are handled and logged).
- Tests: the response has an ETag and `no-cache`; a matching `If-None-Match` gets a 304 with an empty body; a non-matching one gets a 200; a city file without `adSlots` fails to load through the existing error path.

## 2. Serve creatives with @fastify/static (S3-2)

- Replace the hand-written handler in `server/src/http/adCreatives.ts` with `fastifyStatic`, registered with `root: directory`, `prefix: "/api/ads/creatives/"`, `decorateReply: false`, `wildcard: false` or an `allowedPath`, `maxAge` of one day, and `immutable: false`. Requests for files whose name isn't `<id>.png` with `<id>` matching `AD_CREATIVE_ID` must 404 as `{ error: "notFound" }`. `buildApp` has a not-found handler that serves `index.html` for non-`/api/` GETs, so check that `/api/` 404s keep their JSON shape.
- Rename to `registerAdCreativeRoutes`. Keep it async only if `app.register` needs awaiting.
- `server/ads/` holds only PNGs and `.gitkeep`, and `.gitkeep` must not be served (the id regex rejects it, so check it 404s).
- Keep every existing test in `adCreatives.test.ts` passing (they test behaviour). Add an ETag/304 test.

## 3. Rotation (S3-10)

`server/src/ads/rotation.ts`: rounds are never negative (`Date.now()`-derived). Use a plain `%` and remove the negative-round tests.

## 4. render.sh (S3-9)

`tools/adart/render.sh` closes its agent-browser session at the end (`agent-browser --session "$SESSION" close`), and also on error via an EXIT trap.

## Fence

`server/src/http/public.ts` (+ its tests, likely `api.test.ts`), `server/src/cities/cityStore.ts` (+ test), `server/src/http/adCreatives.ts`, `adCreatives.test.ts`, `server/src/app.ts` (rename only), `server/src/ads/rotation.ts`, `rotation.test.ts`, `tools/adart/render.sh`, `docs/architecture/Server.md` (update the creatives and cities route rows).

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-f3
timeout 600 ./node_modules/.bin/vitest run --project server
timeout 600 ./node_modules/.bin/tsc -p server --noEmit
./node_modules/.bin/eslint server/src
./node_modules/.bin/prettier --check server/src docs/architecture
```
