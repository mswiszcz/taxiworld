# T3 — docs for the remote offload

Read `docs/superpowers/ledger/briefs/ro-common.md` first (workspace rules; you do not need the box, and must not run anything on it).

## Workspace

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ro-docs`, branch `ro-docs`, base SHA given in your prompt.

## Read first

- The code you document, all of it: `tools/remote/gate.sh`, `gate-steps.sh`, `lib.sh`, `stack.sh`, `capture.sh`, `Dockerfile`, and the three `remote:*` scripts in `package.json`.
- `docs/superpowers/ledger/remote-offload.md` (decisions, box facts, findings).
- Style references: `docs/architecture/Local Setup.md`, `docs/architecture/CrazyGames.md` (frontmatter, callouts, wikilinks).

## Rule for every sentence

Every sentence needs a line of code or a measured fact below behind it. Do not describe options, fallbacks or behaviour that the scripts do not have. If something in the code looks wrong or contradicts a fact below, do not paper over it: list it in your report under "Looks wrong".

## What to write

### 1. New `docs/architecture/Remote Offload.md`

Obsidian flavour: frontmatter (`title: Remote Offload`, `tags: [setup, tooling]` in the list style the other docs use), `[[wikilinks]]`, callouts. Plain, short sentences. Sections:

- **Why**: the Mac runs several agent sessions; the gate and headless Chrome (software GL) pin its CPU. A homelab box on the LAN runs them instead.
- **The box and how it is reached**: `TAXIWORLD_REMOTE` (default `homelab`) is a command that runs a remote shell command (an ssh wrapper). Requirements on the box, from the code: Docker usable without sudo, bash as the login shell, a GPU at `/dev/dri` for the stack. Nothing is installed on the host. All state is under `~/taxiworld-remote/` (`runs/<id>/`, `npm-cache/`). All containers, networks and the browser image are named `tw-…`. No ports are published.
- **What is shipped**: `git archive` of a commit. Uncommitted changes are not shipped; commit first, or pass the SHA from `git stash create`.
- **Gate**: `npm run remote:gate -- [ref]` (or `tools/remote/gate.sh [ref]`). Steps, output format (`:::` step headers and the `PASS`/`FAIL` summary), which failures skip later steps, cleanup. A table of exit codes: 0, 1, 2, 75 and what an agent does on each (75 → run the local gate; 1 → read the output, it is a real failure).
- **Stack**: the four `stack.sh` commands with one example each, what `up` starts (Postgres 18, Redis 8, the app container with the server and the Vite client, all on a private network, data in tmpfs), how long `up` waits, the id format, that several stacks can run at once, and a short e2e example: `up`, `exec <id> mkdir -p shots`, `exec <id> agent-browser --session a open http://localhost:5173`, `exec <id> agent-browser --session a screenshot shots/landing.png`, `fetch <id> shots <local dir>`, `down <id>`.
- **Capture**: `npm run remote:capture -- [ref] [-- <art:capture options>]`, where the files land, `renderer.txt`.
- **GPU**: the measured facts below. A `[!warning]` callout: never diff a capture against one made by another renderer; check `renderer.txt` (link `[[Improvement Loop]]`).
- **Sharp edges**: the list below.
- **In the Claude Code sandbox**: every script here needs the sandbox off, because ssh to the LAN is blocked inside it.

### 2. `CLAUDE.md` (repo root), section "Commands"

Add these bullets after the `npm run lint`, `npm run typecheck` bullet, in the file's existing terse style:

- `npm run remote:gate -- [ref]` — the default gate for agents: runs install, tests, typecheck and lint for a commit on the homelab box (sandbox off). Exit 75 means the box is unreachable: only then run the three commands locally. Uncommitted changes are not shipped.
- `npm run remote:capture -- [ref]` and `tools/remote/stack.sh` — headless captures and browser e2e on the box's GPU instead of the Mac. See `docs/architecture/Remote Offload.md`.

Keep the meaning; you may tighten the wording. Change nothing else in `CLAUDE.md`.

### 3. Links

- `docs/index.md`: one line in the Architecture list, after `[[Local Setup]]`: `- [[Remote Offload]] — run the gate, headless captures and browser e2e on the homelab box.`
- `docs/architecture/Local Setup.md`: one sentence at the end of the "Claude Code sandbox" note pointing to `[[Remote Offload]]` for running the gate and the browser off the Mac.
- `docs/gdd/Improvement Loop.md`: after the "**How to re-run.**" paragraph (line 66), add one short paragraph: `npm run remote:capture` does the same run on the box with no local dev server, on the GPU; `renderer.txt` names the renderer; the SwiftShader noise figures in the paragraph above do not apply to GPU runs, and runs from different renderers are not comparable. Do not edit the existing paragraphs.

## Measured facts (2026-12-06, the only numbers you may state)

- Box: Ubuntu 24.04, x86_64, Ryzen 5 5600 (12 threads), 62 GB RAM, AMD GPU with 32 GB VRAM shared with other workloads.
- Gate on an idle box: about 1 min 40 s in total (install 3 s, tests 59 s, typecheck 14 s, lint 15 s).
- `stack.sh up`: about 10 s warm. The first run builds the browser image (about 50 s) and pulls `postgres:18` and `redis:8`. Image size 2.97 GB. The image tag is `tw-browser:<first 12 hex of the Dockerfile's sha256>`, so a changed Dockerfile rebuilds.
- Full default capture (3 shots × 3 profiles): about 90 s, 9 PNGs plus `metrics.json` and `renderer.txt`.
- Renderer: `ANGLE (AMD, Vulkan 1.4.305 (AMD Radeon Graphics (RADV GFX1201) (0x00007551)), radv)`.
- On the GPU, `EXT_disjoint_timer_query_webgl2` is present and `__camera.stats.gpu` is defined (example, desktop profile: scene 0.73 ms, bloom 0.16 ms, output 0.03 ms). On SwiftShader it is undefined (see `docs/architecture/Client.md`, "Headless numbers").
- Chrome flag: `--use-angle=vulkan`, set through the `AGENT_BROWSER_ARGS` environment variable of the app container, so every `agent-browser` call launches Chrome the same way. Passing `--args` on single calls instead makes a later call relaunch Chrome without them, on SwiftShader.
- Debian bookworm's Mesa 22.3 cannot drive this GPU (RDNA4, gfx1201); the image takes Mesa from `bookworm-backports` (25.0.7 when measured).
- agent-browser is pinned to 0.39.0 in the image.

## Sharp edges (state each one)

- Vite is started with `--host ::` so `http://localhost:5173` answers Node's `fetch` inside the container.
- agent-browser screenshot paths resolve against `/repo` and the folder must exist first (`exec <id> mkdir -p shots`).
- `agent-browser close` followed at once by `open` in the same session can fail with "Failed to connect"; use another session name or retry.
- `capture.ts` calls git, so `up` makes the snapshot a minimal git repository whose `HEAD` is the SHA.
- A command run through `exec` that itself exits 255 is reported as 75.
- There is no SwiftShader switch: `up` fails on a box without `/dev/dri/card0` and `/dev/dri/renderD128`.
- One test is load-sensitive: `server/src/http/parties.test.ts` › "plays through results and back to room" failed twice when the gate ran while a stack was busy on the box (load 10 of 12 threads), and passed on the idle box. If only that test is red, rerun the gate when the box is quieter.

## Fence

- `docs/architecture/Remote Offload.md` (new), `CLAUDE.md`, `docs/index.md`, `docs/architecture/Local Setup.md`, `docs/gdd/Improvement Loop.md`. Nothing else. No code.

## Done check

- `/Users/mswiszcz/Labs/Taxiworld/node_modules/.bin/prettier --check CLAUDE.md docs/index.md "docs/architecture/Remote Offload.md" "docs/architecture/Local Setup.md" "docs/gdd/Improvement Loop.md"` from the worktree root → passes (run `--write` on these five files only if it fails).
- `git diff --stat <base SHA>` shows only the five files.
- Re-read your new doc against the scripts once more, sentence by sentence.

## Report

Template in `ro-common.md`, plus a "Looks wrong" list (code or brief facts that did not match what you read), or "none".
