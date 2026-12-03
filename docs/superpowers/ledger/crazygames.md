# Ledger: CrazyGames portal build

Spec: [[2026-12-03-crazygames-design]]. SDK reference: [[2026-12-03-crazygames-sdk-reference]]. Integration branch `feat/crazygames` (worktree `.claude/worktrees/feat/crazygames`), base `52e9a11`.

## Decisions

- Taken with the user (2026-12-03), recorded in the spec:
  - Build flag on main.
  - Auto-created account per CrazyGames user.
  - Ad formats: midgame, rewarded double coins, and banners.
  - House-only billboards.
  - The server URL and CORS origins come from settings.
  - Scope is Full Launch, delivered as a zip plus a checklist.
- Workers never commit, because the sandbox blocks git in worktrees. The orchestrator commits.
- Measured on `52e9a11`:
  - The web client build is 3.6 MB (`three` chunk 633 KB, app chunk 616 KB).
  - The city JSON is fetched at runtime and is about 1 MB.
  - That is well under the 20 MB mobile limit.
- Client physics already run on a fixed `TICK_DT` accumulator (`match.ts:903`), so the refresh-rate requirement is met.
- `Escape` opens the menu (`input/mapping.ts:36`). CrazyGames asks to avoid Escape, so add `KeyP` as a second menu key in every build. Key codes are physical, so AZERTY already works.

## Pitfalls (paste into every brief)

- Never symlink `node_modules`. Clone it with `cp -c -R` from the integration worktree.
- Prefix npm with `npm_config_cache=$TMPDIR/npm-cache`. `tsx` can't open its IPC pipe in the sandbox, so use `node --import tsx` or run it unsandboxed.
- The done check covers:
  - `./node_modules/.bin/prettier --check <files>`
  - `./node_modules/.bin/eslint <files>`
  - `./node_modules/.bin/tsc -p <project> --noEmit`
  - the scoped vitest
- `server/src/test/database.ts` `reset()` must TRUNCATE every new table.
- Server tests use `ioredis-mock` and PGlite (`server/src/test/app.ts`, `database.ts`).
- Client tests run in node with no DOM. Put logic in pure modules and test those.
- No tests for constants, catalogs, zod schemas or configuration. Test behaviour.
- The web build must behave exactly as before when no new env is set. Existing tests pass unmodified unless the spec changes the shape they pin.
- No comments explaining why. Self-explanatory code. Never put `.env` in a command.

## Tasks

| #   | Task                                                                                                 | Tier   | Depends  | Status                                    | Next action                                                         |
| --- | ---------------------------------------------------------------------------------------------------- | ------ | -------- | ----------------------------------------- | ------------------------------------------------------------------- |
| S1  | server accounts: migration 006, `/api/auth/crazygames`, CORS + WS origin, config                     | opus   | —        | merged f1e2384                            | none                                                                |
| S2  | protocol `hello.platform`, ad-bonus claim token + `/api/wallet/ad-bonus`, `HOUSE_CREATIVES` → shared | opus   | —        | merged 3ae3143                            | none                                                                |
| C1  | client foundation: platform seam + SDK loader, `serverUrl`, vite mode, build+zip script              | opus   | —        | merged ce7145c                            | none                                                                |
| C2  | client: gameplay events, mute, midgame/rewarded/banners, house-only billboards, ad blocker overlay   | opus   | S2, C1   | merged 7e2612d                            | none                                                                |
| C3  | client: CrazyGames accounts, rooms/invites/instant MP, touch/fullscreen, `KeyP`                      | opus   | S1, C1   | merged cc1e25f                            | none                                                                |
| DOC | docs per the spec                                                                                    | sonnet | all code | merged 4e3b2a2                            | small update after F3 (billboards, local sign-in = guest, verified) |
| R   | final review                                                                                         | opus   | all      | done (halfway 5f65a75 via F1, final → F3) | none                                                                |

- Merge of S1+S2: the ad bonus is gated on `options.crazyGames` (set when `CRAZYGAMES_GAME_ID` is set); S2's `adBonus` flag was removed.
- `.env.example` cannot be read or edited in the sandbox. Ask the user to add `CORS_ORIGINS=` and `CRAZYGAMES_GAME_ID=`.
- Halfway review (opus) over `d1388a7..f1e2384` is running.

| F1 | server fixes from halfway review (spoofed platform, TRUST_PROXY, 503 key outage, exp, wildcard, claim restore, rename) | opus | S1,S2 | merged 5f65a75 | none |
| F2 | client follow-ups (ad timeout, wording, Esc/P hint, AdView options) | sonnet | C2,C3 | merged c3f1691 | none |
| F3 | smoke blocker (adsLoaded > 1 KiB in house-only) + final review findings | opus | all | running | wait for report |

- Smoke test (orchestrator, zip served on :5297, server :3297): garage, SDK local env, banner, guest auto-name, Log in link OK; local demo token → 401 → guest (expected). Driving broke: house-only client sent a 7.5 KB `adsLoaded`, server maxPayload 1 KiB kills the socket. Web build against the same server was fine. → F3.

| F4 | results banner as a horizontal slot inside the card | sonnet | F3 | merged e89bd85 | none |

- Gate at `e89bd85` (clean detached checkout): 182 files / 2893 tests pass, lint and typecheck clean.
- Smoke test 2 (zip at `e89bd85`): garage, guest auto-name, Log in link, garage banner; Drive → loading start/stop → gameplay start, no payload errors; shift end → gameplay stop → midgame overlay → results card with filled 474×60 banner. Double coins not exercised (zero-earning idle shift); it is covered by unit and route tests.

## Follow-ups (not in this plan)

- Garage layout clips at the CrazyGames test size 907×510 (and smaller). It is pre-existing: the web build clips the same way. Needs a design pass before submission.
- `.env.example`: add `CORS_ORIGINS=`, `CRAZYGAMES_GAME_ID=`, `TRUST_PROXY=` (the sandbox blocks the file).
- Privacy notice for new players (CrazyGames asks when collecting data beyond SDK events).
- Covers, preview videos and the Developer Portal submission (see [[CrazyGames#Upload checklist]]).

## Worker runs

| #   | Tier   | Kind   | Task              | Wall time | Outcome  | Notes                                                                                                                              |
| --- | ------ | ------ | ----------------- | --------- | -------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| 1   | opus   | impl   | S2 ad bonus       | ~6 min    | clean    | own: shiftOver now only to own cab (token leak); owner check before GETDEL; CRAZYGAMES_GAME_ID added to config (reconcile with S1) |
| 2   | opus   | impl   | C1 foundation     | ~6 min    | fix      | zip 820 KB / 47 files; asked: fail build without VITE_SERVER_URL                                                                   |
| 3   | opus   | impl   | S1 accounts       | ~8 min    | clean    | deps @fastify/cors 11.4.3, jose 6.2.19; 201 new/200 known; key outage → 500                                                        |
| 4   | opus   | impl   | C3 accounts/rooms | ~6 min    | clean    | wording fix round for garage prompt                                                                                                |
| 5   | opus   | impl   | C2 ads/gameplay   | ~9 min    | clean    | missed adsLoaded payload limit in house-only (found by smoke)                                                                      |
| 6   | opus   | review | halfway           | ~3 min    | accurate | 2 medium (spoofed platform bonus, trustProxy)                                                                                      |
| 7   | opus   | impl   | F1                | ~6 min    | clean    | refused TRUST_PROXY hop count (Fastify 5 fails closed)                                                                             |
| 8   | sonnet | impl   | F2                | ~1 min    | clean    | did not run fail-first                                                                                                             |
| 9   | sonnet | docs   | DOC               | ~6 min    | clean    | flagged spec drift on VITE_SERVER_URL                                                                                              |
| 10  | opus   | review | final             | ~4 min    | accurate | 8 findings, none blocking; missed the payload bug                                                                                  |
| 11  | opus   | impl   | F3                | ~10 min   | clean    | +1 round: pack adsLoaded by bytes, guest line                                                                                      |
| 12  | sonnet | docs   | DOC update        | ~1 min    | clean    | —                                                                                                                                  |
| 13  | sonnet | impl   | F4                | ~1 min    | clean    | verified live by orchestrator                                                                                                      |
