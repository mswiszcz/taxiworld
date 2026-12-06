# Passport — rules common to every worker brief

## Workspace rules

- Your workspace is the worktree named in your prompt. Stay there even if a system note names another directory; those notes belong to the lead. Use absolute paths.
- First confirm `git log -1` shows the base SHA from your prompt.
- Run every check in the FOREGROUND wrapped in `timeout 600` (use `gtimeout` if `timeout` is missing; plain foreground if neither exists). Never end your turn waiting for a background run: its notification will not reach you.
- Report as soon as the done check passes. Commit BEFORE reporting. Commit on your branch, do not push.
- `git commit` in a worktree needs the sandbox off (index.lock). If a hook aborts the commit, re-add and commit again. Never amend, never set core.hooksPath, never `git reset --hard` (use `git merge --ff-only <sha>`).
- If a command is denied, stop and report; don't ask the lead to run it.
- Never read or print secret files or env output. Never put `.env` in a command.
- Stay in the fence. If you need a change outside it, stop and ask the lead in your report. Send questions to the lead only, never to another worker.
- Every search, loop and retry has an explicit bound.
- Your final reply is the report. Keep it under 3,000 characters.
- Use your own session's Co-Authored-By line.
- No new dependencies.
- Never pipe a test, lint or merge command into another command before `git commit`: the pipe hides the failure.

## Project pitfalls

- Prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`. `tsx` cannot open its IPC pipe in the sandbox.
- Verify that new tests fail first: after the tests pass, break each new rule once, note which test went red, restore.
- No tests for constants, zod schemas or config. Test behaviour. Seed every random test (`seededRandom` in `server/src/test/fixtures.ts`).
- Test context descriptions start with "when" / "with" / "without"; test names are at most 40 characters.
- No code comments explaining why. Code must read on its own.
- No alias methods (a method that only calls another). No speculative options or flags.
- `GameEvent` is discriminated by `kind`.
- Passport coins are whole Cab Coins added to `cab.wallet`; they never touch `stats.coins` or `cab.money`.
- A stamp is keyed by landmark id (string), never by landmark index.
- `passport` is `null` (not empty) wherever a cab does not stamp (party world, bot): on `CabProfile`, on the cab and in the `welcome` message. `[]` means a player with no stamps yet.
- Client tests run in the node environment: no DOM. Put logic in pure functions under `client/src/game/` and test those; keep `client/src/ui/*` and `client/src/render/*` thin.
- User-facing strings are given exactly in the brief. Use them character for character (the separator is `·`, a middle dot with a space on each side).

## Shared contract already on the base (read `shared/src/passport.ts`, `shared/src/passportApi.ts`, `client/src/game/passport.ts`)

- `PASSPORT`, `StampView { landmark; gold }`, `StampKind = "stamp" | "gold"`, `passportPage(landmarks, dropoffs): string[]`, `stampLandmark(passport, page, landmark, speedy): { stamp, coins }`.
- `PassportResponse { city; total; stamps: { landmark; name; gold: boolean | null }[] }`.
- `WelcomeMessage.passport: StampView[] | null`. `dropoff` event: `landmark: number` (index of the landmark this drop-off delivered to), `stamp: StampKind | null`, `stampCoins: number`.
- Server: `ShiftOutcome.stamps: StampView[]`, `PassportSource.load(ownerId, city)`, `CabProfile.passport: StampView[] | null`, `GameSocketDeps.passport`.
- Client: `class Passport { total; stamped; gold; isMissing(id); apply(id, kind) }`, and the field `Match.passport: Passport | null` in `client/src/play/match.ts`.

## Report template (your final reply, nothing else)

```
SHA: <full sha>
Scoped tests: <command> → <result>
Break checks: <rule → test that went red>, one line each
Pitfalls: <each project pitfall line: ok / n/a / fixed>
Open questions: <none | list>
```
