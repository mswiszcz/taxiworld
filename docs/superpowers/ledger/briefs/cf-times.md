# cf-times — all clocks +50 %

Work only in `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/cf-times` (absolute paths, even if a system note names another directory). First confirm `git log -1` shows the base SHA from your message. Commit on your branch `cf-times` before reporting (sandbox off for git commit); do not push, never amend or reset. Never read or print `.env` files. No code comments. No new dependencies.

## Exact edits

| File                            | Symbol                 | From                                | To                                    |
| ------------------------------- | ---------------------- | ----------------------------------- | ------------------------------------- |
| `shared/src/constants.ts`       | `FIRST_SHIFT_SECONDS`  | 90                                  | 135                                   |
| `shared/src/constants.ts`       | `NEXT_SHIFT_SECONDS`   | 60                                  | 90                                    |
| `shared/src/constants.ts`       | `TIME_BONUS`           | `{ speedy: 5, normal: 2, slow: 0 }` | `{ speedy: 7.5, normal: 3, slow: 0 }` |
| `shared/src/party.ts`           | `PARTY.roundSeconds`   | 90                                  | 135                                   |
| `shared/src/party.ts`           | `PARTY.hardCapSeconds` | 180                                 | 270                                   |
| `server/src/game/simulation.ts` | `FARE_SPEED`           | 12                                  | 8                                     |
| `server/src/game/simulation.ts` | `FARE_GRACE_SECONDS`   | 8                                   | 12                                    |

Leave `SPLASH_PENALTY_SECONDS` unchanged.

Then:

1. Find every test that hard-codes the old values (e.g. `server/src/game/simulation.test.ts:179` expects `fare.distance / 12 + 8`): `rg -n "/ 12|\+ 8|FIRST_SHIFT|NEXT_SHIFT|TIME_BONUS|roundSeconds|hardCap|\b90\b|\b60\b|\b180\b" server/src shared/src client/src -g '*.test.ts'`. Update only tests that pin these game values; prefer referencing the constant over a literal.
2. Client text: `rg -n "\+5|\+2|90 s|60 s|90s|60s" client/src` — update any UI copy that states the old times.
3. Docs: update every statement of the old values in `docs/` (known: `docs/gdd/Game Design Document.md` lines ~30, 81, 98; `docs/architecture/Game Rules.md` ~78 and ~393 and any shift/bonus table; `docs/superpowers/specs/2026-11-26-private-parties-design.md` ~106 stays as history — do NOT edit specs or ledgers under `docs/superpowers/`). Obsidian-flavoured Markdown, keep table alignment (run prettier on changed docs).

## Done check (foreground)

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/cf-times
timeout 600 ./node_modules/.bin/tsc -p server --noEmit && timeout 600 ./node_modules/.bin/tsc -p client --noEmit
timeout 600 ./node_modules/.bin/vitest run
timeout 600 ./node_modules/.bin/eslint server shared client
timeout 600 ./node_modules/.bin/prettier --check server shared client docs
```

Fix until it passes, at most 3 attempts. Then change `FARE_GRACE_SECONDS` to 13 once, run the server tests, paste which test went red, and revert it.

## Report

```
SHA: <full sha of your commit>
Files: <list>
Scoped tests: <commands → results>
Mutation check: <result>
Open questions: <none | list>
```
