# Ledger: building restructure

Request (2026-12-03): after five building passes ("still the same on the rooftops"), the user asked to step back and analyse why the bugs recur, then approved the restructure ("go"), and suggested: "free the camera for yourself and do a few screenshots around the map on the rooftop level".

## Analysis (lead, 2026-12-03)

Every building is generated alone. Each piece (parapet, slab, coping, gable, crown, chimney, roof box, facade rows) then reconciles with its neighbours by its own query and tolerance: `party` flags from mapgen, `slabSpans`/`openSpans` (footprint only, height-blind), the gable pass (outlines + crests), `crownExposedWalls` (roof-height probe), chimney seat checks, and mapgen solids. That is six answers to one question ("which stretch of this wall is visible, from what height?"), and they disagree at the edges. Quality flags (`cornices`, `roofShapes`, `roofDetail`) change the envelope (wall top, attic, crowns), so each profile is effectively a separate generator. The shader rebuilds the storey grid from constants by convention. The checks are per symptom, London only, added after the user finds each defect. `cityGeometry.ts` is 2,907 lines and 131 functions, mixing buildings with roads, bridges, water and ramps.

## Decisions

- Restructure approved by the user: 1) envelope (pure data for the whole city), 2) one wall-exposure stage (one function, one set of tolerances), 3) decorations read only from 1+2; quality flags only drop decorations and never move the envelope, 4) a general invariant checker over all four city files × three profiles, in the tests.
- User, 2026-12-03: **the same shape on every device.** Profiles only drop optional decorations; low gets pitched and mansard roofs and the attic. T2 measures the triangles before merging.
- User, 2026-12-03: **whole bays only.** A partly covered bay shows plain wall, and windows are never narrowed. The 159 strips are fixed by snapping bays per stretch from the uncovered end, so every whole uncovered bay keeps its window.
- Lead (technical principles from the spec, §5.3–5.5): mapgen's party flag decides roof topology only, and exposure decides visibility; a GLB landmark model is a neighbour (`Solid`); the checker never reads exposure, and when they disagree the checker wins.
- Spec: `docs/superpowers/specs/2026-12-03-building-restructure.md` (tasks T0–T13).
- taxiworld-fb builds chimney pots, dormers and louvres in `client/src/render/roofKit/` as pure functions: `chimneyPots(tops, seed)` → instances; `dormerFace(SlopeFace with along0)` and `louvreFace(BoxFace)` → a `Quad` with a facade row (texture on the existing faces, no new geometry). It uses `import type { Quad }` from `buildings/quads.ts`. The roof and box decorations call them when the profile's piece set includes `dormer`/`louvre`; pots are an `instances` piece.
- Main moved to `0db1925` (taxiworld-fb's roof-detail art): `ATLAS_ROWS.dormer` = 8 and `louvre` = 9, `storeyMetres(row)` in `facadeAtlas.ts` (already a per-row storey table that the shader uses), and `models/chimneyPot.ts`. T11 builds on `storeyMetres` (it moves to `facades.ts` if the cycle allows) instead of a new `ROW_STOREY`. `cityCheck.ts:215` and `cityGeometry.ts` `storeyHeight` still use the gothic ternary. T0 and T1 rebase onto `0db1925` before merging.
- roofKit amendments (taxiworld-fb, branch `feat/roof-kit` from `bd6aabc`): `chimneyPots(tops)` has no seed (count = clamp(floor(w/0.45), 1, 4)); `SlopeFace`/`BoxFace` carry `color`; `dormerFace` returns `Quad[]` (a dormer quad over whole bays plus plain slate end pieces) or `undefined` (keep the plain quad); the pot material must be double-sided; louvres need boxes ≥ 2.2 m (plant boxes are 1.4 m), and the worker reports the count instead of changing box sizes.
- Survey (`docs/superpowers/ledger/rooftop-survey.md`, 55 shots, 14 classes) → checker rules for T0b, on top of the spec's I1, I2, I6, I7:
  - **I9 No slivers:** no building triangle whose longest edge exceeds its footprint's diagonal, and no near-zero area/edge² (class 1: hairline coping lines across the sky, 12 spots).
  - **I10 No crown between flush neighbours:** no crown or parapet on a wall whose neighbour's top is within 0.3 m (soho 21: a lattice of double parapet rails on one flat roof; class 11: flat strips on roofs, 7 spots).
  - **I11 Roof clutter apart:** roof boxes, chimneys, skylights and patches don't overlap each other, the crown, or the roof edge (class 10, 5 spots).
  - Class 2 (floating coping) → I3/I5; class 6 (building inside another's roof) → I4; class 5 (profile differences) → I8; class 12 (untextured patches) → I7; class 4 (slivers at a neighbour) → I2; classes 7 and 8 → I4/I7, check by eye after T5.
  - Not geometry: class 3 (fog ghosts against the sky, probably the user's "white box") and class 13 (glare) went to taxiworld-fb (skyline/post owner); class 9 (Palace of Westminster) is landmark code, a later task; class 14 (map edge) is noted.
- roofKit done: `feat/roof-kit` at `106420e` (base `bd6aabc`, adds only `client/src/render/roofKit/**`). **Merge it right after T1 lands.** Final interface: `SlopeFace.surface` = `roofSurface(style.roof)`; `break[0]` sits above `eave[0]` (a reversed or zero-length break → `undefined`); dormer u = s − along0 on every piece; `louvreFace` fits lift boxes (736 in London; no plant box qualifies); `chimneyPots(tops)` gives 2 per 0.9 m stack and needs a double-sided material.
- T0 answers (lead): split the Soho test per profile; the checker may take slice OUTLINES from the envelope (an input shape), nothing derived; pieces sunk inside a taller neighbour stay counted.
- taxiworld-fb's fog/glare fix also added `render/flatNormals.ts` (a degenerate flat-shading normal now faces the view). Far sliver triangles in the hoarding mesh (`cityView.ts:538`) produced ~32,000-brightness pixels, which is evidence for I9 beyond buildings.
- User, 2026-12-03: **low's +47 % building triangles from T2 is accepted** (London low 187k → 275k; phone 321k; desktop and phone −1.5 % from dropping the hidden body caps). T2's low baseline rises are reviewed and accepted: they're phone's existing I3 gable-coping and I4 cornice-band defects (T3/T5/T6).
- The user's roads commit `cb15b3e` changed building code (bridge undercroft cap, omitting tall encroaching buildings). T2 ports it into the envelope while merging main.
- T0b findings: the class 1 hairlines are degenerate triangles in the triangulated cornice band (`parapet`), plus some `crown`/`coping` (Soho b827: 26.4 m × 0.14 mm at the soffit). The flat-shading normal of such a sliver is what fx-glare guarded against. I1/I2 counts are mostly outskirt blocks (London desktop I1 6,449, of which 6,430 are outskirts) → T10. I10 was widened to every hidden wall; chimneys or boxes standing in each other moved from I3 to I11.
- T3 departures from spec §1.2, accepted by the lead:
  - `exposeCity(env, solids)` takes the solids as an argument (outskirt solids depend on the profile band);
  - contact kind `"corner"` (a contact shorter than CONTACT_MIN keeps its hiddenTo; crowns respect it, blank lines ignore it);
  - two probe lines, at 0.15 and 0.3 m;
  - the corner-wedge rule (an open stretch of ≤ 1 m at a wall end belongs to the solid within PROBE_OUT);
  - per-metre hiddenTo merged within EXPOSED.
    Landmark solid height = OSM base + height (no model sizes in Node); accepted for now.
- T3's London comparison: exposure is right in every disagreement (landmark models, corner wedges, the band probe reaching only 0.17 m, gables checked pointwise). For T5: a band next to a neighbour WITH an attic must add PARAPET_RISE to that neighbour's hiddenTo (b1391 s2283).
- User, 2026-12-03: **the 159 narrow strips stay plain, with dressing.** They are one-bay walls with < 3 m uncovered, so no whole bay fits. T4 leaves them plain. The `strips` task (with T11) gives the plain wall above a blank line heavier weathering and soot, so it reads as an intentional blank end wall. No narrowed windows.
- T0b merged at `d6ed02f`, with all of I1–I11 live (report: /tmp/claude-501/restructure/t0b-report.md). Lead decisions: I10 widened to every hidden wall (OK); outskirt blocks stay counted in I1/I2/I6 (T10 owns them); outskirts are excluded from I8. London undercroft 2912 shows +3 I1/I2 because the checker doesn't see bridge decks: follow-up, give the checker bridge decks as an input shape. check.london.desktop.test.ts runs ~10 s, at the budget edge; split it if it grows.
- T6 report (dbd95c7): gable-coping I3 is down ~90 % (London 90→9, Soho 34→3, Covent Garden 33→2, Westminster 4→1), nothing rose, and there are +6,152 coping triangles per profile. I6 didn't move: the open roof edges are the 0.45 m gable-fill strip under the parapet band, which has no end caps or inner face. **T5 owns that fix** (to be sent after T5's first report). T6 adds a corner trim for coping ends sunk into the building's own slope, and merges main `f8cf23d`, which conflicts with T0b's recorder and baseline.
- Checker first, so it measures the real defects before the refactor; the refactor runs behind it.
- Deferred onto the new decoration stage: the 159 one-bay blank strips, soot under cornices, and the other session's chimney pots, dormers and louvres (taxiworld-fb holds `cityGeometry.ts` placement until the module boundary is given).
- The low profile's +40 % building triangles is accepted (user).
- The roads/terrain/bridges pass landed on main as `aa0155a` (the user's, made directly in the main checkout). The restructure is based on `aa0155a` or later, not on `40144cb`.
- A reusable dev-only camera harness is committed (it was rebuilt and deleted by five workers already).

## Tasks

| ID     | Tier   | Task                                                                            | Depends    | Status  | Branch                | SHA     |
| ------ | ------ | ------------------------------------------------------------------------------- | ---------- | ------- | --------------------- | ------- |
| survey | opus   | Dev camera harness + rooftop screenshot survey of all four cities               | —          | running | feat/rooftop-survey   |         |
| spec   | opus   | Restructure spec                                                                | —          | done    | docs/restructure-spec |         |
| T0     | opus   | Checker I3–I5 + recorder for all pieces, ratchet test, 4 cities × 3 profiles    | —          | merged  | feat/bld-t0           | a757820 |
| T1     | sonnet | Pure moves T1a–T1e (quads, terrace, roofShape, decor/roofDetail, decor/awnings) | —          | merged  | feat/bld-t1           | bd6aabc |
| T0b    | opus   | Checker I1, I2, I6, I7 + survey rules; delete old cityCheck                     | T0, survey | merged  | feat/bld-t0           | d6ed02f |
| T2     | opus   | envelope.ts + storeys.ts; profile-independent shape; triangle measure           | T1         | merged  | feat/bld-t2           | 6638dfb |
| T3     | opus   | solids.ts + exposure.ts                                                         | T2         | merged  | feat/bld-t3           | 28fda43 |
| T4     | opus   | walls per stretch, whole bays from the uncovered end                            | T3         | running | feat/bld-t4 (bld-t4)  |         |
| T5     | opus   | crowns from exposure; band triangulation (I9); no parapet lattice (I10)         | T3         | running | feat/bld-t5 (bld-t2)  |         |
| T6     | opus   | gables + coping from exposure, pointwise (I3, I6)                               | T3         | running | feat/bld-t6 (bld-t6)  |         |
| T7–T8  | opus   | roof detail, plinth/coping/awnings as decorations                               | T2–T4      | waiting |                       |         |
| T9–T12 | opus   | profiles as piece sets / outskirts / shader storey table / pinnacles+camera     | T4–T8      | waiting |                       |         |
| strips | —      | soot under cornices + dressing on plain strips (with T11)                       | T4, T11    | waiting |                       |         |

Next action (paused 2026-12-03 for the usage limit; all agents stopped): main = `ccc5401`. Resume from the branches:

- T4 `feat/bld-t4` @ `6b4a7b1`: committed but not reported or verified. Run scoped tests and the checker, merge main, gate, merge.
- T5 `feat/bld-t5`: an unverified WIP commit on base `897101e`. The approved plan: crown half deleted, wall-cover half moved to `wallCovers(...)` for T4. Also add the parapet end caps / inner face (I6), 806's band overhang and building 141's corner.
- T6 `feat/bld-t6`: main `f8cf23d` merged at `9f6e60a`, plus an unverified WIP commit (the corner trim in progress). Finish the trim, re-run the checker, gate, merge.
  Then T7 onward.

## Worker runs

| #   | Tier   | Kind   | Task   | Wall time | Outcome              | Notes                                                                                                                                                                                                                                                                                     |
| --- | ------ | ------ | ------ | --------- | -------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | opus   | spec   | spec   | ~10 min   | accurate             | confirmed the diagnosis and found three more envelope leaks (neighbour crests per profile, pinnacles, camera tops); its answer was truncated, so it was re-asked to write a file                                                                                                          |
| 2   | sonnet | impl   | T1     | ~25 min   | clean                | 5 moves, cityGeometry.ts 3,666 → 2,911 lines; attribute hashes for London and Soho × 3 profiles byte-identical; gate 213 files / 3,363 tests; one type-only import back into cityGeometry.ts (`BuildingContext`) for T2 to remove                                                         |
| 3   | opus   | impl   | T0     | ~50 min   | clean                | baseline I3/I4/I5 London desktop 156/367/0 (343 of the I4 are cornice bands 0.11–0.17 m inside taller neighbours); tuned 3 false-positive sources; test files 3–16 s under load 40–105; generator ≈ 60 % of the check time (`crownExposedWalls` ≈ 45 % of that); asked to merge T1 + main |
| 4   | opus   | survey | survey | ~60 min   | merged c837a7f       | 55 shots, 14 classes; the lead gated the branch tip, not the merge, so main broke typecheck (fixed af2f6c2)                                                                                                                                                                               |
| 5   | opus   | impl   | T2     | ~60 min   | clean, merge pending | envelope + storeys; low = phone shape; +831/−668 (280 lines of tests); conflicts with the user's bridge building logic → the worker ports it into the envelope                                                                                                                            |
| 6   | opus   | impl   | T3     | ~45 min   | clean                | solids + exposure, London comparison over 29,431 walls with no case where exposure is wrong; +569/−43                                                                                                                                                                                     |
