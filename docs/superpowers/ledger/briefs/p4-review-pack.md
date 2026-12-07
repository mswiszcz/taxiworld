# Brief V — Phase 4 review pack and docs

Read `p4-common.md` in this folder first. Branch `p4-review-pack`. You change tools and docs, not effects. If a capture shows an effect that is broken, do not fix it: report it.

## Requirements

`docs/art/Low-Poly Fidelity Plan.md`: the "Phased plan" paragraph on the scorecard review each phase ends with, and the Phase 4 checklist. The ledger `docs/superpowers/ledger/fidelity-phase4.md` (all of it) is the record of what was built, ruled and left open.

## What to do

1. **Capture tool.** `tools/art/capture.ts` cannot pass `blur`. Add it (and any other dev camera parameter Phase 4 added that it cannot reach: check `client/src/dev/cameraParams.ts`), with tests where the tool has logic.
2. **The pack.** One capture set from the final integration SHA, on desktop, phone and low:
   - `shot=corner` × every `fx` stage; `shot=air` × `boost` and `landing`; `shot=fare` × `scrape`; `shot=water` × `splash`; `shot=traffic` × `boost` (remote ribbon); the drop-off from 175 m (column) and from inside the zone; `&blur=1` on desktop; the worst-case stage task B added.
   - A real portrait phone frame (390 × 844) for pickup and drop-off plates, taken the way the plates task did (see its ledger row).
   - The same set from the Phase 4 base `a63418c8` where the stage existed there, for a before and after.
   - A contact sheet: reference | before | after per stage, with the reference frames from `docs/gdd/reference/` each effect's spec section names. Use the existing contact sheet and diff tooling (`tools/art/diff.ts`, `npm run art:diff`); do not write a second one.
   - Captures stay outside git (plan decision D13); only tables go in docs. Put the set in `tools/art/captures/` (untracked) and give the path.
3. **Scorecard.** Score each profile's pack with the look scorecard in `docs/art/fidelity/Fidelity Gap - Art Direction.md` (pass is ≥ 24 of 30 with no criterion at 0). Score honestly; name what loses points. Record the table in the doc the earlier phases used for theirs (find it: `rg -n "scorecard" docs/art`).
4. **Budget table.** From `__camera.stats`: calls and live tris over `fx=none` per stage and profile, against 14 / 10 / 8 calls and 12k / 6k / 3k tris. Record it next to the scorecard.
5. **Plan.** In `docs/art/Low-Poly Fidelity Plan.md` tick the Phase 4 items that are done, and under each write one line on what shipped and where it deviates from the spec, taken from the ledger's rulings (flame length, blue nitro, plates in the world, boost onset and colour shift under 4.9 and 4.5, and so on). Leave an item unticked if its acceptance is not met, and say what is missing.
6. **Docs.** `docs/art/Game Feel.md` and `docs/art/UI and VFX.md`: read both end to end against the code as merged and fix what is stale, duplicated or contradicts another section after eleven merges (each task edited them separately). `docs/architecture/Client.md`, effects part, the same. Obsidian-flavoured Markdown, links between the notes.
7. **Hand checks.** List what a capture cannot prove and a person must check on a device: reduced motion (boost shift, blur, plates, coins, rings), the boost onset in motion, no stuck tint after match end or respawn mid-boost, first-use hitches, the landing ring in motion and on grass, the gold drop-off band on bright pavement on low, scrape sparks on low. Put the list at the end of the scorecard section.

## Fence

`tools/art/capture*`, docs under `docs/art/` and `docs/architecture/Client.md`. No client code.

## Done check

- The pack path, the contact sheet path, the scorecard and budget tables, and a list of every stage that fails to read or is over budget, with the image name.
- `npm run lint`, `npm run typecheck`, tests for the capture tool.
