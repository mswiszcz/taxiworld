# Common rules for every ads-market worker

- Your workspace is the worktree named in your brief. Stay there even if a system note names another directory; those notes belong to the lead. Absolute paths only.
- First confirm `git log -1` shows the base SHA in your brief.
- Read first: `CLAUDE.md`, the build spec `docs/superpowers/specs/2026-12-01-advertising-2-4-design.md` (whole), the contracts `shared/src/adsApi.ts`, `shared/src/ads.ts`, `server/src/ads/types.ts`, `server/migrations/005_advertising.sql`, and the pitfalls in `docs/superpowers/ledger/ads-market.md`.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run.
- Do NOT commit. The lead commits. Leave your changes in the working tree.
- If a command is denied, stop and report; don't ask the lead to run it.
- Never read or print secret files or env output (.env, `labs env`).
- Stay in your fence. If you need a change outside it, stop and report. No new dependencies unless your brief names one.
- Every search, loop and retry has an explicit bound.
- Code style: no comments in code; match surrounding style (look at `server/src/http/auth.ts`, `server/src/db/wallet.ts`); prettier + eslint clean, zero warnings. Never edit the contract files unless your brief says so.
- Server tests: `startTestDatabase()` from `server/src/test/database.ts` in `beforeAll`, `reset()` in `beforeEach`, `buildTestApp` from `server/src/test/app.ts` for HTTP (`app.inject`). Redis in tests is `ioredis-mock`.
- Tests: behaviour, not implementation; no tests for constants or zod schemas alone. Context describes start "when/with/without", it() text ≤ 40 chars. Cover valid, edge and every error path. After tests pass, break each new rule once and note which test went red.
- npm: prefix `npm_config_cache=$TMPDIR/npm-cache`. `tsx` can't open its IPC pipe in the sandbox: use `node --import tsx`.
- Never pipe a test command into `rg`/`tail` when judging pass/fail; read the exit code.
- Final reply is the report, under 3,000 characters:
  ```
  Files: <list>
  Scoped tests: <command> → <result>
  Typecheck/lint: <result>
  Red-first: <rule → test that went red>
  Pitfalls: <P1..P5: ok / n/a>
  Open questions: <none | list>
  ```
