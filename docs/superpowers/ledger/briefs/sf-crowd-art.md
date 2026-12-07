# T4 · Crowd art: regenerate the skirt figures, then random faces

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/sf-crowd-art`, branch `sf/crowd-art`. Task id for scratch: `sf-crowd-art`.

Read first: `docs/superpowers/ledger/briefs/sf-common.md`; `docs/art/Model Delivery.md` (whole: Tripo generates, Blender does everything after; crowd figures at 368–402, colour zones 403–428); `docs/art/Tripo Queue.md` lines 50–75; `tools/art/tripo/assets.tsv` lines 56–61; `tools/art/intake.py`, `tools/art/intake_core.py`; `client/src/render/models/library.ts` lines 1–15 (`CROWD_FIGURES`), `people.ts`, `crowdMaterial.ts`, `crowdRig.ts`; `client/src/render/instanceLayer.ts` lines 100–140; `client/src/render/crowd.ts` lines 350–365 (member look); `docs/superpowers/specs/2026-12-06-crowd-figures-design.md`.

Two parts, in this order, one commit each. Report after both.

## Part 1 · Regenerate the female figures whose skirts are broken

User: "Skirts on the girls have broken mesh, regenerate those models." The user asked for regeneration, so do not try a Blender repair of the old mesh first.

1. Render each of the three female `ped_*` figures in `client/public/models/` (near model) as a full-size strip: front, back, side, and one mid-walk pose from `crowd_anims.glb`. Decide from the renders which have a skirt or dress with a broken mesh (holes, torn or inverted faces, legs poking through, the hem tearing apart when skinned). `ped_casual_woman` (pleated skirt, `assets.tsv:57`) is the known one. Keep the "before" strips.
2. For each broken figure, regenerate it through the documented pipeline: board images with `tools/art/tripo/generate.sh` (Codex; needs network, sandbox off), Tripo multiview to model through the Tripo MCP tools (find them with ToolSearch "tripo"), raw GLB into `tools/art/tripo/models/` (git-ignored), then `npm run art:intake -- <raw glb>` (Blender), then `npm run art:check`.
3. Why skirts break: a skirt is one shell stretched between two leg bones. Write the prompt and do the intake so the result survives the walk and the new faster gaits: a knee-length or shorter A-line skirt with a simple closed silhouette (no pleats modelled as thin separate sheets, no floating panels), one watertight shell with the legs, T-pose or A-pose with legs slightly apart. Change the `assets.tsv` prompt line accordingly. If Tripo still returns a torn skirt after two generations of one figure, change the approach rather than repeat: fix the skinning weights or rebuild the skirt shell in Blender through the `tools/art/` scripts, and say so in the report.
4. Codex image generation has a shared usage limit. If it refuses, stop and report; do not retry in a loop. Tripo credits: at most 3 model generations per figure.
5. Budgets in `tools/art/budgets.json` hold. The far model (`ped_*_far.glb`) and the crowd atlas cell are rebuilt by the intake; check both. Every model file you did not regenerate must stay byte-identical (`git status` shows only the intended files).
6. Render the "after" strips, same poses, plus a mid-stride pose at a long stride (a run will be added by another worker). Read them at full size. The skirt must be closed and whole in every view.

Commit part 1.

## Part 2 · Random faces for crowd figures

User: "For crowd characters, we need random faces." Today each figure's face is painted once into its atlas cell (`Model Delivery.md:375`), so six figures means six faces, and every copy of a figure has the same face.

Behaviour required (internals are yours):

1. Every crowd member shows one of at least 8 distinct faces. The face is picked from the member's hashed look (`crowd.ts:358-362`, look 0–1023), so it is stable for that member across frames, reculls and sessions, and independent of which figure and which outfit colours the member has (two copies of the same figure standing side by side usually have different faces).
2. Faces differ in ways that read from the chase camera at 5–15 m on the near layer: eye shape and spacing, brows, mouth, and some with glasses, a moustache or beard, freckles or blush. They keep the game's flat low-poly style and sit correctly on the skin tint of the member's skin zone (dark and light skin both read). Beards go only on the male figures.
3. The far layer does not get faces (detail where seen). No new draw calls. No per-frame allocation. No extra texture larger than 512 px; prefer cells in the existing crowd atlas or one small face sheet. KTX2 through `tools/art/ktx2.sh` like the other textures, with the quality-profile variants the crowd atlas already has.
4. The face must stay on the head through every clip (it is part of the skinned head, or mapped in head space).
5. The face art is produced by a script in `tools/art/` (Blender or drawn procedurally), not hand-placed, so it can be re-baked. `assets.tsv:20` lists an unused `face_features` decal sheet; use it only if it helps. Wire the bake into the existing `art:*` npm scripts and `npm run art:check` (every face cell holds baked texels).
6. Customers and persona characters (the player's driver, passengers with persona faces) are out of scope and must not change.

Shared file warning: another worker is changing walker movement in `client/src/render/walkers.ts`, `crowd.ts`, `crowdMotion.ts` and the `drawCrowd` function in `worldView.ts`. Do not edit those. Derive the face index from data the instance already carries (the look feeds `dressedPerson` in `people.ts` and the zones vec4 in `instanceLayer.ts:108-111`). If you cannot avoid a line in `drawCrowd` or `crowd.ts`, keep it to the smallest possible diff and name it in the report.

Tests: face pick is stable per look and spreads over all faces (over the 1,024 looks every face index occurs, none more than twice its fair share); two members with the same figure and different looks can differ in face; the far layer's material has no face lookup. No tests for constants. After the tests pass, break each rule once and note which test went red.

## Verify by looking

Commit, then follow `docs/superpowers/ledger/briefs/remote-browser.md`. Capture from the chase camera on a busy London pavement and from a dev crowd view (`client/src/dev/crowd*.ts`): a line-up of at least 12 near members showing different faces, including two copies of one figure with different faces, on light and dark skin; and the regenerated skirt figures walking, front and back. Read every screenshot at full size. A face that is a smudge at 10 m is not done: make the features bolder.

## Fence

`tools/art/tripo/assets.tsv`, `tools/art/tripo/out*/ped_*` boards, `tools/art/intake.py`, `tools/art/intake_core.py`, new face script under `tools/art/`, `tools/art/budgets.json` (only if a face texture needs an entry), `tools/art/check.ts`, `tools/art/source/crowd_atlas.*`, `client/public/models/ped_*.glb`, `client/public/textures/crowd-*.ktx2` and any new face texture, `client/src/render/models/library.ts`, `people.ts`, `crowdMaterial.ts`, `client/src/render/instanceLayer.ts`, `client/src/render/figures.ts`, `client/src/render/quality.ts` (only for a new texture's profile entry), `package.json` (art script entry only), and the tests of these files. Not `crowd_anims.py` or `crowd_anims.glb`.

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/sf-crowd-art
timeout 600 npx vitest run --project client client/src/render
timeout 600 python3 tools/art/intake_test.py
timeout 600 npx vitest run tools/art
timeout 600 npm run art:check
timeout 600 npm run typecheck
timeout 600 npm run lint
```

All pass with zero warnings. (If `npx vitest run tools/art` is not how the `tools/art/*.test.ts` files run in this repo, find the project name in the vitest config and use it.)

## Report

The template in sf-common.md. Under "Measured": which figures were regenerated and why, Tripo generations used, triangle counts before and after, number of faces, face cell size and texture sizes per profile, how the face index is derived. Under "Screenshots": before and after strips and the line-up.
