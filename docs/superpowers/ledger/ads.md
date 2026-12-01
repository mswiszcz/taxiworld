# Ledger — in-world ads, project 1 (slots + house ads)

Spec: [[2026-12-01-advertising-design]]. Integration branch `feat/ads` (worktree `.claude/worktrees/ads`), base `5242822`.

## Decisions

- User approved the spec and asked for /power-rangers. Advisor: on (user asked to run `/advisor fable`; not confirmed).
- Slot shape is `{ id, kind, position, heading }`; sizes from `AD_FACES` (`shared/src/ads.ts`).
- Creatives are PNG, served at `adCreativeUrl(id)` = `/api/ads/creatives/<id>.png` from `server/ads/<id>.png`.
- `welcome.ads` carries the full assignment; `{ t: "ads", ads }` carries only changed slots. Not a GameEvent (events are distance-filtered).
- `adsLoaded` client message is deferred to project 2 (impressions); not built now.
- OSM advertising nodes come from a separate Overpass query so the main query's cache (and city geometry) does not change.
- Project 1 assignment is clock-derived (no Redis); stored per-map assignment moves to project 2. Spec updated.
- Covent-garden/soho JSONs predate their OSM cache; slots were added to committed geometry. Re-running mapgen on them will change their streets.
- Workers never commit (sandbox blocks git in worktrees). The orchestrator commits.

## Pitfalls (paste into every brief)

- Never symlink `node_modules`; clone with `cp -c -R` from the integration worktree.
- Prefix npm with `npm_config_cache=$TMPDIR/npm-cache`. `tsx` can't open its IPC pipe in the sandbox: use `node --import tsx` or run unsandboxed.
- Done checks include `./node_modules/.bin/prettier --check <files>`, `./node_modules/.bin/eslint <files>` and `./node_modules/.bin/tsc -p <project> --noEmit`.
- Server tests use `ioredis-mock` (`server/src/test/app.ts`).
- No tests for constants or catalogs. Test functions and behaviour.
- World coords: x east, y north; three.js `Vector3(x, height, -y)`; heading 0 = east, CCW.

## Tasks

| #   | Task                                                                                    | Tier         | Depends    | Status                                                 | Next action                                    |
| --- | --------------------------------------------------------------------------------------- | ------------ | ---------- | ------------------------------------------------------ | ---------------------------------------------- |
| C0  | contract: types, protocol, fixtures, empty adSlots                                      | orchestrator | —          | committed 775feb2                                      | none                                           |
| M   | mapgen: slot generation, OSM advertising query, validation, regenerate 4 cities         | opus         | C0         | running (ads-m)                                        | verify                                         |
| A   | house-ad art: 9 PNGs from HTML sources                                                  | opus         | C0         | merged                                                 | none                                           |
| R   | server: rotation (pure) + creatives route                                               | haiku        | C0         | merged 51e5fce                                         | none                                           |
| B   | server: World sends clock-based house ads (welcome + `ads` on round change)             | haiku        | C0, R      | merged                                                 | none                                           |
| P   | shared physics: billboard/post leg collision                                            | haiku        | C0         | merged 0698e42                                         | none                                           |
| V   | client: AdView render + welcome/ads wiring                                              | haiku        | C0         | merged                                                 | none                                           |
| VIS | browser drive-through + Opus visual pass                                                | opus         | M, A, V, B | stopped by user (Chrome instances); no findings landed | redo with one headless session, or user checks |
| F1  | S2-1 billboard angle, S3-4 wall validation, S3-7 exports, regenerate                    | opus         | REV        | running (ads-f1, base c663435)                         | verify                                         |
| F3  | S2-2 city ETag/no-cache + load check, S3-2 static creatives, S3-9, S3-10                | haiku        | REV        | merged                                                 | none                                           |
| F2  | S3-1 shared leg constants, S3-5 per-leg ground, S3-6 party ads buffer test              | haiku        | VIS        | browser drive-through + Opus visual pass               | opus                                           | M, A, V, B | stopped by user (Chrome instances); no findings landed | redo with one headless session, or user checks |
| DOC | docs (GDD Legal + Advertising, City Pipeline, Protocol, Server, Client, Advertising.md) | haiku        | all code   | merged fd3014e                                         | none                                           |
| REV | final review over merged range                                                          | opus         | all        | done; F1–F3 merged                                     | none                                           |

## Worker runs

| #   | Tier  | Kind   | Task                                         | Wall time | Outcome   | Notes                                                                                                                                                                                                                           |
| --- | ----- | ------ | -------------------------------------------- | --------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | haiku | recon  | mapgen + city format                         | ~1 min    | accurate  |                                                                                                                                                                                                                                 |
| 2   | haiku | recon  | server + client hooks                        | ~1 min    | accurate  |                                                                                                                                                                                                                                 |
| 3   | haiku | impl   | P leg collision                              | ~6 min    | clean     | found isBlocked/resolveWalls ignored halfWidth (brief gap: legs would be points); fixed it in fence                                                                                                                             |
| 4   | haiku | impl   | R rotation + route                           | ~8 min    | clean     | strengthened its own traversal test during red-first                                                                                                                                                                            |
| 5   | haiku | impl   | V AdView + wiring                            | ~9 min    | clean     | materials keyed kind:creative (wall polygonOffset) — sensible deviation                                                                                                                                                         |
| 6   | opus  | impl   | A house-ad art                               | ~10 min   | clean     | high quality; render.sh needs agent-browser session opened unsandboxed first                                                                                                                                                    |
| 7   | haiku | impl   | B world house ads                            | ~4 min    | clean     | skipped reading ledger pitfalls (said so); base SHA in common brief contradicted prompt (brief gap)                                                                                                                             |
| 8   | opus  | impl   | M mapgen slots                               | ~20 min   | fixed     | round 1: district cache drift (pre-existing; kept committed geometry), walls too dense (50→100 m). Seam: validate site checks counted P legs → each post blocked itself (brief gap: M and P in parallel); one-line fix at merge |
| 9   | haiku | impl   | DOC                                          | ~4 min    | clean     | found 9 spec/code drifts (all deliberate simplifications); spec aligned at merge                                                                                                                                                |
| 10  | opus  | review | REV final review                             | ~8 min    | —         | S1 0 / S2 2 / S3 10; rejected S3-3 (constant test) and S3-8 (would bust main OSM cache)                                                                                                                                         |
| 11  | haiku | impl   | F3 server review fixes                       | ~8 min    | clean     | scoped not-found handler collided with root; used prefix scope                                                                                                                                                                  |
| 12  | opus  | visual | VIS                                          | ~25 min   | discarded | user stopped it: Chrome windows piling up (timeout 5400 wrapper, headed Chrome for Testing). Brief gap: no "single headless session, close at end" rule                                                                         |
| 13  | opus  | impl   | F1 billboard angle + wall validation + regen | ~12 min   | clean     | geometry identical; billboards 40→35 total                                                                                                                                                                                      |
| 14  | haiku | impl   | F2 shared frames, per-leg ground, party test | ~5 min    | fixed     | committed itself (ok); legs stopped at face bottom per my brief wording (brief gap); orchestrator touch-up merged with a red test hidden by a pipe (orchestrator miss), fixed in b17ed0b                                        |

## Gate

- b17ed0b + ledger: typecheck 0, tests 128 files / 1836 passed, lint clean after ledger format.
- Visual pass not done (stopped by user). Ads not yet seen from the cab.
