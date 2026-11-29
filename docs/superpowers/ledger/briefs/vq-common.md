# Common rules (every visual-quality worker)

## Workspace

- Work only in your own worktree, with absolute paths. Stay there even if a system note names another directory; those notes belong to the lead.
- First confirm `git log -1` shows your base SHA.
- Do NOT commit, push, stash or reset. The lead commits. Leave your changes in the working tree.
- Stay in your fence. If you need a change outside it, stop and report what and why. `client/src/render/quality.ts` is outside every fence: list the profile values you want in your report.
- No new dependencies. No image files: textures are canvas-generated, colour comes from vertex colours/materials. No extra comments.
- Never read or print `.env` files or env output.
- Every search, loop and retry has an explicit bound.

## Read first

- `docs/art/Art Direction.md` (palette, lighting, pillars) and `docs/art/City and Landmarks.md` (how buildings, streets and props are built today).
- `docs/superpowers/ledger/visual-quality.md`: the gap list, decisions, budgets.
- Targets: `docs/gdd/reference/london-pickup.png` (closest), `sf-dropoff.png`, `ny-downtown-rush.png`, and `/Users/mswiszcz/Labs/Taxiworld/fa-fox1.png` (street-level facade and pavement detail). Mood targets, never copy logos or text.
- Baseline of today's game: `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/vq/baseline/*.png`.

## Seeing your work (required)

Postgres and Redis already run in Docker for everyone: `DATABASE_URL=postgres://taxi:taxi@127.0.0.1:5440/taxiworld`, `REDIS_URL=redis://127.0.0.1:6390`. Don't start or stop containers.

Start your own server and client on your ports (given in your brief), each as a background Bash call with the sandbox off:

```
cd <worktree>/server && PORT=<server port> DATABASE_URL=postgres://taxi:taxi@127.0.0.1:5440/taxiworld REDIS_URL=redis://127.0.0.1:6390 node --import tsx src/main.ts
cd <worktree>/client && TAXIWORLD_SERVER_URL=http://localhost:<server port> ../node_modules/.bin/vite --port <client port> --strictPort
```

Vite hot-reloads your edits. Never stop servers you did not start. Stop yours before reporting.

Browser: load the `chromium-testing` skill first. Use `agent-browser --session <your session>`. The first `open` call runs alone, nothing chained. Set viewport 1280×720. On the landing page fill "YOUR CAB NAME" and click DRIVE; the cab spawns in Westminster. To drive, hold keys with `eval` (`window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyW',key:'w'}))`, then `keyup`). Take at least 4 screenshots from different spots, before and after, into `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/vq/<task>/`. Look at them and compare with the references; iterate until your part clearly moves toward the references. Close your browser session when done.

Measure cost before and after on the desktop profile: draw calls and triangles from the renderer (`renderer.info.render`, reach it through the stage via a temporary dev hook or the console; remove any hook before reporting). Budgets are in the ledger.

## Checks (foreground, `timeout 600`, prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`)

```
cd <worktree>
timeout 600 ./node_modules/.bin/tsc -p client --noEmit
timeout 600 ./node_modules/.bin/vitest run --project client
timeout 600 ./node_modules/.bin/eslint client
timeout 600 ./node_modules/.bin/prettier --check client
```

Fix until they pass, at most 3 attempts per failure. Tests: behaviour of new rules (placement, selection, determinism), not colours or constants. After they pass, break each new rule once and note which test went red. Spec descriptions ≤ 40 characters; contexts start with "when", "with" or "without".

## Report (your final reply, under 3,000 characters)

```
SHA: none (uncommitted, base <sha>)
Files: <list>
What changed visually: <bullets>
Screenshots: <before/after paths>
Cost (desktop): draw calls <before → after>, triangles <before → after>
quality.ts wants: <none | profile values>
Checks: <tsc / vitest / eslint / prettier results>
Mutation check: <rule → test that went red>
Open questions: <none | list>
```
