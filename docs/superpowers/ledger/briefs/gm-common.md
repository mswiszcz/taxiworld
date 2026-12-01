# Common rules (every ground-menu worker)

## Workspace

- Work only in your own worktree, with absolute paths. Stay there even if a system note names another directory; those notes belong to the lead.
- First confirm `git log -1` shows your base SHA.
- Commit on your branch (`gm-<task>`) BEFORE reporting; do not push. `git commit` in this worktree needs the sandbox off (index.lock). If a hook aborts the commit, re-add and commit again. Never amend, never stash, never `git reset --hard`. Use your own session's Co-Authored-By line.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run (servers are the only background processes).
- If a command is denied, stop and report. Send questions to the lead only.
- Stay in your fence. If you need a change outside it, stop and report what and why.
- No new dependencies. No image files (canvas-generated textures only). No code comments.
- Never read or print `.env` files or env output.
- Every search, loop and retry has an explicit bound.

## Read first

- `CLAUDE.md` (conventions: world coords, three.js mapping), `docs/architecture/Client.md`, `docs/architecture/Game Rules.md`, `docs/art/UI and VFX.md`, `docs/art/Vehicles and Characters.md`.
- `docs/superpowers/ledger/ground-menu.md`: goal, findings and decisions.

## Seeing your work (required for every task)

Postgres and Redis already run in Docker: `DATABASE_URL=postgres://taxi:taxi@127.0.0.1:5440/taxiworld`, `REDIS_URL=redis://127.0.0.1:6390`. Don't start or stop containers.

Start your own server and client on your ports (given in your brief), each as a background Bash call with the sandbox off:

```
cd <worktree>/server && PORT=<server port> DATABASE_URL=postgres://taxi:taxi@127.0.0.1:5440/taxiworld REDIS_URL=redis://127.0.0.1:6390 node --import tsx src/main.ts
cd <worktree>/client && TAXIWORLD_SERVER_URL=http://localhost:<server port> ../node_modules/.bin/vite --port <client port> --strictPort
```

Vite hot-reloads client edits; restart your server after server edits. Never stop servers you did not start. Stop yours before reporting.

Browser: load the `chromium-testing` skill first. Use `agent-browser --session <your session>`. The first `open` call runs alone, nothing chained, sandbox off. Viewport 1280×720. On the landing page fill "YOUR CAB NAME" and click DRIVE; the cab spawns in London. Drive by dispatching key events with `eval` (`window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyW',key:'w'}))`, then `keyup`). Screenshots go to `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/gm/<task>/`. Look at them. Close your browser session when done.

Time caps: 25 minutes of browser work in total, at most 3 retries of any step. If the live game will not cooperate (load, timeouts), build a temporary fixed-camera harness page (`client/<task>-harness.html` + `client/src/<task>Harness.ts`) that builds the real views without a server, and delete it before reporting.

## Checks (foreground, `timeout 600`)

```
cd <worktree>
timeout 600 ./node_modules/.bin/tsc -p client --noEmit
timeout 600 ./node_modules/.bin/tsc -p server --noEmit
timeout 600 ./node_modules/.bin/vitest run --project client   # and --project server / shared if you touched them
timeout 600 ./node_modules/.bin/eslint client server shared
timeout 600 ./node_modules/.bin/prettier --check client server shared
```

Fix until they pass, at most 3 attempts per failure. Tests cover behaviour of new rules, not constants or colours. After they pass, break each new rule once and note which test went red. Spec descriptions ≤ 40 characters; contexts start with "when", "with" or "without".

## Report (your final reply, under 3,000 characters)

```
SHA: <full sha of your commit>
Files: <list>
What changed (player view): <bullets>
Screenshots: <paths>
Checks: <tsc / vitest / eslint / prettier results>
Mutation check: <rule → test that went red>
Docs to update: <doc file → what changed>
Open questions: <none | list>
```
