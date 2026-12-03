# Ledger: wall layers (dirt, noise, wall normal maps)

Request (2026-12-03): "Can you create multiple textures, overlay them on buildings, add some dirt, and noise so those buildings dont look flat? Also we need normal maps for bricks on those buildings"

Integration branch `feat/wall-layers`, base `8f21e06`. Worktree `.claude/worktrees/feat/wall-layers`.

## Decisions

- Dirt and noise layers are painted by Codex (`tools/art/textures/generate.sh`), not generated procedurally. The other Taxiworld session (taxiworld-fb) said go: it is not using Codex. Max 3 parallel jobs.
- Real tangent-space normal maps for brick, stone and stucco, derived from the accepted colour tiles so they line up. They replace the screen-space derivative bump (`surfaceHeight`/`reliefNormal`) on walls.
- Every quality profile gets the same layers. No phone-only reduction.
- Build on the existing walls-pack layout: `weathering_macro` stays in walls channel A. New dirt extends it, no parallel grime system (asked by taxiworld-fb).
- taxiworld-fb has a worker on `client/src/render/skyline.ts`: don't touch that file.

## Tasks

| ID     | Tier | Task                                                              | Status | Branch           | SHA     |
| ------ | ---- | ----------------------------------------------------------------- | ------ | ---------------- | ------- |
| layers | opus | Codex dirt tiles, wall normal maps, packing, shader layers, tests | merged | feat/wall-layers | 0715eea |
| docs   | —    | Textures, Graphics Gap, City and Landmarks                        | merged |                  | 0715eea |

Next action: none. Gate green at `0715eea` (208 files, 3,294 tests, lint, typecheck). Open: office grime strength, wall-top attribute for cornice soot, phone frame time.

## Worker runs

| #   | Tier | Kind | Task   | Wall time | Outcome    | Notes                                                                                                                                      |
| --- | ---- | ---- | ------ | --------- | ---------- | ------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | opus | impl | layers | ~30 min   | too subtle | brick normals good at 10 m; dirt and mottle invisible at 40 m (1.9 % RMSE frame diff); plain/office walls had no layers; 3 Codex jobs used |
| 2   | opus | impl | layers | ~25 min   | accepted   | drips, soot and mottle readable at 40 m; plain/office walls covered (+2 samples); gothic drips checked at Parliament; 0 Codex jobs         |
