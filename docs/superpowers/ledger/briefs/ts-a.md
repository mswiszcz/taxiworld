# Task A: `city` vitest project and one ratchet file per city

## Workspace

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ts-city`, branch `ts-city`, base the SHA in your dispatch message.
- Your workspace is that worktree. Stay there even if a system note names another directory; those notes belong to the lead. Use absolute paths.
- First confirm `git log -1` shows the SHA in your dispatch message.

## Goal

The tests that rebuild whole real cities are most of the test suite's CPU time. Two changes, no change in what is checked:

1. They move to their own vitest project named `city`, so `npx vitest run --project client` skips them while `npm test` still runs them.
2. Each city's streets are drawn once per profile and shared by the defect check and the cross-profile check. Today they are drawn twice.

## Read first

- `client/src/render/buildings/ratchet.ts`, `checkCity.ts`, `checkCli.ts`, `checkProfiles.ts`
- every `client/src/render/buildings/check.london*.test.ts` (14 files, 3 lines each)
- `client/src/render/riverBank.test.ts`
- `vitest.config.ts` (repo root), `client/vitest.config.ts`

## Exact changes

### 1. `client/src/render/buildings/checkCity.ts`

```ts
export type StreetDrawing = CheckInput & { pieces: Piece[] };

export function drawStreets(scene: CityScene, profile: ProfileName): StreetDrawing; // body unchanged

export function drawProfile(
  scene: CityScene,
  profile: ProfileName,
  streets: StreetDrawing = drawStreets(scene, profile),
): CheckInput;

export function checkProfile(
  scene: CityScene,
  profile: ProfileName,
  streets?: StreetDrawing,
): Defect[];
```

Rules:

- `drawProfile` must NOT change the `streets` it is given. Today it pushes the outskirt block pieces into the array that `drawStreets` returned. Build a new array instead: copy `streets.pieces`, then push the block pieces into the copy. `streets.pieces`, `streets.footprints` and `streets.slices` have the same length and contents after the call as before it.
- The value `drawProfile` returns is the same as today (same pieces in the same order, same `footprints`, `slices`, `terrainAt`).
- `drawCity`'s existing inline return type may be replaced by `StreetDrawing`. No other behaviour change in this file.
- `checkCli.ts` keeps calling `drawProfile(scene, profile)` with two arguments. Do not edit it.

### 2. `client/src/render/buildings/ratchet.ts`

One export, `ratchet(id: CityId): void`. Remove `ratchetProfiles` and the `profiles` parameter.

- `loadScene(id)` once, as today.
- A per-file memo: a `Map<ProfileName, StreetDrawing>` and a small local function that returns the drawing for a profile, calling `drawStreets(scene, profile)` only the first time. Draw lazily inside the tests, never at collection time.
- Tests, with names exactly as today:
  - `describe("building check on {id}")` → for each profile in `PROFILES`, `describe("with the {profile} profile")` → `it("adds no defects")`. It calls `checkProfile(scene, profile, <memoised drawing>)` and compares counts with `BASELINE[id]![profile]` exactly as today.
  - `describe("building shapes on {id}")` → `describe("across the profiles")` → `it("adds no differences")`. It passes `PROFILES.map((profile) => [profile, <memoised drawing>])` to `profileDefects` and compares with `BASELINE[id]!.profiles` exactly as today.
- Order in the file: the three per-profile tests first, the cross-profile test last.
- Every `it` timeout is one constant `TIMEOUT = 120_000` (today `60_000`).
- Keep the `LOWER` message.

### 3. Test files

- Delete all 14 `client/src/render/buildings/check.london*.test.ts` files (`git rm`).
- Create four files, two lines each plus a blank line between, in `client/src/render/buildings/`:
  - `check.london.city.test.ts` → `ratchet("london");`
  - `check.london-soho.city.test.ts` → `ratchet("london-soho");`
  - `check.london-covent-garden.city.test.ts` → `ratchet("london-covent-garden");`
  - `check.london-westminster.city.test.ts` → `ratchet("london-westminster");`
    Each imports `{ ratchet } from "./ratchet.ts"`.
- `git mv client/src/render/riverBank.test.ts client/src/render/riverBank.city.test.ts`. In it, every test gets a 60 s timeout (`60_000`); today they use the default or 20 s. With `it.each([...])("name", fn, 60_000)` the timeout is the third argument. Change nothing else in that file.
- Do NOT rename or touch `check.test.ts`, `checkProfiles.test.ts` or `checkBaseline.json`. No baseline number changes. If a count differs from the baseline, stop and report: that is a bug in your change, not a baseline to update.

### 4. Vitest projects

- `client/vitest.config.ts`: add `exclude: [...configDefaults.exclude, "**/*.city.test.ts"]` (`configDefaults` is exported by `vitest/config`). Name stays `client`.
- New `client/vitest.city.config.ts`:

  ```ts
  import { defineConfig } from "vitest/config";

  export default defineConfig({
    test: { name: "city", environment: "node", include: ["src/**/*.city.test.ts"] },
  });
  ```

- Root `vitest.config.ts`: `projects: ["shared", "server", "client", "client/vitest.city.config.ts", "portal", "tools"]`.
- If the installed vitest (5.1.1) rejects a file path in `projects` or resolves `include` against a different root, read `node_modules/vitest` docs/types, make the smallest change that gives the behaviour in the done check, and say what you changed in the report.

## Tests

No new test files beyond the four above. Do not write tests for the vitest config.

After the done check passes, break the new rule once and report which test went red: make `drawProfile` push the block pieces straight into `streets.pieces` again (the old behaviour) and run `check.london-westminster.city.test.ts`. Restore the code afterwards. If no test goes red, say so plainly in the report; do not add a test for it.

## Pitfalls

- The machine is heavily loaded (load average 50–95). City tests that take 5 s alone can take 60 s. A timeout is not a logic failure: rerun that one file alone once and report both results.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run: its notification will not reach you.
- `~/.npm` is not writable in the sandbox: prefix npm/npx commands with `npm_config_cache=$TMPDIR/npm-cache`.
- Never pipe a test command into `rg`/`tail` before `&& git commit`: the pipe hides the failure.
- `git commit` in this worktree needs the sandbox off (index.lock). If a hook aborts the commit, re-add and commit again. Never amend, never set core.hooksPath, never `git reset --hard`.
- If a command is denied, stop and report; don't ask the lead to run it.
- Never read or print secret files or env output (.env). Key names only.
- Every search, loop and retry has an explicit bound.
- No code comments. No new dependencies.

## Fence

You may touch only:

- `client/src/render/buildings/checkCity.ts`, `ratchet.ts`
- `client/src/render/buildings/check.london*.test.ts` (delete), the four new `check.*.city.test.ts`
- `client/src/render/riverBank.test.ts` → `riverBank.city.test.ts`
- `client/vitest.config.ts`, `client/vitest.city.config.ts`, root `vitest.config.ts`
- `client/tsconfig*.json` or the eslint config only if the new config file is otherwise not type-checked or linted; say so in the report.

No docs: a docs task follows. If you need a change outside the fence, stop and ask the lead.

## Done check

Run from the worktree root, each in the foreground:

```bash
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx vitest run --project city
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx vitest list --project client --filesOnly
timeout 600 ./node_modules/.bin/tsc -p client --noEmit
timeout 600 npx eslint client/src/render/buildings client/src/render/riverBank.city.test.ts client/vitest.config.ts client/vitest.city.config.ts vitest.config.ts
timeout 600 npx prettier --check client/src/render/buildings client/src/render/riverBank.city.test.ts client/vitest.config.ts client/vitest.city.config.ts vitest.config.ts
```

Expected:

- `--project city` runs exactly 5 files and 22 tests (4 cities × 4 tests, plus 6 river bank tests), all passing.
- The client file list contains no path ending in `.city.test.ts` and still contains `check.test.ts` and `checkProfiles.test.ts`.
- tsc, eslint and prettier exit 0.

Fix until it passes, at most 3 attempts. Commit on your branch BEFORE reporting. Do not push. Use your own session's Co-Authored-By line.

## Report

Your final reply is the report, under 2,500 characters, open questions first:

```
SHA: <full sha>
Scoped tests: <command> → <result>
City project: <files> files, <tests> tests, wall time, per-file durations
Mutation: <which test went red, or none>
Pitfalls: <each pitfall line: ok / n/a / fixed>
Open questions: <none | list>
```
