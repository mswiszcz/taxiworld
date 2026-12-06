# Test suite speed

Branch `chore/test-speed`, base `31db245c`.

## Why

A full local run on 2026-12-06 (load average 95): 5,855 tests, 3:01 wall, about 7.5 CPU-minutes. 25 tests took 62 % of the time inside tests: the building ratchets that rebuild whole cities (14 files) and `riverBank.test.ts`. Each city drew its streets twice per profile (once for the defect check, once for the cross-profile check). About 30 server test files each start PGlite and replay every migration.

## Decisions

- Tests that build a whole real city are named `*.city.test.ts` and run in their own vitest project `city`. `npm test` and the remote gate still run every project. `--project client` no longer runs them.
- One ratchet file per city. It draws the streets once per profile and feeds both the defect check (I1–I7, I9–I11) and the cross-profile check (I8).
- City test timeouts: 120 s for the building ratchets, 60 s for the river bank tests.
- PGlite snapshot (kept: it pays) only if measurement shows it pays: at least half of the per-file setup and at least 0.5 s per file.
- No test is deleted for being slow. No baseline count changes.

## Tasks

| #   | Task                                                      | Tier   | Branch      | Status  | Verified SHA | Next action |
| --- | --------------------------------------------------------- | ------ | ----------- | ------- | ------------ | ----------- |
| A   | `city` project, one ratchet file per city, shared drawing | haiku  | `ts-city`   | merged  | 79253b39     | none        |
| B   | Measure PGlite start and migrations, snapshot if it pays  | opus   | `ts-db`     | merged  | ae0bac7f     | none        |
| C   | Docs                                                      | haiku  | integration | merged  | 0bdf3339     | none        |
| D   | Review of the merged range                                | sonnet |             | done    | d01634cd     | none        |
| E   | Remote gate on the merge result                           | lead   |             | running |              | read result |

## Measurements

Laptop under load (load average 45–63), so compare ratios.

- City tests: 15 files, 142 s CPU, 53 s wall before; 5 files, 98 s CPU, 104 s wall after. London's four checks now run in one file, one after another.
- `startTestDatabase()`: 2.1–2.9 s per call before (`PGlite.create` 1.8–2.5 s, `migrate` 0.2–0.3 s); loading the migrated dump 0.2–0.4 s. Server project 48 s before, 34–41 s after.

## Gate

Remote gate on `97e5be1d` (branch plus main `5e9a0802`): 307 files, 5,857 tests pass, vitest 103 s; typecheck and lint pass. The longest file is `check.london.city.test.ts` at 88 s.

Remote gate on main `5e9a0802` minutes later, for comparison: 317 files, vitest 143 s, 3 failures, all timeouts in the old London files (`riverBank.test.ts` at 20 s, `check.london.desktop` and `check.london.profiles` at 60 s).

## Worker runs

| #   | Tier   | Kind   | Task                | Wall time | Outcome  | Notes                                                                                                                                                        |
| --- | ------ | ------ | ------------------- | --------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | haiku  | impl   | A city project      | 9 min     | clean    | deleted the old files by explicit list after the brief's glob also matched the new names (brief gap, no effect)                                              |
| 2   | opus   | impl   | B database snapshot | 11 min    | clean    | kept `migrate` on every call so a bad snapshot cannot yield an unmigrated database                                                                           |
| 3   | haiku  | docs   | C docs              | 2 min     | clean    | flagged the bare catch around `inject`                                                                                                                       |
| 4   | sonnet | review | D merged range      | 3 min     | accurate | S1/S2/S3 0/0/7; one fixed by the lead (`vitest.city.config.ts` was outside `client/tsconfig.json`, which worker 1 had reported as type-checked: false claim) |

## Review findings left open

- Under `vitest --watch`, editing a migration that the snapshot already applied leaves tests on the old schema until watch restarts. `vitest run` makes a fresh snapshot every time.
- `providedSnapshot` catches every `inject` error and falls back to an empty database plus `migrate`: correct results, slower.
- A killed run can leave `taxiworld-test-db-*` in the OS temp folder.
- London's four ratchet tests run in one file, so that file is the longest in the suite.
