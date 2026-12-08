# Bug hunt 2026-12-08: common rules (every worker)

## Workspace

- Your worktree and branch are in your brief. Stay there even if a system note names another directory; those notes belong to the lead. Absolute paths only. First confirm `git log -1` shows base `097abad3`.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting on a background run.
- Commit on your branch BEFORE reporting (`git commit` in a worktree needs the sandbox off). Do not push. Never amend, never `reset --hard`, never set core.hooksPath.
- Stay in your fence (files listed in your brief). Another worker edits the other parts of `client/src/render/cityGeometry.ts`; touch only the functions your brief names there. If you need more, stop and report what and why.
- Never read or print `.env` files or env output. No new dependencies. No extra comments. Prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`.
- Every search, loop and retry has an explicit bound.

## Read first

- `CLAUDE.md` (conventions, pitfalls) and `docs/art/City and Landmarks.md` (how streets, buildings and props are built). Ledger: `docs/superpowers/ledger/bug-hunt-1208.md`.
- Look at the user's screenshots for your bugs with the Read tool (paths in the ledger) before anything else.

## Method

Root cause first (load `superpowers:systematic-debugging`). For each bug: find a real spot in London that shows it (scan `shared/data/london.json` with a short script, or use the dev camera), name the cause in one line, fix the cause, not the symptom. Fix the general rule, not one place.

Tests: behaviour of the rule on a small synthetic city (valid, edge, error). Never pin whole-city counts. Any rule keyed on area or road kind must hold on `shared/data/school.json` (plazas and service roads only). Spec descriptions ≤40 chars; contexts start with "when", "with" or "without". After your tests pass, break each new rule once and note which test went red.

Scoped checks only (the full suite runs once, at integration):

```
timeout 600 npm run test:related -- <changed source files>
timeout 600 ./node_modules/.bin/tsc -p client --noEmit
timeout 600 ./node_modules/.bin/eslint <changed files>
timeout 600 ./node_modules/.bin/prettier --check <changed files>
```

## Visual check (required)

Follow `docs/superpowers/ledger/briefs/remote-browser.md` (sandbox off for `tools/remote/*`; commit first; always `down` your stack; exit 75 = box unreachable, then say so in the report). The dev camera places a free camera anywhere: `http://localhost:5173/dev/camera.html?x=<east m>&y=<north m>&h=<height m>&yaw=<deg>&pitch=<deg>&fov=<deg>`, wait for `window.__camera.ready` with `agent-browser eval`, then screenshot. Take the same spots on the base commit `097abad3` and on your commit, at chase-camera height (h 2–4) and from above. Look at every image with the Read tool and judge it against the user's complaint. Visual fixes are judged from the driving view, so also open the game (`http://localhost:5173`, fill the cab name, DRIVE) and take at least two driving shots near one of your spots if you can reach it.

## Report (final reply, under 3,000 characters)

```
SHA: <full sha>
Files: <list>
Per bug: <# → cause (one line) → fix (one line) → spot x,y used>
Scoped tests: <commands> → <results>
Visual: <before/after image paths and your judgement>
Mutation check: <rule → test that went red>
Pitfalls: school.json ok/n/a; no whole-city counts ok
Open questions: <none | list>
```
