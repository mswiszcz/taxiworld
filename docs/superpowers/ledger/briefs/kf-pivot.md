# kf-pivot: placements become saved data, bodies are reached through anchors

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/persona-kit-models`, branch `art/persona-kit-models`, base `7e25df38` (rounds 1 to 8 committed). Same rules as `kf-fit.md` and `ps-common.md` (do not commit; no new dependencies; never read `.env` files; foreground commands with `timeout`; `trash` not `rm`; `rg` not `grep`; temp files in `$TMPDIR`; Blender only with the sandbox off). Repairs happen in Blender; nothing is regenerated.

## Why

Eight rounds of rule tuning did not converge. Every run solves all 38 pieces again, on each body separately, from about 50 shared constants in `fit_core.py`. So a rule changed for one piece moves pieces that were fine, no piece is ever finished, and a correction to one piece cannot stick. The user asked for "one central pivot point so we don't have to refit it every single time". This task makes that the design: a piece is placed ONCE, the placement is saved as data, and any body is reached through anchors on that body.

## Design

### 1. Anchors

`fit_core.anchors(body)` returns named frames, each computed from that body's landmarks and bones only: an origin, three orthonormal axes and a size per axis.

| Anchor             | Used by                     | Must pin                                                                                            |
| ------------------ | --------------------------- | --------------------------------------------------------------------------------------------------- |
| `skull`            | hair, hats                  | the skull's top, width, depth and the forehead line                                                 |
| `eyes`             | glasses                     | the midpoint of the eye centres on the face plane; width = head width at eye height (ears excluded) |
| `torso`            | tops                        | neck base, shoulder line, waist                                                                     |
| `pelvis`           | bottoms                     | waist, hip width, floor                                                                             |
| `foot_l`, `foot_r` | shoes                       | heel on the floor, toe direction, foot length and width                                             |
| `hand_l`, `hand_r` | the shopping bag (`hand_r`) | the grip point and the hand's down axis                                                             |
| `back`             | the backpack                | the point between the shoulder blades on the back surface                                           |

The map from one body's anchor to the same anchor on another body is an affine with per-axis scale and no shear. Decide per anchor whether the scale is uniform (glasses must keep their shape: uniform by width) or per axis, from the measured differences between `body_base_male` and `body_base_female`, and report those numbers.

### 2. Placements file

New committed file `tools/art/placements.json`, one entry per piece name:

- `anchor`;
- the transform from the raw model's own coordinates into anchor space, stored as human-editable parts (rotation, scale, offset);
- `raw`: the first 12 hex digits of the raw GLB's sha256, so a regenerated model cannot silently reuse an old placement;
- `steps`: the ordered repairs and shaping this piece gets, with parameters only where they differ from the kind's default (for example scalp, closed back, lining recolour, low-poly hat with or without a brim and cuff, rebuilt glasses, sleeves, legs, push);
- pieces built from the body instead of a raw shape (gloves, buzz cut) say so here.

Nothing in `fit.py` or `fit_core.py` may name a piece. Whatever is specific to one piece lives in its entry.

### 3. Three commands

- **apply** (the default `art:fit`): reads the entry, places the raw model with `anchor(body) ∘ placement`, runs the entry's steps, exports. It never calls the solver. It refuses, naming the piece, when the entry is missing or the raw hash differs ("raw model changed: run art:fit:propose").
- **propose** (`art:fit:propose <name>`): runs the existing solver on the reference body (`body_base_male`) and writes the entry. It refuses to overwrite an existing entry without `--replace`. This is the only caller of the solver.
- **nudge** (`art:fit:nudge <name> [--up mm] [--forward mm] [--left mm] [--scale pct] [--turn deg] [--tilt deg]`): edits that one entry. Millimetres are on the reference body and are converted to anchor units.

### 4. What may depend on the body

- **Rigid kinds** (hair, hat, glasses, bag, shoes): placed by the anchor only. No solve per body, no push, no edge splitting, no deformation. Repairs may read the body (the low-poly dome, the brim floor, the closed back).
- **Hair** needs no push: the scalp cap under it is hair-coloured, so a raw shell that dips into the skull shows nothing. The scalp cap is built from the target body, as now.
- **Tops and bottoms**: placed by the anchor, then the same deterministic shaping as now (sleeves to the arms, legs, local push), per body.
- **Gloves, buzz cut**: built from the target body, as now.

Delete solver paths that only served a separate solve per body once nothing calls them.

## Tests (`fit_test.py`, pure Python)

- An anchor map carries the reference body's anchor points onto the target body's (eye midpoint to eye midpoint, skull top to skull top, heel to heel), on two fixture bodies of different proportions.
- A placement survives being split into parts and composed again.
- apply is a pure function of (entry, anchors): the same input gives the same output; a different body changes the result only through its anchors.
- nudge `--up 5` raises the fitted bounds 5 mm on the reference body and 5 mm times the anchor's size ratio on the other body, and changes no other entry.
- Refusals: missing entry; changed raw hash; propose over an existing entry without `--replace`.

After the tests pass, break each new rule once and report which test went red.

## Acceptance run

1. Seed all 38 entries with propose on the male body.
2. **Male, apply mode**: for every piece, the output must match the round 8 output in `_fitted/male` (copy that directory aside first): same vertex count and no vertex more than 1 mm away. Print the table. A piece that differs is a bug in the extraction, not a reason to re-tune.
3. **Female, by anchors**: for every piece print the largest vertex distance from the round 8 female solve (bounds delta where the counts differ), run the region check and list rejections with numbers.
4. Render both sheets to NEW paths, `/private/tmp/claude-501/s/598294828706/scratchpad/kitrefs/pivot-sheet-male.png` and `pivot-sheet-female.png`, so the round 8 sheets stay for comparison. Cut them into full-resolution strips with `magick <sheet> -crop 2400x1600 +repage strip-%d.jpg` and LOOK at every cell. Say plainly which female pieces look worse than round 8 and why (anchor definition, or a real difference between the heads).
5. Prove the point of the task: nudge one piece (`glasses_rimmed --up 3`), apply, and show that only that piece's output changed on both bodies (hash every other output before and after). Then undo the nudge.

## Docs

Rewrite "Automatic fit" in `docs/art/Model Delivery.md`: the anchors table, the placements file, the three commands, the steps, what may depend on the body. Obsidian Markdown, every sentence backed by code.

## Fence

`tools/art/fit.py`, `fit_core.py`, `fit_test.py`, `fit_sheet.py`, new `tools/art/placements.json`, `package.json` (scripts `art:fit:propose`, `art:fit:nudge`), `docs/art/Model Delivery.md`. Not `intake_core.py`: if an anchor needs a landmark it lacks, stop and report exactly what.

## Done check

```
timeout 300 python3 tools/art/fit_test.py
timeout 300 python3 tools/art/intake_test.py
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx prettier --check package.json tools/art/placements.json "docs/art/Model Delivery.md"
ruff check tools/art
rg -n '"(hair|hat|glasses|top|bottom|shoes|gloves|bag)_[a-z_]+"' tools/art/fit.py tools/art/fit_core.py   # must print nothing
```

## Report

Under 3,000 characters: the anchor definitions and the male/female numbers behind uniform or per-axis scale; the male table (worst distance per kind, any piece over 1 mm); the female table and rejections; what the female sheet shows worse or better than round 8; the nudge proof; the mutation check; done-check results; what you deleted.
