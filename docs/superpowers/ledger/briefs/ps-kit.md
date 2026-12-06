# ps-kit: intake extensions and a stand-in kit that ships

Read `ps-common.md` in this directory first. You own the art pipeline side: design within the rules below, measure before you decide. Blender (`/Applications/Blender.app`), `basisu` and ImageMagick run only OUTSIDE the sandbox; run those commands unsandboxed and say so in the report. If one of the tools is missing, stop and report.

## Read first

- Spec sections "Face choices", "Art production" is superseded by "Relation to the fidelity work", "Parts and order" part 1, "Decisions".
- `docs/art/Model Delivery.md` (all), `docs/art/Tripo Queue.md` section 2.
- `tools/art/intake_core.py` (pure rules), `tools/art/intake.py` (Blender flow), `tools/art/intake_standin.py`, `tools/art/intake_dryrun.sh`, `tools/art/intake_test.py`, `tools/art/intake.test.ts`, `tools/art/check.ts`, `tools/art/budgets.json`.
- `shared/src/persona.ts`: `PERSONA_PIECE_IDS` and `FACE_PRESETS` are the names you must match.

## Changes

1. **Queue.** Add `top_blazer`, `top_tweed_jacket`, `top_hivis`, `top_oxford` to `QUEUE`. After this, the set of kit piece names in `QUEUE` must equal `PERSONA_PIECE_IDS`; add a test in `tools/art/intake.test.ts` that reads both and compares (the Python list can be exported with a one-line `python3 -c` call or parsed; pick the simpler). Measure whether the atlas still packs (`atlas_slots`). If it does not, reduce the tops and bottoms cell from 192 px to 160 px and report the fill before and after. No model has been delivered yet, so cells may move.
2. **Nose.** An optional sixth face part, object `nose`, material `nose`. The five existing parts stay "all or none". A body without `nose` is accepted: intake prints `no nose part` and skips the nose presets. The nose counts toward the face triangle budget.
3. **Face presets.** For each feature in `FACE_PRESETS` and each preset except the first, intake builds a shape key named `<feature>_<preset>` (`eyes_wide`, `eyes_narrow`, `eyes_sleepy`, `eyes_sharp`, `eyes_big`, `mouth_wide`, `mouth_small`, `mouth_full`, `mouth_smirk`, `nose_long`, `nose_broad`, `nose_pointed`, `nose_flat`).
   - Define them in `intake_core.py` next to `EXPRESSION`, as data plus a pure offset function, the way expressions are done (per face part, from the part's bounding-box centre and half-size, scaled by body height). `eyes_*` moves both eyes mirrored and may move the brows with them; `mouth_*` the mouth; `nose_*` the nose.
   - Each preset must be clearly different from the basis at badge size: design the offsets, render the stand-in head with each (see the turntable step below) and look at them.
   - Presets add to expressions: a test asserts that `expression + preset` offsets equal the sum (keys are independent relative keys).
   - Unit tests in `intake_test.py` for the pure function (mirror symmetry of the eyes, zero offset for vertices outside the part, scaling with height).
   - The TypeScript test asserts that the exported body GLB carries exactly these key names for the presets (compare with `FACE_PRESETS` from shared).
4. **Refit to the female body.** When intake processes a piece fitted on the male body (the default), it also writes the female fit: `client/public/models/<name>_f.glb`. Refit by mapping each vertex through the skeletons: express it in the frame of its male bone(s) (use the rigid weights you already compute), scale along and across the bone by the female/male segment length and radius ratios, and place it in the female bone frame; blend by weights at joints. `--body female` keeps its meaning (a hand-fitted piece): it then writes only `<name>_f.glb` and does not touch the male file. The female file uses the same atlas cell and UVs as the male one. Run `fit_problems` against the female landmarks on the refit result: a problem is a warning printed with the piece name, not a failure (the hand-made override exists for those). Pure maths in `intake_core.py` with unit tests (identity when both skeletons are equal; a point on a bone stays on the bone; ratios applied).
5. **Stand-ins for every piece.** `intake_standin.py` builds a simple but recognisable stand-in for both bodies (with the six face parts) and for each of the 38 pieces, each in one main light colour so tints read (see Model Delivery "Skin and tints"), fitted on the male stand-in body. Distinct silhouettes matter more than detail: a ponytail must not look like a bob, a hoodie has a hood, a skirt flares. Keep each well under its family budget.
6. **Ship the stand-in kit.** Add an npm script `art:kit:standin` that builds the stand-ins and runs every one through the real intake into `client/public/models/` and `client/public/textures/character_kit-*.ktx2` (bodies first), then `art:check`. Run it. The output files are committed (by the lead): report their total bytes.
   - `budgets.json`: give the kit its own byte group, separate from the 1.5 MB vehicles-and-characters group, sized from what you measured plus about 30 % headroom; the kit is fetched on demand, not at startup. State the numbers in bytes.
   - The dry run (`art:intake:dryrun`) and the two fixtures in `tools/art/intake_fixtures/` keep working; refresh the fixtures so they carry the nose and the preset keys.
7. **Turntable check.** Render one contact sheet PNG (outside the repo, in `$TMPDIR` or the worktree's git-ignored area) showing: both bodies front and side, every piece on the male body and on the female body, and the head with each face preset. Look at it yourself, fix what is broken (pieces floating, inside the body, mirrored), and give its absolute path in the report so the lead can look.

## Rules

- Keep every existing limit and check in intake. Do not weaken a test to make it pass; never delete fixture assertions.
- Deliveries from Tripo must keep working exactly as documented in Model Delivery, plus the additions above. A real delivery of `<name>.glb` later replaces the stand-in with `npm run art:intake -- …` and no code change.
- Another session works on this pipeline on `main`. Keep your diff focused; do not reformat or reorder code you do not change.
- Python: follow the style of the files you edit. Run `python3 tools/art/intake_test.py`.

## Fence

`tools/art/intake*.py`, `tools/art/intake_dryrun.sh`, `tools/art/intake.test.ts`, `tools/art/intake_fixtures/`, `tools/art/check.ts` and `tools/art/budget*.ts` only if the contract needs a new key, `tools/art/budgets.json`, `tools/art/source/character_kit_atlas.png`, the `scripts` block of the root `package.json` (one added line), `client/public/models/{body_base_*,hair_*,hat_*,glasses_*,top_*,bottom_*,shoes_*,gloves_*,bag_*}.glb`, `client/public/textures/character_kit-*.ktx2`. No docs (a docs task follows): instead list every doc statement your change makes false, with file and line.

## Done check

```
timeout 600 python3 tools/art/intake_test.py
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx vitest run --project tools
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npm run art:check
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx tsc -p tools --noEmit
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx eslint tools/art
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx prettier --check tools/art package.json
```

Plus `art:kit:standin` and `art:intake:dryrun` run to completion (unsandboxed). If the vitest project name differs, find it in the root vitest config.

## Report additions

- Bytes: every kit GLB group and the three KTX2 files; atlas fill.
- The contact sheet path.
- Refit warnings per piece, if any.
- Doc statements now false (file:line).
