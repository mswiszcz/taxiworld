# T2 — remote browser stack (live spike + build)

Read `docs/superpowers/ledger/briefs/ro-common.md` first. Its rules apply, the box rules above all.

## Workspace

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ro-stack`, branch `ro-stack`, base SHA given in your prompt.

## Why

The Mac is pinned at 100 % CPU. The worst load is headless Chrome on SwiftShader (software GL), used by `npm run art:capture` and by agents who play the game through `agent-browser` for e2e checks. The homelab box is idle and has an AMD GPU. Move that work there: the game stack (server, Vite, Postgres, Redis) and the browser all run on the box, and only screenshots and `metrics.json` come back.

## Read first

- `CLAUDE.md`, `docs/architecture/Local Setup.md`, `.env.example` (key names the server needs).
- `tools/art/capture.ts` (drives `agent-browser`, default URL `http://localhost:5173`, writes PNGs and `metrics.json` to `--out`).
- `docs/gdd/Improvement Loop.md` line 66–68 and `docs/architecture/Client.md` sections "Dev camera" and "Headless numbers" (what the captures measure, SwiftShader noise, `__camera.stats.gpu` needing `EXT_disjoint_timer_query_webgl2`).
- `docs/superpowers/ledger/briefs/E2E.md` (how an agent runs an e2e pass today; the new stack must support the same kind of pass).
- `agent-browser --help` on the Mac and its install docs for Linux (how it gets Chrome, how to pass Chrome launch flags, how sessions persist between calls). Read the documentation before guessing. Pin the version the Mac has (`agent-browser --version`).
- The ledger `docs/superpowers/ledger/remote-offload.md` for the box facts.

## Interface (fixed; build exactly this)

```
tools/remote/stack.sh up [ref]              start a stack for the commit, print its id on the last stdout line
tools/remote/stack.sh exec <id> <cmd...>    run a command in the stack's app container, cwd = repo root
tools/remote/stack.sh fetch <id> <path> <local dir>   copy a file or directory (path relative to the repo root in the container) into <local dir>
tools/remote/stack.sh down <id>             stop and delete the stack: containers, network, volumes, run directory
tools/remote/capture.sh [ref] [-- <art:capture options>]   up → capture → fetch → down
```

- `up`: resolve the ref and ship the snapshot per the shared contract; build the browser image if the box does not have it for this Dockerfile (tag it by a hash of the Dockerfile so a changed Dockerfile rebuilds and an unchanged one is instant); start Postgres 18 and Redis 8 as throwaway containers; start the app container (repo mounted, `npm ci`, then the server and the Vite client running inside it, so `http://localhost:5173` and `http://localhost:3000` work from inside the container exactly as on the Mac); wait with a bound until the client answers and the server's health route answers; print progress to stderr and the stack id alone as the last stdout line. On any failure tear down what was started and exit 1.
- The stack id is the run id: `stack-<sha 12>-<epoch>-<pid>`. Compose project or container prefix `tw-<id>`.
- `exec`: stdin, stdout, stderr and the exit status pass through. `stack.sh exec <id> agent-browser --session a open http://localhost:5173` followed by a second `exec … agent-browser --session a screenshot shots/x.png` must act on the same browser (the session survives between `exec` calls). Arguments with spaces and quotes must arrive intact (`exec <id> agent-browser eval 'JSON.stringify({a: "b c"})'`): quote them properly for the remote shell, e.g. `printf '%q'`.
- `fetch`: bring results back to the Mac (`docker cp` or a tar stream through `$REMOTE`). No rsync daemon, no published port.
- `down`: idempotent; succeeds when the stack is already gone. Refuse an id that does not match `^stack-[0-9a-f]{12}-[0-9]+-[0-9]+$` with exit 2 (the id goes into `rm -rf` and Docker names on the box).
- `capture.sh`: `up`, then run `tools/art/capture.ts` in the app container with the passed options and a fixed `--out`, `fetch` into `tools/art/captures/<stamp>/` on the Mac (same `<time>-<short sha>` naming as `capture.ts` uses; that directory is gitignored), write the renderer string (see GPU below) to `renderer.txt` in that directory, print the local path, and always `down` (trap), also on failure or Ctrl-C.
- Exit codes per the shared contract (`0`, `1`, `2`, `75`).
- Several stacks may run at once (two agents, each with their own). No fixed container names, no published ports.
- Secrets: the stack's database and Redis are throwaway and private to the Docker network; plain dev credentials inline in the compose file are fine. Never read the Mac's `.env`.

You choose the internals (plain `docker` or `docker compose`, one Dockerfile, how the dev servers are supervised). Keep it small: no options nobody asked for. If two scripts need the same lines (resolve ref, ship snapshot, exit-code mapping), a sourced `tools/remote/lib.sh` is allowed; the gate script (another worker, files `tools/remote/gate.sh` and `gate-steps.sh`) is outside your fence and will not use it.

## GPU (the spike)

Goal: Chrome in the container renders WebGL on the AMD GPU, not SwiftShader.

- Pass the GPU in (`--device /dev/dri`, group ids `44` and `993` from the box facts; check them on the box rather than hardcoding if you can do so cheaply at `up`), install Mesa (`radeonsi` / RADV) in the image, and find the Chrome flags that make headless Chrome use it (ANGLE on GL/EGL or Vulkan; the docs for current headless Chrome are the source, not memory).
- Proof: in the stack, `WEBGL_debug_renderer_info` `UNMASKED_RENDERER_WEBGL` names the AMD GPU, and `/dev/camera.html` reports a defined `window.__camera.stats.gpu`.
- Ollama uses the same GPU (about 23 of 32 GB VRAM held). Never touch it. If the GPU path is unstable or out of memory, that is a finding, not something to fix on the box.
- Fallback: if the GPU cannot be made to work in a bounded effort (stop after about 90 minutes on this part), ship SwiftShader, which already works in headless Chrome, and report exactly what failed with output.
- Either way `capture.sh` records which renderer produced the run (`renderer.txt`). Captures from different renderers must not be diffed against each other (`docs/gdd/Improvement Loop.md` explains the noise); the docs worker will write that down from your report, so state the measured facts.

## Measure and report

- Wall time of `up` cold (image build) and warm.
- Wall time of one full `capture.sh` (default shots and profiles). Do not run the capture on the Mac for comparison: the point is to keep the Mac idle.
- Renderer string, whether `__camera.stats.gpu` is defined, image size on disk.
- An e2e smoke through `exec`: open `http://localhost:5173` in a session, take a screenshot in a second `exec`, `fetch` it, and look at it (Read the PNG): it must show the game's landing screen, not a blank or error page. Check the browser console for errors.

## Fence

- New files under `tools/remote/` only, except `tools/remote/gate.sh` and `tools/remote/gate-steps.sh` (another worker's).
- Do not edit `tools/art/capture.ts`, `package.json`, `client/`, `server/` or docs. If the capture cannot work without a change there (for example Vite must bind another host), stop and describe the smallest change in your report instead of making it.
- No automated tests for the shell scripts. The live checks below are the check.

## Done check

Foreground, sandbox off for `homelab` calls, `timeout 1800` at most per command.

1. `shellcheck tools/remote/*.sh` (skip `gate*.sh` if present) → no output. `/Users/mswiszcz/Labs/Taxiworld/node_modules/.bin/prettier --check tools/remote` → passes.
2. `id=$(tools/remote/stack.sh up | tail -1)` → an id matching the pattern; `tools/remote/stack.sh exec "$id" node -e 'fetch("http://localhost:5173").then(r => console.log(r.status))'` → `200`.
3. Argument passing: `tools/remote/stack.sh exec "$id" node -e 'console.log(process.argv[1])' 'a "b" c'` → `a "b" c`. Exit status: `tools/remote/stack.sh exec "$id" sh -c 'exit 7'; echo $?` → `7`.
4. The e2e smoke above, screenshot looked at.
5. `tools/remote/stack.sh down "$id"` twice → both exit 0; `tools/remote/stack.sh down 'x; id'` → exit 2.
6. `tools/remote/capture.sh` → a local directory with 9 PNGs (3 shots × 3 profiles), `metrics.json` and `renderer.txt`. Read two of the PNGs: they must show the city, not a blank frame.
7. Unreachable: `TAXIWORLD_REMOTE=<a script that exits 255> tools/remote/stack.sh up; echo $?` → `75`.
8. Nothing left behind: `homelab 'ls taxiworld-remote/runs; docker ps -a --filter name=tw-stack --format "{{.Names}}"; docker network ls --filter name=tw- --format "{{.Name}}"'` → nothing of yours. Leave anything named `gate-*` / `tw-gate-*` alone (another worker).
9. Delete the captures directory you fetched locally unless it is under the gitignored `tools/art/captures/`; `git status --short` shows only your new files.

At most 3 attempts per failing check, then report what fails with its output.

## Report

Template in `ro-common.md`, plus: the measurements above, the Chrome flags and why, what the docs worker must know (usage, limits, renderer caveat, any sharp edge), and open questions.
