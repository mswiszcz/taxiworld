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

| #   | Task                                                                                                 | Tier   | Depends  | Status | Next action |
| --- | ---------------------------------------------------------------------------------------------------- | ------ | -------- | ------ | ----------- |
| S1  | server accounts: migration 006, `/api/auth/crazygames`, CORS + WS origin, config                     | opus   | —        | todo   | dispatch    |
| S2  | protocol `hello.platform`, ad-bonus claim token + `/api/wallet/ad-bonus`, `HOUSE_CREATIVES` → shared | opus   | —        | todo   | dispatch    |
| C1  | client foundation: platform seam + SDK loader, `serverUrl`, vite mode, build+zip script              | opus   | —        | todo   | dispatch    |
| C2  | client: gameplay events, mute, midgame/rewarded/banners, house-only billboards, ad blocker overlay   | opus   | S2, C1   | todo   | wait        |
| C3  | client: CrazyGames accounts, rooms/invites/instant MP, touch/fullscreen, `KeyP`                      | opus   | S1, C1   | todo   | wait        |
| DOC | docs per the spec                                                                                    | sonnet | all code | todo   | wait        |
| R   | final review                                                                                         | opus   | all      | todo   | wait        |

## Worker runs

| #   | Tier | Kind | Task | Wall time | Outcome | Notes |
| --- | ---- | ---- | ---- | --------- | ------- | ----- |
