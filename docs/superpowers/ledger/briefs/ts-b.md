# Task B: measure the server test database start, snapshot it if it pays

## Workspace

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ts-db`, branch `ts-db`, base the SHA in your dispatch message.
- Your workspace is that worktree. Stay there even if a system note names another directory; those notes belong to the lead. Use absolute paths.
- First confirm `git log -1` shows the SHA in your dispatch message.

## Goal

About 30 server test files call `startTestDatabase()` (`server/src/test/database.ts`). Each call starts PGlite, a socket server and a `pg` pool, then replays every migration. Find out what that costs per file and, if it pays, migrate once per run and start each file from a snapshot.

## Read first

- `server/src/test/database.ts`, `server/src/db/migrate.ts`, `server/vitest.config.ts`
- every caller of `startTestDatabase` (tests, scripts, anything outside vitest)
- `server/src/db/personaMigration.test.ts`, `personaItemsMigration.test.ts` (they pass their own migrations directory)
- PGlite's own documentation and types in `node_modules/@electric-sql/pglite` (0.5.16) for `dumpDataDir` and `loadDataDir`, and vitest 5.1.1's `globalSetup` / `provide` / `inject` in `node_modules/vitest`. Read them; do not work from memory.

## Step 1: measure

With a throwaway script outside the repo tree (`$TMPDIR`), time the three parts of `startTestDatabase()` separately: `PGlite.create()`, socket server plus pool, `migrate`. Then time `PGlite.create({ loadDataDir })` from a dump of a migrated database. At least 5 runs each; report the medians and `uptime` at the time. The machine is heavily loaded (load average 50–95), so compare ratios, not absolute times.

## Step 2: decide

Implement the snapshot only if it removes at least half of the time of one `startTestDatabase()` call AND at least 0.5 s per call under the load you measured at. Otherwise change no code, commit nothing, and report the numbers.

## Step 3: implement (only if step 2 says so)

Contract:

- `startTestDatabase(migrations = MIGRATIONS_DIR): Promise<TestDatabase>` keeps its signature and behaviour. `TestDatabase` is unchanged. No test file needs an edit.
- The real `migrate` over `MIGRATIONS_DIR` still runs once per vitest run of the server project (in a `globalSetup`), so a broken migration still fails the run, with the migration error visible.
- A call with the default directory starts from the snapshot. A call with any other directory migrates from scratch as today.
- A caller outside vitest, or a run where no snapshot was provided, migrates from scratch as today. Fail closed: a missing or unreadable snapshot never yields an unmigrated database.
- The snapshot is made fresh every run and removed on teardown. Nothing is written inside the repo; use the OS temp directory with a unique name.
- Each test file still gets its own private database. No state shared between files.
- No new dependencies. No code comments.

You choose the internals. Keep it small.

## Tests

- No new test for PGlite or vitest themselves.
- The existing server suite is the proof. After it passes, break each rule once and say which test went red:
  1. make the snapshot path return a database without migrations applied;
  2. make a custom-directory call use the snapshot.
     Restore the code afterwards. If nothing goes red for a rule, say so plainly.

## Pitfalls

- Load-sensitive tests exist (`gameSocket.test.ts`, `parties.test.ts`, timeouts 15 s test / 30 s hook). A timeout under load is not a logic failure: rerun that file alone once and report both results.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run: its notification will not reach you.
- `~/.npm` is not writable in the sandbox: prefix npm/npx commands with `npm_config_cache=$TMPDIR/npm-cache`.
- Never pipe a test command into `rg`/`tail` before `&& git commit`: the pipe hides the failure.
- `git commit` in this worktree needs the sandbox off (index.lock). If a hook aborts the commit, re-add and commit again. Never amend, never set core.hooksPath, never `git reset --hard`.
- If a command is denied, stop and report; don't ask the lead to run it.
- Never read or print secret files or env output (.env). Key names only.
- Every search, loop and retry has an explicit bound.
- Temp files in `$TMPDIR`, never `/tmp`. Use `trash`, not `rm`.

## Fence

You may touch only `server/src/test/database.ts`, `server/vitest.config.ts`, and one new file under `server/src/test/` for the global setup. No docs: a docs task follows. If you need a change outside the fence, stop and ask the lead.

## Done check

Before your change and after it, back to back, from the worktree root:

```bash
uptime
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx vitest run --project server
```

Then:

```bash
timeout 600 ./node_modules/.bin/tsc -p server --noEmit
timeout 600 npx eslint server/src/test server/vitest.config.ts
timeout 600 npx prettier --check server/src/test server/vitest.config.ts
```

Expected: the same number of server tests pass before and after; tsc, eslint and prettier exit 0. Fix until it passes, at most 3 attempts. Commit on your branch BEFORE reporting. Do not push. Use your own session's Co-Authored-By line.

## Report

Your final reply is the report, under 2,500 characters, open questions first:

```
SHA: <full sha, or "no change">
Measurement: create / socket+pool / migrate / load-from-dump medians, load average
Decision: <snapshot | no change> and why
Scoped tests: <command> → <result>; server project wall time and vitest's reported durations before → after
Mutation: <rule 1: test that went red; rule 2: test that went red>
Pitfalls: <each pitfall line: ok / n/a / fixed>
Open questions: <none | list>
```
