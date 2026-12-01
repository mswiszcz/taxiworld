# Ledger — in-world ads, project 1 (slots + house ads)

Spec: [[2026-12-01-advertising-design]]. Integration branch `feat/ads` (worktree `.claude/worktrees/ads`), base `5242822`.

## Decisions

- User approved the spec and asked for /power-rangers. Advisor: on (user asked to run `/advisor fable`; not confirmed).
- Slot shape is `{ id, kind, position, heading }`; sizes from `AD_FACES` (`shared/src/ads.ts`).
- Creatives are PNG, served at `adCreativeUrl(id)` = `/api/ads/creatives/<id>.png` from `server/ads/<id>.png`.
- `welcome.ads` carries the full assignment; `{ t: "ads", ads }` carries only changed slots. Not a GameEvent (events are distance-filtered).
- `adsLoaded` client message is deferred to project 2 (impressions); not built now.
- OSM advertising nodes come from a separate Overpass query so the main query's cache (and city geometry) does not change.
- Workers never commit (sandbox blocks git in worktrees). The orchestrator commits.

## Pitfalls (paste into every brief)

- Never symlink `node_modules`; clone with `cp -c -R` from the integration worktree.
- Prefix npm with `npm_config_cache=$TMPDIR/npm-cache`. `tsx` can't open its IPC pipe in the sandbox: use `node --import tsx` or run unsandboxed.
- Done checks include `./node_modules/.bin/prettier --check <files>`, `./node_modules/.bin/eslint <files>` and `./node_modules/.bin/tsc -p <project> --noEmit`.
- Server tests use `ioredis-mock` (`server/src/test/app.ts`).
- No tests for constants or catalogs. Test functions and behaviour.
- World coords: x east, y north; three.js `Vector3(x, height, -y)`; heading 0 = east, CCW.

## Tasks

| #   | Task                                                                                    | Tier         | Depends    | Status    | Next action |
| --- | --------------------------------------------------------------------------------------- | ------------ | ---------- | --------- | ----------- |
| C0  | contract: types, protocol, fixtures, empty adSlots                                      | orchestrator | —          | committed | none        |
| M   | mapgen: slot generation, OSM advertising query, validation, regenerate 4 cities         | opus         | C0         | todo      | dispatch    |
| A   | house-ad art: 9 PNGs from HTML sources                                                  | opus         | C0         | todo      | dispatch    |
| R   | server: rotation (pure) + creatives route                                               | haiku        | C0         | todo      | dispatch    |
| B   | server: AdBoard (Redis store, lock, pub/sub) + world/lobby/party/app wiring             | opus         | C0, R      | todo      | after R     |
| P   | shared physics: billboard/post leg collision                                            | haiku        | C0         | todo      | dispatch    |
| V   | client: AdView render + welcome/ads wiring                                              | haiku        | C0         | todo      | dispatch    |
| VIS | browser drive-through + Opus visual pass                                                | opus         | M, A, V, B | todo      | —           |
| DOC | docs (GDD Legal + Advertising, City Pipeline, Protocol, Server, Client, Advertising.md) | haiku        | all code   | todo      | —           |
| REV | final review over merged range                                                          | opus         | all        | todo      | —           |

## Worker runs

| #   | Tier  | Kind  | Task                  | Wall time | Outcome  | Notes |
| --- | ----- | ----- | --------------------- | --------- | -------- | ----- |
| 1   | haiku | recon | mapgen + city format  | ~1 min    | accurate |       |
| 2   | haiku | recon | server + client hooks | ~1 min    | accurate |       |
