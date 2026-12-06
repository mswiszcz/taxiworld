# HUD, map and GPS adjustments

Branch `feat/hud-map-gps`, base `77f2e969`.

## Decisions

- Floating names: only the shortcut signs ("SHORTCUT / NAME" sprites above each gate) go. The gate posts, the cab name tags and the landmark names on the minimap stay. The DROP-OFF label stays.
- Metres to the destination: shown in the DROP-OFF label's kicker ("DROP-OFF · 350 M"), removed from the objective chip. The chip shows its detail line ("Hurry!") again.
- Map perspective: the follow discs (small, medium, touch) become a sat-nav view. The map turns so the driving direction is up and is tilted away from the driver. The look-ahead shift (`LOOK_AHEAD`) is removed. Full and see-through stay flat and north-up.
- See-through map: no fill at all behind the roads.
- GPS: a party setting `gps` (host, default on) and a personal setting (default on, saved). GPS is on only when both are on. Off hides the route ribbon, the minimap route and the guide arrow. The minimap flag, the beacon and the straight-line distance stay.

## Pitfalls

- The client vitest environment is node: no DOM and no canvas. Behaviour that must be tested lives in a pure function.
- When a signature changes, `rg` its callers in tests too.
- `client/src/play/match.ts`, `client/src/ui/hud.ts` and `client/src/styles.css` are edited by several tasks in parallel. Touch only the lines your brief names.
- Screenshots are never committed.

## Tasks

| #   | Task                                      | Tier  | Branch       | Status | Verified SHA | Next action |
| --- | ----------------------------------------- | ----- | ------------ | ------ | ------------ | ----------- |
| T1  | Remove the shortcut signs                 | haiku | `hmg-signs`  | merged | 18db070e     | none        |
| T2  | Metres in the DROP-OFF label              | haiku | `hmg-metres` | merged | 623f5e4e     | none        |
| T3  | Sat-nav discs, see-through without a fill | opus  | `hmg-map`    | merged | 1c759971     | none        |
| T4  | GPS setting (party and personal)          | opus  | `hmg-gps`    | merged | d96bbc9d     | none        |
| T5  | Docs                                      | haiku | integration  | done   | 6392f19f     | none        |
| T6  | Visual pass on the GPU box                | opus  | integration  | done   | 4183710a     | none        |
| T7  | Review of the merged range                | opus  |              | done   | 2e2117b2     | none        |

## Worker runs

| #   | Tier   | Kind   | Task                                    | Wall time | Outcome  | Notes                                                                                                                                  |
| --- | ------ | ------ | --------------------------------------- | --------- | -------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | haiku  | recon  | labels and distance readout             | 1 min     | accurate |                                                                                                                                        |
| 2   | haiku  | recon  | minimap                                 | 1 min     | accurate |                                                                                                                                        |
| 3   | haiku  | recon  | GPS and settings pipeline               | 1 min     | accurate |                                                                                                                                        |
| 4   | haiku  | impl   | T1 shortcut signs                       | 4 min     | clean    |                                                                                                                                        |
| 5   | haiku  | impl   | T2 metres in the label                  | 6 min     | clean    | brief gap: lead did not `rg` the other two callers of `beacon.show` (dev camera tool, lesson markers); worker stopped at the fence     |
| 6   | opus   | impl   | T4 GPS setting                          | 9 min     | clean    | brief gap: fence missed `client/src/main.ts` (the match setup had no way to read party settings); worker asked first                   |
| 7   | opus   | impl   | T3 sat-nav discs                        | 17 min    | clean    | captured on the GPU box; fare shots partly synthetic (real Minimap class in the live HUD slot); hid the N badge on the see-through map |
| 8   | haiku  | docs   | T5 docs                                 | 6 min     | clean    | its "looks wrong" list found the GPS-off straight line on the minimap before the reviewer did                                          |
| 9   | opus   | review | T7 merged range                         | 9 min     | accurate | S1/S2/S3 0/2/11                                                                                                                        |
| 10  | opus   | visual | T6 GPU-box pass                         | 15 min    | accurate | 3 S2 (label behind the chip up close, phone kicker 6 px, GPS-off line), 6 S3; tilt too subtle to see                                   |
| 11  | haiku  | impl   | review fix batch 1 (8 items)            | 5 min     | clean    | brief gap: lead called a server test a duplicate without reading it                                                                    |
| 12  | sonnet | verify | fix batch 1                             | 1 min     | accurate | 3 S3, one of them the lead's wrong delete                                                                                              |
| 13  | haiku  | impl   | review fix batch 2 (4 items)            | 3 min     | clean    |                                                                                                                                        |
| 14  | opus   | impl   | visual fixes (5), resumed visual worker | 45 min    | clean    | label kept in view, phone size, stronger tilt, rim flag, menu height; briefly overwrote an existing test file and restored it          |
| 15  | sonnet | verify | visual fix commit                       | 2 min     | accurate | 0 S1/S2, 7 S3                                                                                                                          |
| 16  | haiku  | impl   | cleanup batch 3 (4 items)               | 2 min     | clean    |                                                                                                                                        |
