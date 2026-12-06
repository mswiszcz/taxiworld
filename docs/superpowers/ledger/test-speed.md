# Test suite speed

Branch `chore/test-speed`, base `31db245c`.

## Why

A full local run on 2026-12-06 (load average 95): 5,855 tests, 3:01 wall, about 7.5 CPU-minutes. 25 tests took 62 % of the time inside tests: the building ratchets that rebuild whole cities (14 files) and `riverBank.test.ts`. Each city drew its streets twice per profile (once for the defect check, once for the cross-profile check). About 30 server test files each start PGlite and replay every migration.

## Decisions

- Tests that build a whole real city are named `*.city.test.ts` and run in their own vitest project `city`. `npm test` and the remote gate still run every project. `--project client` no longer runs them.
- One ratchet file per city. It draws the streets once per profile and feeds both the defect check (I1–I7, I9–I11) and the cross-profile check (I8).
- City test timeouts: 120 s for the building ratchets, 60 s for the river bank tests.
- PGlite snapshot only if measurement shows it pays: at least half of the per-file setup and at least 0.5 s per file.
- No test is deleted for being slow. No baseline count changes.

## Tasks

| #   | Task                                                      | Tier   | Branch    | Status     | Verified SHA | Next action |
| --- | --------------------------------------------------------- | ------ | --------- | ---------- | ------------ | ----------- |
| A   | `city` project, one ratchet file per city, shared drawing | haiku  | `ts-city` | dispatched |              | verify      |
| B   | Measure PGlite start and migrations, snapshot if it pays  | opus   | `ts-db`   | dispatched |              | verify      |
| C   | Docs                                                      | haiku  |           | blocked    |              | after A, B  |
| D   | Review of the merged range                                | sonnet |           | blocked    |              | after A, B  |
| E   | Remote gate on the merge result                           | lead   |           | blocked    |              | after D     |

## Worker runs

| #   | Tier | Kind | Task | Wall time | Outcome | Notes |
| --- | ---- | ---- | ---- | --------- | ------- | ----- |
