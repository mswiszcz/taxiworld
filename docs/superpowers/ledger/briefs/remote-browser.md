# Browser work on the homelab box (reusable brief section)

Point every e2e, preview and visual-pass brief at this file instead of telling the worker to run `npm run dev` and a browser on the Mac. The Mac's headless Chrome renders in software and pins the CPU; the box renders on a GPU. Full reference: `docs/architecture/Remote Offload.md`.

## Rules

- Do not start `npm run dev`, Postgres, Redis or a browser on the Mac. Use a remote stack.
- Every `tools/remote/*` command needs the Bash sandbox off (ssh to the LAN).
- The stack runs a commit, not your working tree. Commit first, or pass the SHA from `git stash create`.
- One stack per worker. Always `down` your stack before you report, also when you fail. If you lost the id, `tools/remote/stack.sh list` prints the running ones; remove only your own.
- Exit code 75 from any of these commands means the box is unreachable. Only then fall back to a local dev server and a local browser (load the `chromium-testing` skill first).

## Steps

```sh
id=$(tools/remote/stack.sh up <sha> | tail -1)
tools/remote/stack.sh exec "$id" mkdir -p shots
tools/remote/stack.sh exec "$id" agent-browser --session a open http://localhost:5173
tools/remote/stack.sh exec "$id" agent-browser --session a snapshot -i
tools/remote/stack.sh exec "$id" agent-browser --session a screenshot shots/landing.png
tools/remote/stack.sh exec "$id" agent-browser --session a errors
tools/remote/stack.sh fetch "$id" shots "$TMPDIR/run"
tools/remote/stack.sh down "$id"
```

- Inside the stack the client is `http://localhost:5173` and the server `http://localhost:3000`, as on the Mac. The database and Redis are empty and private to the stack.
- A second player is a second session name (`--session b`) in the same stack.
- Screenshot paths are relative to the repo root in the container and the folder must exist. `fetch` copies a path into a local directory; read the PNGs there with the Read tool.
- Dev camera views work the same way: open `http://localhost:5173/dev/camera.html?…`, wait for `window.__camera.ready` with `agent-browser eval`, then take the screenshot.
- `agent-browser close` followed at once by `open` in the same session can fail with "Failed to connect": use a new session name.

## Before and after captures

```sh
npm run remote:capture -- <base sha>
npm run remote:capture -- <head sha>
npm run art:diff -- <before dir> <after dir>
```

Each run prints its directory under `tools/art/captures/`. Two runs of one commit on the box's GPU are identical (0.00 % changed pixels, measured 2026-12-06), so any changed pixel comes from the code. Never diff against a capture whose `renderer.txt` names another renderer.
