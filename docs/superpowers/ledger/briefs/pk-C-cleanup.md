# C — Remove what the pack swap left unused (Opus)

Read `docs/superpowers/ledger/briefs/pk-common.md` first and follow it (skip its Blender and visual sections unless you change an asset).

**Workspace:** `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/pk-cleanup`, branch `pk/cleanup`, base `91a1ddd480dbced08b462ec2960780f27381f679`.

## Goal

The pack swap replaced the crowd figures, traffic cars, trees and many street props. Remove everything that is now unused, so no dead code, assets or data rows remain ("replace, don't deprecate"). Behaviour must not change: every figure, car and prop renders as it does at the base.

## Candidates reported by the workers (verify each before deleting)

1. Crowd painted faces: `crowdFace`, the face map/material/shader path in `client/src/render/models/{people,crowdMaterial}.ts`, `tools/art/crowd_faces.ts` and its test and npm script, the `crowd-*.ktx2` atlas and its face rows, and its entry in `tools/art/check.ts`.
2. Old crowd intake path: `intake.py`'s crowd-figure path and the old figure name list in `intake_core.py` (the pack figures come from `tools/art/pack_crowd.py`). Keep `art:intake:dryrun` and `python3 tools/art/intake_test.py` green, adjusting them only where they test the removed path.
3. Unused tiles `barrel_staves` and `chalkboard` with their `textures.tsv` rows, and the Tripo `assets.tsv` rows for props now taken from the pack (bench, bin, bollard, lamp_post, tree_*, cafe_set, parasol, a_board, barrel, crate_stack, bush, hedge, guard_rail).
4. Anything else in `tools/art/` or `client/src/` whose last user was a replaced model (old generic traffic car shapes are already gone from `vehicles.py`; check `vehicle_atlas.py` cells).

Caution, measured by the lead: `dressed(` and the colour-zone path are still used by the persona kit (`client/src/render/persona/`), `landmarkView.ts`, `cityView.ts` and `passengers.ts`, and the pack crowd now uses the top/bottom zones for clothing tint. Do not remove zones or `dressed`. For each candidate, `rg` the whole repo (code, tests, `package.json`, docs) first; if something still uses it, keep it and list it.

## Fence

Any file that only the removed items use, plus the lines that reference them (imports, registries, check lists, npm scripts, tsv rows). Docs: delete or correct sentences in `docs/` that describe removed things (one line each; the docs worker rewrites the art docs later). No asset regeneration except removing files.

## Done check

```sh
timeout 600 npm run art:check
timeout 900 npx vitest run --project client
timeout 600 npx vitest run tools
timeout 600 python3 tools/art/intake_test.py
timeout 600 npm run art:intake:dryrun   # revert fixture files it rewrites
timeout 600 npm run typecheck
timeout 600 npm run lint
```

Report: the removed list (file or symbol, why it was dead), the kept list (with the user that keeps it), and bytes removed from `client/public`.
