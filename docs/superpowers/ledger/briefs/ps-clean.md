# ps-clean: remove the old driver model and fix two intake tool bugs

Read `ps-common.md` in this directory first.

## Changes (exact)

1. Delete `client/public/models/driver.glb`. The client no longer loads it.
2. `tools/art/characters.py`: delete the driver model: `driver_materials`, `driver`, `bake_driver_ao`, the three lines that build and export `driver.glb`, and any helper or import that only they used. The pedestrians keep working exactly as before. Do not run Blender.
3. `tools/art/budgets.json`: delete the `"driver"` family (the entry whose `assets` is `["driver.glb"]`) and remove `"driver"` from every `families` list that names it. Do NOT touch `driver_seat` (a node of the cab) anywhere.
4. Run `rg -n "driver\.glb|\"driver\"|driver_body|driver_arm|hat_flatcap|hair_spiky" tools client/src package.json` and remove what still refers to the deleted model (art check contract entries, capture lists, turntable lists). List every hit you kept and why. `hair_spiky` as a character kit piece name (`hair_spiky.glb`, `PERSONA_PIECE_IDS`, `QUEUE`) stays.
5. `package.json`, script `art:intake`: Blender exits 0 even when the Python script raises. Add `--python-exit-code 1` before `--python` so a failed intake fails the command. Check `art:intake:dryrun` and `art:kit:standin` and the other Blender scripts in `package.json` and `tools/art/*.sh`: add the same flag wherever Blender runs a script without it, and list them.
6. `tools/art/ktx2.sh` line 26: `mktemp "${TMPDIR:-/tmp}/ktx2-XXXXXX.png"` does not randomise on macOS because the template does not end in `X`, so two parallel runs collide. Make the temp file unique on macOS and Linux (for example a `mktemp -d` directory with the PNG inside), keep the existing cleanup, and keep the script's behaviour otherwise.

## Fence

`client/public/models/driver.glb` (delete), `tools/art/characters.py`, `tools/art/budgets.json`, `tools/art/ktx2.sh`, the `scripts` block of `package.json`, and the files step 4 finds under `tools/`. Not `client/src/`, not docs.

## Done check

```
timeout 600 python3 tools/art/intake_test.py
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx vitest run --project tools
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npm run art:check
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx tsc -p tools --noEmit
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx eslint tools
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx prettier --check tools package.json
python3 -m py_compile tools/art/characters.py
bash -n tools/art/ktx2.sh
```

Blender, `basisu` and ImageMagick are not needed and must not be run. Report the doc statements your change makes false (file:line) under Open questions; do not edit docs.
