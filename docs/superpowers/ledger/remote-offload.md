# Remote offload — ledger

Move the gate and the headless browser work from the Mac to the homelab box. Integration branch `feat/remote-offload`, base `f7abeb6ed0ae426b1219d48cf8fbb059b5cfd7e9`.

## Decisions

- The user approved steps 1–3 (gate script, browser stack, docs) on 2026-12-06 and asked for `/power-rangers`.
- The box is reached through a command that takes a remote shell command as its arguments. Default `homelab` (the user's ssh wrapper), override with `TAXIWORLD_REMOTE`. The wrapper cannot pass ssh options.
- Nothing is installed on the box's host. Everything runs in Docker. No published ports (the box's `:3000` is taken).
- Code travels as `git archive <sha>` over ssh. The repo has no git remote. Uncommitted changes are not shipped.
- All remote state lives under `~/taxiworld-remote/` (`runs/<run id>/`, `npm-cache/`). Every container, network, volume and image name starts with `tw-`.
- Exit codes shared by every script: `0` pass, `1` a step failed, `2` usage or unknown ref, `75` the box is unreachable (ssh status 255). Agents fall back to the local gate on `75` only.
- Remote gate is the default for agents; local is the fallback.
- Advisor: off this session.
- Builder check skipped: the T1 brief carries the full script, and T2 is an Opus spike that owns its design inside a fixed interface.

## Box facts (measured 2026-12-06)

Ubuntu 24.04, x86_64, Ryzen 5 5600 (12 threads), 62 GB RAM, 64 GB free disk, Docker 29.8.2, git 2.43, no Node. AMD GPU `1002:7551`, driver `amdgpu`, 32 GB VRAM, `/dev/dri/card0` and `/dev/dri/renderD128`; user is in groups `video` (44) and `render` (993). Ollama holds about 23 GB of VRAM. Other containers on the box: `ollama`, `open-webui`, `searxng`, `storykit-pipeline`. Trial gate on `f7abeb6` in `node:24.22.2-bookworm`: install 4 s, vitest 58 s (264 files, 3920 tests), typecheck 13 s, lint 15 s, all green.

## Tasks

| #   | Task                                                               | Tier  | Branch                | Depends | Status                                       | Verified SHA | Next action     |
| --- | ------------------------------------------------------------------ | ----- | --------------------- | ------- | -------------------------------------------- | ------------ | --------------- |
| T1  | `tools/remote/gate.sh` + `gate-steps.sh`                           | haiku | `ro-gate`             | —       | merged                                       | `af73708`    | —               |
| T2  | Browser stack: image, `stack.sh`, `capture.sh`                     | opus  | `ro-stack`            | —       | merged                                       | `7343417`    | —               |
| M   | Merge, add npm scripts, lead check                                 | lead  | `feat/remote-offload` | T1, T2  | done                                         | —            | —               |
| T3  | Docs: `docs/architecture/Remote Offload.md`, `CLAUDE.md`, index    | haiku | `ro-docs`             | M       | merged                                       | `abf54e4`    | —               |
| R   | Review of the merged range                                         | opus  | —                     | M       | done                                         | `ce99b64`    | —               |
| G   | Gate on the merge result with current `main`, then merge to `main` | lead  | —                     | R       | green on `3c19808` (remote gate, second run) | `3c19808`    | merge to `main` |

## Worker runs

| #   | Tier  | Kind         | Task                      | Wall time | Outcome  | Notes                                                                                                                                                                                                       |
| --- | ----- | ------------ | ------------------------- | --------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | haiku | impl         | T1 gate script            | 6 min     | clean    | Script given in full; all 7 live checks done.                                                                                                                                                               |
| 2   | opus  | spike + impl | T2 browser stack          | 24 min    | clean    | GPU works through ANGLE on Vulkan with Mesa from backports. Lead reran `capture.sh`: 9 PNGs, city rendered, box left clean. Left `~/taxiworld-remote/spike/` on the box (the rm guard blocked its cleanup). |
| 3   | haiku | docs         | T3 docs                   | 3 min     | clean    | Corrected two brief slips (tag list style, which failures skip steps). Flagged the double `--out` in `capture.sh`.                                                                                          |
| 4   | opus  | review       | merged range              | 6 min     | accurate | S1/S2/S3 0/1/8. S2: a dropped connection during `up` left containers running.                                                                                                                               |
| 5   | opus  | fix round    | 8 review fixes (`ro-fix`) | 8 min     | clean    | Same worker as T2, resumed. Image moved to trixie, built first try.                                                                                                                                         |

## Findings

- `server/src/http/parties.test.ts` › "plays through results and back to room" is load-sensitive on `main`: it passed twice on the idle box (trial, T1's run) and failed twice ("nothing arrived within 11s of game time") while T2 held the box at load 10 of 12 threads. `driveUntil` mixes fake timers with real I/O turns. Not caused by this branch. A gate that shares the box with a running stack can go red on it.
- The same test failed in 4 of 8 gate runs on the box today, once with nothing else running there. The remote gate is only as stable as that test. Fixed in `3dabead`: `driveUntil` now keeps turning the real event loop for up to 10 s after the game-time budget (12 runs under load on `main`: 2 failed; 30 runs with the fix: 0 failed).
- Left on the box for the user to remove: `~/taxiworld-trial/` (the lead's first trial), `~/taxiworld-remote/spike/` (T2's probes; the Mac's rm guard blocked the cleanup), images `node:24.22.2-trixie` and `tw-browser:e7c5d92117ee` (superseded).
- Gates that overlapped starved each other (five client tests timed out at load 21). `9e27da6` puts the gate behind a lock on the box: one gate at a time.

## Follow-ups (2026-12-06)

- `stack.sh list`; `capture.sh` refuses a caller's `--out`; Chrome for Testing pinned to 158.0.8127.107 in the image.
- GPU captures are repeatable: two runs of `9e27da6` in separate stacks, 12 frames, 0.00 % changed. Before-sets are taken by capturing the base commit. Kept locally (gitignored): `tools/art/captures/2026-12-06T15-21-00-9e27da6` (4 shots × 3 profiles) and `2026-12-06T15-25-27-9e27da6` (corner × 7 fx, desktop).
- `briefs/remote-browser.md` is the reusable section for e2e and visual-pass workers; `CLAUDE.md` points at it.
