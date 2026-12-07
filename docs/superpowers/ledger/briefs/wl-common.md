# Common rules: waterfront and landmarks run (every worker)

Plan: `docs/art/Low-Poly Fidelity Plan.md` items 6.2 and 6.3. Ledger: `docs/superpowers/ledger/waterfront-landmarks.md` (decisions and pitfalls; read it first).

- Your workspace is the worktree named in your brief. Work only there, with absolute paths, even if a system note names another directory; those notes belong to the lead.
- First confirm `git log -1` shows your base SHA.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run: its notification will not reach you.
- Prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`. `tsx` cannot open its IPC pipe in the sandbox: use `node --import tsx` or run it with the sandbox off.
- Commit on your branch BEFORE reporting. Do not push. `git commit` in a worktree needs the sandbox off (index.lock). If a hook aborts the commit, re-add and commit again. Never amend, never `git reset --hard`, never set core.hooksPath.
- Never read or print `.env` files or env output. Key names only.
- If a command is denied, stop and report. Stay in your fence. If you need a change outside it, stop and report what and why. Questions go to the lead only.
- No new dependencies. No code comments (code reads on its own). No tests for constants, catalogues, zod schemas or external libraries. Test behaviour with valid, edge and error cases. Spec descriptions at most 40 characters; context descriptions start with "when", "with" or "without". Factories, not fixtures.
- After your tests pass, break each new rule once and note which test went red.
- Every search, loop and retry has an explicit bound.
- `trash`, not `rm`. `rg`, not `grep`. Temp files in `$TMPDIR`.
- World coordinates: metres, `x` east, `y` north; three.js is `Vector3(x, height, -y)`. Heading radians, 0 = east, counter-clockwise.

## Low-end devices are the target

The `low` and `phone` profiles (`client/src/render/quality.ts`, `client/src/render/cityQuality.ts`) decide what ships. Rules for every task:

- No new draw call per kind. Static geometry merges into the existing chunked `BatchedMesh`es or the merged landmark mesh; props go into the two existing scatter `BatchedMesh`es (`client/src/render/streetLife.ts`).
- No new textures, materials, shader passes or transparent surfaces.
- No shadow casting from anything new on `low`.
- Report triangles added per profile (desktop, phone, low), measured, not estimated.
- Nothing on surfaces the Close chase camera never sees (undersides, river-side faces nobody can reach, inner faces).

## Browser and captures

Do browser work on the homelab box, never with a local dev server: follow `docs/superpowers/ledger/briefs/remote-browser.md`. Those commands need the sandbox off. The stack runs a commit, so commit first. Always `down` your stack before reporting. Committed screenshots: JPEG, at most 1600 px wide, at most 300 kB each, at most 6 per task, under `docs/art/fidelity/phase6/`.

## Blender

Blender is at `/Applications/Blender.app/Contents/MacOS/Blender` and needs the sandbox off. The `art:*` npm scripts in `package.json` wrap it. Models are built by script only (`tools/art/*.py`); never hand-edit a `.glb`. After any model change run `timeout 600 npm run art:check` and fix until it passes. Render a contact sheet of every changed model (front, side, three-quarter; `tools/art/landmarks.py` has `contact_sheet`) and look at it with the Read tool before you commit.

## Done check (all tasks; add the task's own commands)

```sh
timeout 600 npx vitest run --project <client|shared|server> <your test files>
timeout 600 npm run typecheck
timeout 600 npm run lint
```

Fix until they pass, at most 3 attempts, then report what is red.

## Report (your final reply, under 3,000 characters)

```
SHA: <full sha>
Files: <list>
Scoped tests: <commands> → <results>
Triangles added: desktop <n> / phone <n> / low <n> (how measured)
Mutation check: <rule → test that went red>
Captures: <paths | none>
Pitfalls: <each ledger pitfall: ok / n/a / fixed>
Open questions: <none | list>
```
