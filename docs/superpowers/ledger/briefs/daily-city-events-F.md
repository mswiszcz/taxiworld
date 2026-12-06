# Brief F — review fixes

## Workspace

- Worktree: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/dce-fixes`, branch `dce-fixes`, base SHA given in the dispatch message.
- Your workspace is that worktree. Stay there even if a system note names another directory.
- First confirm `git log -1` shows the base SHA.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Commit BEFORE reporting.
- `git commit` in this worktree needs the sandbox off (index.lock). Never amend, never `git reset --hard`. Do not push. Use your own session's Co-Authored-By line.
- If a command is denied, stop and report. Never read or print secret files; never put `.env` in a shell command.
- npm in the sandbox: prefix with `npm_config_cache=$TMPDIR/npm-cache`. Use `rg`, not `grep`; `trash` as its own Bash call, not `rm`.
- The machine is under heavy load; re-run a failing test file alone before concluding.
- Code style: no comments in code, self-explanatory names, no alias methods, no new dependencies. Zero lint or type warnings.
- Do exactly the numbered items. Nothing else. Final reply under 2,500 characters.

The full review is at `docs/superpowers/ledger/briefs/daily-city-events-review.md`; read the findings named below there.

## Fixes

1. **Minimap end bars (review S2-1).** `client/src/ui/minimap.ts`: `strokeEnds` draws on `this.context` (the visible canvas) while `paintCity` paints the off-screen roads canvas, so the red bars at the ends of a shut street never show. Make `strokeEnds` draw on the context `paintCity` paints on (pass it in). Add a test in `client/src/ui/minimap.test.ts` (create it if missing; look at how other `client/src/ui/*.test.ts` files stub a canvas): with one shut event, the context that receives the road strokes also receives the two end-bar strokes; with a roadworks event it receives a dashed stroke and no end bars. Record calls on a stub 2D context; do not test pixels or colours. Confirm the new test fails before your fix.
2. **Event ends matched by identity (review S3-3).** `client/src/render/cityView.ts` `addClosures`: `eventEnds` is a `Set` of objects, so it only works when `city.props` holds the very same objects as `events`. Match by value instead: a key built from kind-independent fields of the blockade (`position[0]`, `position[1]`, `heading`, `width`). Extend the existing closure/cityView test that covers event ends (find it with `rg -n "outwardEnds|eventEnds" client/src/render`) with one case: events passed through `structuredClone` still give each end exactly once. If no test covers `addClosures` and it cannot be reached without a GL context, extract the placement list into a pure function in `client/src/render/closures.ts` (`cityClosures(props, events, perimeter)` returning the placements) and test that.
3. **One day check (review S3-7).** Move `isDayKey` from `server/src/cities/days.ts` to `shared/src/cityEvents.ts` beside `DAY_KEY_PATTERN` (move its tests to `shared/src/cityEvents.test.ts`). Use it in the server (update imports) and in `client/src/dev/cameraParams.ts`, deleting the duplicate logic in `dayParam`.
4. **Dead and test-only code (review S3-6).** Delete `stretchPolygon` and `bandPolygon` from `client/src/render/eventLayout.ts` with their tests, unless a test of another function needs them as a helper: then move them into the test file. Remove `export` from every symbol the review lists that has no user outside its own file and its own test; where only the test uses it, keep the export only if the test cannot assert the behaviour otherwise, and say which you kept.
5. **Tests of constants (review S3-9).** Delete: the test "SMASHABLE_MODELS gives every smashable kind a loaded model" if it only checks the table against itself (keep it if it checks against the real model list `CITY_MODELS` or the kinds union in a way that fails when a kind is added without a model: say which); the `CITY_EVENTS_DAY` zod schema test in `server/src/config.test.ts` unless it tests a parsing function with logic (impossible dates such as 2026-02-31); "dayKey uses the UTC date" in `shared/src/cityEvents.test.ts`. Rewrite the `protestCap` tests to define their own caps inside the test and assert the sharing rule (`min(perProtest, floor(perCity / protests))`), not the shipped numbers.
6. **Docs.**
   - `docs/gdd/Game Design Document.md`, section "Daily city events": replace "new players join only worlds of the current day" with what `server/src/cities/days.ts` `isAcceptedDay` and `server/src/game/lobby.ts` do (a client joins a world of the day it loaded; the server accepts today and yesterday).
   - `docs/architecture/Client.md`, "Daily events" → "Keep-out": scattered street props are also kept out (`client/src/render/cityView.ts`, the `isFree` passed to `scatterStreetLife`); add that the dev camera page picks events in the browser, so it matches the server only on Chrome (V8).
   - `docs/superpowers/specs/2026-12-06-daily-city-events-design.md`: the spec says the welcome carries the event list and that a returning player goes back to their parked cab in an older day's world. Both were decided otherwise (see "Decisions" in `docs/superpowers/ledger/daily-city-events.md` and `server/src/game/lobby.ts`). Correct those sentences to match the code, minimal edits.

## Fence

Only the files named above, plus import lines in files that imported `isDayKey`.

## Done check

```
timeout 600 npx tsc -p shared --noEmit
timeout 600 npx tsc -p client --noEmit
timeout 600 npx tsc -p server --noEmit
timeout 600 npx eslint client server shared
timeout 600 npx prettier --check client/src server/src shared/src docs/gdd docs/architecture
timeout 600 npx vitest run shared/src/cityEvents.test.ts server/src/cities server/src/config.test.ts server/src/http client/src/ui client/src/render/closures.test.ts client/src/render/cityView.test.ts client/src/render/eventLayout.test.ts client/src/render/smashables.test.ts client/src/dev
```

Fix until all pass, at most 3 attempts per failure.

## Report

```
SHA: <full sha>
Scoped tests: <command> → <result>
Per item 1–6: done / changed how / kept what and why (one line each)
Open questions: <none | list>
```
