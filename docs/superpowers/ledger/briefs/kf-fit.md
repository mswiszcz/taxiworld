# kf-fit: fit raw Tripo kit pieces onto the body

Read `ps-common.md` in this directory first (workers do not commit; no new dependencies; never read `.env` files; foreground commands with `timeout`; `trash` not `rm`; temp files in `$TMPDIR`).

## Why

Tripo returns each kit piece alone: its own scale, centred on its own bounds, facing Tripo's default. Intake (`tools/art/intake.py`) expects a piece already sitting on the body ([[Model Delivery#Pieces]]). There are 38 pieces, so the fit is automatic. Another session owns `tools/art`: you add NEW files only.

## Read first

- `docs/art/Model Delivery.md` (all of it), `docs/art/Tripo Queue.md` section 2.
- `tools/art/intake_core.py`: `fit_landmarks`, `regions`, `PIECE_BONES`, `body_height`, `FACING_TURN`, `QUEUE`, `PIECE_KINDS`, and how a piece is checked against its region. `tools/art/intake.py`: `stand_body` and the piece path in `main`. `tools/art/intake_standin.py` shows how stand-in pieces are built from body measurements (useful as the target shapes). `tools/art/intake_test.py` for the test style.
- Raw inputs: `/Users/mswiszcz/Labs/Taxiworld/tools/art/tripo/models/<name>.glb` (git-ignored, in the MAIN checkout; meshopt-compressed GLBs that Blender 5.2 imports). `hair_neat.glb` and `top_tshirt.glb` are there now; the others arrive while you work (all 8 hair and 7 tops first, then hats, glasses, 4 more tops, bottoms, shoes, gloves, bags). Previews of each: `…/models/_previews/<name>.webp`.
- Bodies to fit on: intake outputs, frame Blender Z up, +X forward, +Y left, metres, feet on z = 0, origin between the feet; male 1.75 m, female 1.68 m. The real ones will appear at `/Users/mswiszcz/Labs/Taxiworld/tools/art/tripo/models/_bodies/body_base_male.glb` and `body_base_female.glb`; until they exist use the stand-ins `client/public/models/body_base_male.glb` / `body_base_female.glb` (same frame). The body path is a parameter.
- Blender: `/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python-exit-code 1 --python <script> -- <args>`. It runs only with the sandbox off.

## Build

1. `tools/art/fit_core.py`: pure Python (no `bpy`), the rules: given the body's landmarks (from `intake_core.fit_landmarks`) and the piece's kind, name and measured bounds/shape facts, return the transform (uniform or per-axis scale, rotation about Z, translation) that puts the piece on the body. It must import and reuse `intake_core` (landmarks, `regions`, kinds): never copy a number that `intake_core` owns.
2. `tools/art/fit.py`: the Blender script. `fit.py <raw.glb> --body <body.glb> [--kind-body male|female] --out <dir>`: imports the raw piece, finds its facing and up, applies the rule, exports `<name>.glb` holding only the piece in the body frame, textures kept, ready for `npm run art:intake -- <out>/<name>.glb`. The asset name is the file name and must be in `QUEUE`.
3. `tools/art/fit_test.py`: plain Python unit tests of `fit_core` in the style of `intake_test.py`. For every kind: the fitted bounds lie inside `intake_core.regions(...)` for that kind on both body heights; each decision below has a test that fails when the rule is broken.
4. `tools/art/fit_sheet.py` (Blender): renders a contact sheet, one cell per fitted piece on the body (front three-quarter view, body in neutral grey, piece in its texture), labelled with the name. This sheet is what the user judges.
5. `package.json`: scripts `art:fit` and `art:fit:sheet` next to `art:intake` (same Blender flags). Add `python3 tools/art/fit_test.py` wherever `intake_test.py` is run in the `test` script.
6. `docs/art/Model Delivery.md`: a new section "Automatic fit" (what it does per kind, the decisions below, the commands); change the "No Blender?" callout accordingly. Obsidian Markdown, every sentence backed by code.

## Decisions to make and write down

- **Orientation.** Find up and front of the raw piece from the data, not from an assumption; verify on the real files which way Tripo delivers (the bodies session found the front along glTF +Z). Symmetric pieces: the mirror plane gives the left-right axis; front/back needs a per-kind cue (a cap's brim, a top's neck opening lower at the front, toes ahead of heels, glasses arms pointing back, hair's face opening). Where no cue is reliable, trust the delivered facing and say so.
- **Scale.** Uniform by default (never squash a piece). Hair and hats: fit the head opening to the skull width and depth, not the outer bounds (spikes, curls, a brim and a ponytail must not shrink the cap part). Tops: fit the torso (neck to hem by the garment's own length ratio: a crop top ends above the waist, a hoodie or blazer below it), sleeves along the A-pose arms; if the raw sleeve angle differs from the body's arm angle, say how you handle it (rotate the sleeves, or accept and let the weights carry it) and show it on the sheet. Bottoms: waist at the body's waist, hem by the garment's own leg-length ratio (shorts and the skirt keep their length; trousers reach the ankle). Shoes: a delivered pair is split into left and right and each placed on its foot, toes forward; a single shoe is mirrored. Gloves: same for hands. Glasses: bridge on the nose landmark, width to the face. Bags: backpack on the back between the shoulders; the shopping bag in the right hand region (check what `regions` allows for `bag`).
- **Hair below the neck** (ponytail, long wavy, bob): do not squash it into the head region. If `regions` rejects the natural length, do NOT edit `intake_core.py`: report the exact bound that would be needed.
- **Penetration.** After the fit, measure how much of the body surface pokes through the piece (sample points) and push the piece out uniformly by a small margin where needed; report the remaining worst case per piece.
- A piece that cannot be fitted fails with a message naming the piece and the reason; it never writes a wrong file silently.

## Run

Fit every raw piece that exists under the main checkout's `tools/art/tripo/models/` at the time you finish (list which were missing) onto the male body into `/Users/mswiszcz/Labs/Taxiworld/tools/art/tripo/models/_fitted/male/`, run the pure region check on each result, render the sheet to `/private/tmp/claude-501/s/598294828706/scratchpad/kitrefs/fit-sheet-male.png`, and LOOK at it: every cell. Do not run `art:intake` into `client/public`.

## Fence

New files `tools/art/fit_core.py`, `fit.py`, `fit_test.py`, `fit_sheet.py`; `package.json` (scripts only); `docs/art/Model Delivery.md`. Nothing else. If `intake_core.py` needs a change, stop and report it.

## Done check

```
timeout 300 python3 tools/art/fit_test.py
timeout 300 python3 tools/art/intake_test.py
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx prettier --check package.json "docs/art/Model Delivery.md"
```

After the tests pass, break each rule once and report which test went red.

## Report

Under 3,000 characters: the decisions (one line each), per piece fitted ok / failed with reason and the worst penetration, what the sheet shows that is wrong, changes you need in `intake_core.py` (exact), the mutation check, the done-check results.
