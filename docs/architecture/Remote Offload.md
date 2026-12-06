---
title: Remote Offload
tags:
  - setup
  - tooling
---

# Remote Offload

The gate, the headless captures and the browser e2e can run on a homelab box on the LAN instead of the Mac.

## Why

The Mac runs several agent sessions at once. The gate and headless Chrome on software GL pin its CPU. The box runs them instead.

## The box and how it is reached

`TAXIWORLD_REMOTE` names the command that runs a remote shell command. It defaults to `homelab`, an ssh wrapper. The wrapper receives the remote command as its arguments and passes stdin and stdout through. It cannot take ssh options.

The scripts need this from the box:

- Docker usable without sudo. The scripts call `docker` directly.
- bash as the login shell.
- A GPU at `/dev/dri` for the stack. The gate does not use it.

Nothing is installed on the host. All state is under `~/taxiworld-remote/`: one directory per run in `runs/<id>/` and the shared `npm-cache/`. Every container, network and the browser image is named `tw-…`. No ports are published. Containers talk over a private Docker network.

## What is shipped

The scripts send a commit with `git archive`. Uncommitted changes are not shipped. Commit first, or pass the SHA from `git stash create`.

A ref is resolved on the Mac with `git rev-parse --verify --quiet "<ref>^{commit}"`. Only the 40-hex SHA reaches the remote command.

## Gate

```sh
npm run remote:gate -- [ref]
tools/remote/gate.sh [ref]
```

`ref` defaults to `HEAD`. The gate ships the commit to `~/taxiworld-remote/runs/gate-<sha>-<time>-<pid>/` and runs these steps in `node:24.22.2-bookworm` with `CI=1`:

| Step        | Command                       |
| ----------- | ----------------------------- |
| `install`   | `npm ci --no-audit --no-fund` |
| `test`      | `npm test`                    |
| `typecheck` | `npm run typecheck`           |
| `lint`      | `npm run lint`                |

Each step prints a `::: <name>` header. At the end it prints `:::` and one line per step, `PASS <name> <seconds>s` or `FAIL <name> <seconds>s`. Only a failed `install` skips the later steps. A failed `test` still runs `typecheck` and `lint`.

On exit the gate removes its run directory and any container it started. The npm cache stays.

One gate runs on the box at a time. A second gate ships its commit, prints `gate: waiting for another gate on the box` and waits for the lock `~/taxiworld-remote/gate.lock`. Gates that ran side by side each started a full set of test workers, and the heavy client tests (`check.london.city.test.ts`, `riverBank.city.test.ts`) timed out.

Measured on an idle box: about 1 min 40 s in total (install 3 s, tests 59 s, typecheck 14 s, lint 15 s).

| Exit | Meaning                                 | What an agent does                                              |
| ---- | --------------------------------------- | --------------------------------------------------------------- |
| 0    | Every step passed                       | Continue.                                                       |
| 1    | A step failed                           | Read the output. It is a real failure.                          |
| 2    | Usage error or unknown ref              | Fix the call.                                                   |
| 75   | The box is unreachable (ssh status 255) | Run `npm test`, `npm run typecheck` and `npm run lint` locally. |

## Stack

`tools/remote/stack.sh` (or `npm run remote:stack`) manages a stack: Postgres 18, Redis 8 and an app container. The app container runs the server and the Vite client on a private network. Postgres and Redis keep their data in tmpfs.

```sh
tools/remote/stack.sh up [ref]
tools/remote/stack.sh exec <id> <cmd...>
tools/remote/stack.sh fetch <id> <path> <local dir>
tools/remote/stack.sh down <id>
tools/remote/stack.sh list
```

- `up` ships the commit, builds the browser image if needed, starts the services and prints the id. The id has the form `stack-<12 hex of the sha>-<epoch>-<pid>`. Warm, `up` takes about 10 s. The first run also builds the browser image (about 70 s) and pulls `postgres:18` and `redis:8`. The image is 3.15 GB. `up` waits for Postgres for up to 60 s, then waits up to 120 probes, 5 s apart, for the server on `:3000` and the client on `:5173`. If the app container stops, `up` prints its last log lines and fails.
- The image tag is `tw-browser:<first 12 hex of the Dockerfile's sha256>`. A changed Dockerfile rebuilds the image.
- Several stacks can run at once. Each has its own id, network and containers.
- `list` prints the ids of the stacks on the box, one per line.
- If `up` fails, it tears its stack down. On exit 75 `up` still tries the teardown once.
- `up` fails on a box without `/dev/dri/card0` and `/dev/dri/renderD128`.

End-to-end example:

```sh
id=$(tools/remote/stack.sh up)
tools/remote/stack.sh exec "$id" mkdir -p shots
tools/remote/stack.sh exec "$id" agent-browser --session a open http://localhost:5173
tools/remote/stack.sh exec "$id" agent-browser --session a screenshot shots/landing.png
tools/remote/stack.sh fetch "$id" shots ./remote-shots
tools/remote/stack.sh down "$id"
```

`fetch` copies a path from the app container's `/repo` into the local directory. The path's last segment becomes a folder there, so the example above writes `./remote-shots/shots/landing.png`. `down` removes the stack's containers and network and its run directory.

## Capture

```sh
npm run remote:capture -- [ref] [-- <art:capture options>]
```

`capture.sh` brings up a stack for the ref, runs `tools/art/capture.ts` inside it with the options you pass, and fetches the result. The default capture is 3 shots × 3 profiles. Measured: about 90 s, 9 PNGs plus `metrics.json` and `renderer.txt`.

The files land in `tools/art/captures/<UTC time>-<short sha>/` on the Mac. That directory is gitignored. The stack is torn down when the capture ends. `capture.sh` sets `--out` itself and refuses one from the caller (exit 2).

### Before and after

Capture the base commit and the head commit, then diff the two directories:

```sh
npm run remote:capture -- <base sha>
npm run remote:capture -- <head sha>
npm run art:diff -- <before dir> <after dir>
```

There is no stored baseline: a before-set for any commit takes about 90 s. Two runs of one commit in separate stacks were identical (12 frames, 0.00 % changed pixels, RMSE 0.0000, measured 2026-12-06 on `9e27da6`), so a changed pixel comes from the code. The software renderer on the Mac differs between sessions on about 8 % of a desktop frame ([[Improvement Loop]]).

> [!warning] Renderer
> Never diff a capture against one made by another renderer. Check `renderer.txt` first. See [[Improvement Loop]].

`renderer.txt` holds the browser's unmasked renderer string. On the box it reads `ANGLE (AMD, Vulkan 1.4.305 (AMD Radeon Graphics (RADV GFX1201) (0x00007551)), radv)`.

## GPU

- The browser runs on the box's AMD GPU through ANGLE on Vulkan. The app container sets `AGENT_BROWSER_ARGS=--use-angle=vulkan`, so every `agent-browser` call starts Chrome the same way. Passing `--args` on a single call instead makes a later call relaunch Chrome without them, on SwiftShader.
- Debian bookworm's Mesa 22.3 cannot drive this GPU (RDNA4, gfx1201). The browser image is based on `node:24.22.2-trixie` and takes Mesa from trixie itself (25.0.7 when measured). The gate image stays on bookworm.
- On the GPU, `EXT_disjoint_timer_query_webgl2` is present and `__camera.stats.gpu` is defined. Example, desktop profile: scene 0.73 ms, bloom 0.16 ms, output 0.03 ms.
- On SwiftShader that timer is undefined. See [[Client]], "Headless numbers".
- `agent-browser` is pinned to 0.39.0 and Chrome for Testing to 158.0.8127.107 in the image, so a rebuild cannot change the renderer by itself. Raise the two versions together, then take new before-captures.

> [!warning] Compare captures from one renderer only
> The SwiftShader noise figures in [[Improvement Loop]] do not apply to GPU runs. Runs from different renderers are not comparable.

## Sharp edges

- Vite runs with `--host ::`, so `http://localhost:5173` answers Node's `fetch` inside the container.
- `agent-browser` screenshot paths resolve against `/repo`. Create the folder first with `exec <id> mkdir -p shots`.
- `agent-browser close` followed at once by `open` in the same session can fail with "Failed to connect". Use another session name or retry.
- `capture.ts` calls git. So `up` makes the snapshot a minimal git repository whose `HEAD` is the SHA.
- A command run through `exec` that itself exits 255 is reported as 75.
- There is no SwiftShader switch. `up` fails on a box without the DRI devices.
- A stack whose agent was killed, or one that lost its connection during `up`, keeps running. `tools/remote/stack.sh list` prints the running ids; remove one with `tools/remote/stack.sh down <id>`.
- A running stack still shares the CPU with a gate. If a gate goes red only on test timeouts while a capture or e2e run is busy, run it again.

## Agent briefs

`docs/superpowers/ledger/briefs/remote-browser.md` is the section to point e2e, preview and visual-pass workers at. It holds the rules (no local dev server or browser, one stack per worker, always `down`) and the command sequence.

## In the Claude Code sandbox

Every script here needs the sandbox off. The ssh connection to the LAN is blocked inside it. See [[Local Setup]].
