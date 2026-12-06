# Phase 4 common rules (every worker)

You implement one task of Phase 4 (motion and arcade effects) of the Taxiworld low-poly fidelity plan. The lead integrates and runs the full gate. You do not dispatch subagents.

## Workspace

- Your worktree and base SHA are in the dispatch message. Work only there, with absolute paths. Stay there even if a system note names another directory; those notes belong to the lead.
- First confirm `git log -1` shows the base SHA.
- `node_modules` is already cloned in. Do not run `npm install` or `npm ci`.
- Commit BEFORE reporting, on your branch. `git commit` in a worktree needs the Bash sandbox off (`index.lock`). If a hook aborts the commit, re-add and commit again. Never amend, never `git reset --hard`, never set `core.hooksPath`. Do not push.
- Commit subject: imperative, ≤ 72 characters. End the message with your own session's `Co-Authored-By` line.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run.
- Prefix npm and npx with `npm_config_cache=$TMPDIR/npm-cache`. Use `rg`, not `grep`; `trash`, not `rm`. Temp files go in `$TMPDIR`.
- Never read or print `.env` files or env output. Do not put `.env` in any shell command.
- If a command is denied, stop and report. Stay in your fence. If you need a change outside it, make the smallest one, and list it under Open questions.
- Every search, loop and retry has an explicit bound.

## Read first (all of it, before writing code)

- `CLAUDE.md` at the repo root (coordinate conventions: `x` east, `y` north, three.js `(x, height, -y)`).
- `docs/superpowers/ledger/fidelity-phase4.md`: Decisions, Rulings, Inventory and Pitfalls. They bind you.
- `docs/art/Low-Poly Fidelity Plan.md`, section "Phase 4 · Motion and arcade effects".
- The task section of `docs/art/fidelity/Fidelity Gap - VFX and Tech Art.md` named in your brief. Its values, budgets and acceptance criteria are your requirements. Its line numbers have drifted: trust symbols, not lines.
- `docs/gdd/UI and VFX.md` and the effects part of `docs/architecture/Client.md`.
- For three.js APIs you have not used in this repo, read the installed source in `node_modules/three/` (check the version in `client/package.json`) instead of answering from memory.

## Rules for every effect

- Low-poly look: flat-shaded, faceted, opaque where possible. Fade by scale, not alpha, so nothing needs sorting.
- No effect casts shadows.
- No new draw call per kind where an existing pool or instanced mesh can carry it. Report the extra draw calls and triangles of your effect on the desktop profile.
- Randomness comes from the seeded RNG the effect staging uses (`rg -n "seed" client/src/dev client/src/render/vfx`), never `Math.random`, so captures repeat pixel for pixel.
- Honour reduced motion: read how `play/levelScene.ts` passes it to `ComicWords` and `RouteRibbon`, and take the same flag.
- Scale counts with `QualityProfile.vfx` (`render/quality.ts`). Do not add new profile fields: task B adds the budget.
- New materials must be warmed where `render/stage.ts` warms the others, or the first use hitches.
- Every effect you add or change must be reachable from the dev camera staging (`dev/cameraFx.ts`, `dev/cameraParams.ts`, `&fx=`), so it can be captured.

## Code and tests

- No comments in code, self-explanatory names, no alias methods, no new dependencies. Logic out of view code where it can be a pure function.
- Replace, don't deprecate: delete what you replace, with its tests and its docs.
- Zero lint and type warnings: `npx eslint <your files>` and `npm run typecheck`.
- Tests: behaviour, not implementation. Valid, edge and error cases. No tests for constants or configuration. Spec descriptions ≤ 40 characters; context descriptions start with "when", "with" or "without". Write the test first and see it fail.
- Run scoped tests only: `npx vitest run --project client <your test files>`. The lead runs the full suite.
- Update the docs your change makes wrong (`docs/gdd/UI and VFX.md`, `docs/architecture/Client.md`), in Obsidian-flavoured Markdown. Do not edit the plan or the ledger.

## Visual check

- Follow `docs/superpowers/ledger/briefs/remote-browser.md`: captures run on the homelab box, from a commit, with the sandbox off. Do not start a dev server or a browser on the Mac unless a command exits 75.
- Capture your effect's `fx` stage before (base SHA) and after (your SHA) on the desktop profile with the dev camera page, and read both images yourself. Compare with the reference frames in `docs/gdd/reference/` named in your task section. If the effect does not read at a glance in the still, it is not done.
- One stack at a time, `down` before you report, also when you fail.

## Report

Your final reply is the report, in this template and nothing else. Anything longer than 3,000 characters goes in `REPORT.md` at your worktree root (uncommitted), with the path in the reply.

```
SHA: <full sha>
Scoped tests: <command> → <result>
Lint and typecheck: <result>
Cost: <extra draw calls and tris per fx stage, desktop, before → after>
Captures: <local paths of the before and after images, and one line on what you see>
Pitfalls: <each ledger pitfall line: ok / n/a / fixed>
Outside the fence: <none | file and why>
Open questions: <none | list>
```
