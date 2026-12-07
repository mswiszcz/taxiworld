# Waterfront and landmarks (Fidelity Plan 6.2 and 6.3)

Branch `feat/waterfront-landmarks`, base `0f37ed81`. Source: [[Low-Poly Fidelity Plan]] items 6.2 and 6.3, [[Fidelity Gap - Environment]] T11 and T13, [[Fidelity Gap - Art Direction]] T10.

Status: reopened 2026-12-07 for piers (T9). First close: Gate on `731555d4`: 6,812 tests in 327 files, typecheck and lint pass on the homelab box. 6.3 done; 6.2 partial (no piers).

## Decisions

The user set the goal and asked not to be stopped for questions; these are the lead's calls.

- **Low-end first.** Every item has a `phone` and `low` form. No new draw calls, textures or materials. See `briefs/wl-common.md`.
- **Models stay Blender scripts.** Landmarks are built by `tools/art/landmarks.py`, props by `tools/art/city_props.py` and `tools/art/prop_atlas.py`. Tripo is not used: every piece here is a tune of a scripted model or a small original prop that fits the existing atlas.
- **Parapet and physics.** The shore collider already exists: `CollisionWorld.shoreWalls` holds every `Waterfront.edges` segment at zero width. The parapet is drawn on exactly those edges and entirely on the river side of each edge, so the cab stops where the stone starts. Physics does not change.
- **Lamps stand on the parapet**, on small piers, every 18 m. They are visual only: the cab cannot reach them, so they have no collider and are not smashable.
- **Piers at promenade level (T9).** A pier at the water cannot be seen, so the pier is a viewing jetty on tall piles at the coping, with a moored `boat_sail` beside it (ENV-19). The first attempt was removed. Measured in T5: the Thames wall is about 21 m tall in every map (median 21.4 to 21.8 m; at most 14 m of shore is under 4 m). A pier at the water is a speck under a cliff that no road can see, so the pier prop and its code were removed.
- **Water colour.** Texture ramps from `#1D7FD8` (trough) to `#3FA9F5` (swell) with near-white crests; the terrain's water node colour follows.
- **Landmark budget.** At most 15,000 triangles per model (`tools/art/budgets.json`), and each tuned model grows by at most 2,000 triangles over today.
- **Palace turrets** are `palace_pinnacle` instances at three times the pinnacle scale, every 30 to 40 m along the river front only.
- **Viewpoints.** Three London viewpoints (position on a drivable road plus heading) where Elizabeth Tower or the Eye fills at least 8 % of frame height at the Close chase framing. They feed fare routes: the server offers fares whose route passes each viewpoint along its heading.

## Pitfalls

- A model's axis and origin are part of any contract between the Blender script and the code that places it. State both.
- Before changing a function signature, `rg` its callers in tests too.
- Never chain a commit after a merge without `&&`.
- Screenshots committed to git: JPEG, capped (see `briefs/wl-common.md`).
- Geometry authored blind is wrong: every art or geometry task looks at a rendered still before it commits.
- A visual effect asked for by name gets a measurable floor (8 % of frame height; parapet 1.1 m; lamps every 18 m).

## Tasks

| #   | Task                                                                   | Tier  | Branch                  | Depends | Status     | Verified SHA | Next action      |
| --- | ---------------------------------------------------------------------- | ----- | ----------------------- | ------- | ---------- | ------------ | ---------------- |
| T1  | Landmark models: tower, Eye, pinnacles, palace turrets                 | opus  | `wl-landmarks`          |         | merged     | 55f18b51     | none             |
| T2  | Landmark viewpoints, measured, fed to fare routes                      | opus  | `wl-viewpoints`         |         | merged     | 0a00f9e5     | none             |
| T3  | River-wall parapet and coping                                          | opus  | `wl-parapet`            |         | merged     | 4227c3e4     | none             |
| T4  | Water colour                                                           | haiku | `wl-water`              |         | merged     | 6a975fc0     | none             |
| T5  | Embankment lamps and piers                                             | opus  | `wl-lamps`              | T3      | pending    |              | after T3         |
| T6  | Visual pass on the GPU box, all three profiles                         | opus  | integration             | T1–T5   | done       |              | fix round F3     |
| T7  | Review of the merged range                                             | opus  | integration             | T1–T5   | done       |              | fix round F1, F2 |
| T8  | Docs                                                                   | haiku | integration             | T7      | done       |              | fix round F1, F2 |
| F1  | Review fixes: one projection, approach fares, small items              | haiku | `wl-f1`                 | T7      | merged     | 5ec01f5b     | none             |
| F2  | Review fixes: one deck builder, gap rule proven both ways              | opus  | `wl-f2`                 | T7      | merged     | 9e640ffd     | none             |
| F3  | Visual fixes: wall dips, river-view draw calls, turret size, kind type | opus  | `wl-f3`                 | T6      | merged     | 4b05b559     | none             |
| T9  | Piers at promenade level with a moored sailboat each                   | opus  | `feat/waterfront-piers` |         | dispatched |              | verify           |

## Review of T1–T4 (range `0f37ed81..6debc940`)

S1/S2/S3 1?/8/7. Fixed in F1 and F2: duplicate `projectLatLon`; duplicate deck builder; forced approach destination on every spawn at the stop; test-only `approachShare` parameter; optional `Restyle.turrets`; copied error text; the gap rule tested in one direction only. Left as decided or measured: approach share comes out of the hotspot share (the brief asked for it); phone keeps the full parapet (+788 triangles over the old wall, measured); `parapetRuns` stay per run, T5 walks chains by shared endpoints; viewpoint headings stay in degrees like the other landmark tables.

## Second review (T5 and the fix round) and visual pass

Sonnet review: S1/S2/S3 0/0/5; the `string` kind type goes into F3, the rest left. Visual pass at `d63b607d`, all 8 targets reached on desktop, phone and low: 5 pass. S2: river-facing views draw 1 to 2 more calls (chase shots +0); a lamp stands in two old wall dips and the parapet traces them; the far bank's coping and lamps are 2 to 4 px across a 21 m wall (old terrain, left for the user). S3: turrets heavy from the bridge deck (F3), crest tiling at grazing angles (left), wavy wall top by the palace (left). Triangles in chase shots: desktop +2,100 to +3,400, phone +1,850 to +2,900, low −1,300 to −2,700.

## Worker runs

| #   | Tier   | Kind   | Task                      | Wall time            | Outcome  | Notes                                                                                                                                                                                                                                                                                                                                                                |
| --- | ------ | ------ | ------------------------- | -------------------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | haiku  | recon  | landmarks touch points    | 2 min                | accurate |                                                                                                                                                                                                                                                                                                                                                                      |
| 2   | haiku  | recon  | waterfront touch points   | 3 min                | accurate |                                                                                                                                                                                                                                                                                                                                                                      |
| 3   | haiku  | impl   | T4 water colour           | 4 min                | clean    | brief gap: lead's ledger files were not prettier-clean, worker's lint run flagged them                                                                                                                                                                                                                                                                               |
| 4   | opus   | impl   | T1 landmark models        | 30 min               | clean    | brief gap: `roofline` named in the wrong file and unfit for sawtooth palace footprints, worker built runs instead; found the 3 MB model total has 3 kB left                                                                                                                                                                                                          |
| 5   | opus   | impl   | T3 parapet                | 45 min               | clean    | low profile lost 9,474 triangles by merging runs; `openShore` repeats physics' private deck builder (fence kept physics.ts out: brief gap), one 6 cm mitre onto land at a polygon spike                                                                                                                                                                              |
| 6   | opus   | impl   | T2 viewpoints             | 55 min               | clean    | brief gap: fence left out `simulation.ts`, where the road graph lives; the lead's approval crossed with the worker's turn. `projectLatLon` now exists in shared and in the client (fix with the review round). Five approaches measured at 0 % visible, reported instead of lowering the bar                                                                         |
| 7   | opus   | review | T1–T4 merged range        | 8 min                | accurate | S1? 1, S2 8, S3 7; two S2 were recorded decisions                                                                                                                                                                                                                                                                                                                    |
| 8   | haiku  | impl   | F1 review fixes           | 5 min                | clean    | five numbered items done exactly                                                                                                                                                                                                                                                                                                                                     |
| 9   | opus   | impl   | F2 deck builder, gap rule | 7 min                | clean    | measured the reviewer's S1 away: no gap in any Thames map stops a car (36 open pieces in london, 12 in westminster); brief gap: lead's test rule ignored the intended 0.5 m margin, worker widened it to 0.6 m and said so; `openShore` 6 to 10 ms                                                                                                                   |
| 10  | opus   | impl   | T5 lamps and piers        | 26 min + 9 min       | fixed    | brief gap: lead specified a pier at water level without measuring the wall height (21 m), and gave the lamp no minimum thickness; one fix round, pier removed                                                                                                                                                                                                        |
| 11  | sonnet | review | T5 and fix round          | 4 min                | accurate | S3 5                                                                                                                                                                                                                                                                                                                                                                 |
| 12  | opus   | visual | T6 visual pass            | 37 min               | clean    | all 8 targets, three profiles, base comparison; found the lamp-in-notch defect and the river-view draw calls that tests and the implementer's own captures missed                                                                                                                                                                                                    |
| 13  | opus   | impl   | F3 visual fixes           | 45 min, three rounds | fixed    | brief gap: lead fenced physics out before the cause was known, then specified a narrow probe rule that left 144 of 205 sunken run ends; worker measured, stopped twice at the stop conditions and proposed the rule that works. Lead's lamp notch rule failed on the worst dip, worker replaced it. Draw-call finding traced to the existing prop batches (accepted) |
| 14  | haiku  | docs   | T8 docs                   | 7 min                | fixed    | six files, every claim checked against code; lead fixed 6.3 (marked partial because the measured numbers were only in worker reports, not in the ledger: brief gap) and added the measurements table                                                                                                                                                                 |
