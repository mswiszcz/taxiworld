# Task DOC — document in-world ads (project 1)

Workspace: /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-doc (branch ads/doc), base 354ecdcc7520952b2864366a57a60b175af3aa5b. Read `ads-common.md` next to this file (ignore its base SHA).

Docs are Obsidian-flavoured Markdown (wikilinks `[[Note#Heading]]`, callouts). Match the style of the files you edit. Rule: every sentence you write needs a line of code behind it. Read the code first. List anything in the code that looks wrong instead of documenting around it.

Code to read: `shared/src/ads.ts`, `AdSlot` in `shared/src/city.ts`, `ServerMessage`/`WelcomeMessage` in `shared/src/protocol.ts`, `shared/src/physics.ts` `addAdSlot`, `tools/mapgen/adSlots.ts`, `tools/mapgen/overpass.ts`, `tools/mapgen/validate.ts` (ad checks), `server/src/ads/*`, `server/src/http/adCreatives.ts`, `server/src/game/world.ts` (rotateAds), `client/src/render/adView.ts`, `tools/adart/render.sh`, the spec `docs/superpowers/specs/2026-12-01-advertising-design.md`.

## Edits

1. `docs/gdd/Game Design Document.md` Legal: replace the bullet "No real brands, logos or product markings anywhere: not as destinations, not on billboards, not on props..." with: no unlicensed brands, logos or product markings as destinations or props; paid ads appear only on ad slots, only from advertisers who accepted our advertiser terms, and only after review. Keep the landmarks sentence. Add a new GDD section **Advertising** (place it near other world/monetisation sections): what players see (billboards, posts, wall murals, house ads rotating every 3 minutes), the content policy (banned categories from the spec), and that paid campaigns come in later projects (link the spec).
2. `docs/architecture/City Pipeline.md`: `adSlots` — kinds, placement rules and numbers as implemented in `tools/mapgen/adSlots.ts` (read the constants), the separate Overpass advertising query, validation checks, ids unique per file. Add the warning: covent-garden and soho JSONs were built from an older OSM download than the cache now holds; re-running mapgen on them changes their streets.
3. `docs/architecture/Protocol.md`: `welcome.ads` (full assignment, `[slotId, creativeId][]`) and the server→client `ads` message (changed slots only, sent to every client of the world, not distance-filtered).
4. `docs/architecture/Server.md`: house-ad rotation in World (clock round, `AD_ROTATION_MS`, all worlds agree without coordination), `GET /api/ads/creatives/:file` (id regex, 404s, cache header), `server/ads/` directory.
5. `docs/architecture/Client.md`: AdView (frames, faces per creative, texture cache, placeholder, partial apply).
6. New `docs/architecture/Advertising.md`: overview linking all of the above, slot formats table from `AD_FACES`, how to add or re-render a house creative (`tools/adart/*.html` + `render.sh`, opening the agent-browser session first), and "Later projects" (campaigns, impressions, portal, payments) linking the spec. Add it to `docs/index.md` where architecture notes are listed.

## Fence

Only the docs files above.

## Done check

`./node_modules/.bin/prettier --check docs` → clean. Report every code oddity you noticed.
