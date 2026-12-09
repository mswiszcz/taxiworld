# Browser work on the homelab box (reusable brief section)

Point every e2e, preview and visual-pass brief at this file instead of telling the worker to run `npm run dev` and a browser on the Mac. The Mac's headless Chrome renders in software and pins the CPU; the box renders on a GPU. Full reference: `docs/architecture/Remote Offload.md`.

## Rules

- Do not start `npm run dev`, Postgres, Redis or a browser on the Mac. Use a remote stack.
- Every `tools/remote/*` command needs the Bash sandbox off (ssh to the LAN).
- The stack runs a commit, not your working tree. Commit first, or pass the SHA from `git stash create`.
- One stack per worker. Always `down` your stack before you report, also when you fail. If you lost the id, `tools/remote/stack.sh list` prints the running ones; remove only your own.
- Exit code 75 from any of these commands means the box is unreachable. Only then fall back to a local dev server and a local browser (load the `chromium-testing` skill first).

## Budget for visual work

A visual task has no test that goes green, so it gets a fixed budget instead. Every screenshot stays in the worker's context and is paid for again on each later turn.

- The brief names the acceptance check before the worker starts: which views, and what must be true in each. A brief without one goes back to the lead.
- At most 3 capture rounds per worker. One round is: change, one stack run, one look.
- One contact sheet per round, not single screenshots. Capture every view in one stack run and join them into one image (`magick montage`), then read that one image. Read a single full-size shot only for a defect the sheet shows.
- After round 3, stop and report what passes, what still fails and what you would try next. The lead sends a fresh worker with that report; do not keep iterating.
- Capture, verdict and fixes are three workers. The capture worker (Haiku) drives the stack, checks the objective defects (clipping, missing textures, floating props, console errors) and writes the contact sheet and a defect list. The verdict worker reads only the sheet, the defect list and the acceptance check; it starts no stack. Neither of them edits code.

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
