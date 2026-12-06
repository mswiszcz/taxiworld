# Ledger: gameplay adjustments

Integration branch `feat/gameplay-adjustments` (worktree `.claude/worktrees/gameplay-adjustments`), base `9e27da6`. Advisor trial: on (asked; not confirmed).

## Decisions

- **Last fare.** Public shifts and party rounds without a shared clock: when the shift clock reaches zero with a passenger on board, the shift stays open at 0:00 until that fare ends (drop-off, fare timer, poach). A drop-off on the last fare pays in full, adds no time bonus and never continues to a next stop. Shared-clock party rounds keep their own 15 s overtime.
- **Tips and combo** sit in a left column, vertically centred between the top-left panels and the minimap, and are larger. Touch keeps its current sizes and top-left placement.
- **Metres left** is road distance along the planned route (straight line when there is no route), shown in the objective chip while carrying.
- **Minimap key.** `M` cycles small → medium → full → overlay → small. Mute loses its key and stays in the pause menu (user's choice). The mode is not persisted. Touch stays on small.
- **Minimap modes.** Small is today's. Medium is a larger circle following the cab. Full is a rectangle inset 20px from each screen edge showing the whole city, north up. Overlay is the full map with a 10% black background and roads only, so the game shows through.
- **Landmark glyphs** reuse the passport marks: ○ not stamped, ● stamped, ★ gold. The full and overlay maps add the landmark name.
- **Top player.** The crown pin leaves the minimap. Lead's reading of "on the map": the off-screen crown pointer, the name-tag crown and the board crown stay. Flagged to the user.
- **Shift-end camera.** Public play only. On `shiftOver` the camera glides (about 1.4 s) to a shot outside the driver's window and the driver turns to it; the results card opens when the glide ends; reduced motion cuts. The driver model has no head node, so the turn is code-only.
- **Review fixes.** A parked (disconnected) cab is never on a last fare; no pickup once an unshared clock is at zero; the rank banked at shift end counts money earned that tick. The driver shot is released when a snapshot shows the player on shift again.
- **Open with the user.** The driving school has no mute control now that `M` is the map key (it has no pause menu).
- T3b and T4 both edit `match.ts` in parallel, in named, disjoint regions (lead's exception to the disjoint-files rule).

## Pitfalls (paste into every brief)

- Never symlink `node_modules`; it is already cloned into your worktree.
- Prefix npm and npx with `npm_config_cache=$TMPDIR/npm-cache`.
- Other sessions load this machine. Run only the scoped checks in your brief, never the whole suite.
- No comments in code. No tests for constants, schemas or config. Spec descriptions at most 40 characters; contexts start with "when", "with" or "without".
- No new dependencies. No alias functions. Remove code your change leaves unused.
- Never put `.env` in a command.

## Tasks

| #   | Tier   | Task                                       | Status                          | Next action                             |
| --- | ------ | ------------------------------------------ | ------------------------------- | --------------------------------------- |
| T1  | opus   | server: last fare                          | merged 2d0dcd8                  | none                                    |
| T2  | haiku  | HUD: action column, metres left, last fare | merged 7bdf461                  | none                                    |
| T3a | haiku  | pure minimap modules                       | merged 75e8248                  | none                                    |
| T3b | opus   | minimap modes, glyphs, M key, crown pin    | merged 77219eb                  | none                                    |
| T4  | opus   | shift-end camera and driver look           | merged 0051c64                  | none                                    |
| D   | haiku  | docs                                       | merged f1d890f                  | follow-up after F2                      |
| R   | opus   | review of 9e27da6..0051c64                 | done: S1 1, S2 4, S3 8          | none                                    |
| F1  | opus   | server review fixes (findings 2, 3, 4)     | merged c0ea558                  | none                                    |
| V   | opus   | visual pass                                | merged caf1af8                  | none                                    |
| F2  | haiku  | client review fixes (1, 6 to 13)           | merged f25e276                  | none                                    |
| VF  | sonnet | verify the fix rounds                      | done: all fixed, 1 new S2, 2 S3 | lead fixed the S2 and one S3 in 9ae08ea |
| M   | opus   | merge main (daily events, school lessons)  | merged ef5a201                  | none                                    |
| G   | lead   | gate on ef5a201 (contains main 85d06c4)    | passed                          | none                                    |

## Worker runs

| #   | Tier   | Kind   | Task                           | Wall time  | Outcome          | Notes                                                                                                                                                        |
| --- | ------ | ------ | ------------------------------ | ---------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | haiku  | recon  | shift end and rides            | 1 min      | accurate         |                                                                                                                                                              |
| 2   | haiku  | recon  | minimap, landmarks, keys       | 1.5 min    | accurate         | found M already bound to mute                                                                                                                                |
| 3   | haiku  | recon  | bonus and combo HUD            | 2 min      | accurate         |                                                                                                                                                              |
| 4   | haiku  | recon  | destination UI and top player  | 2 min      | accurate         |                                                                                                                                                              |
| 5   | haiku  | recon  | camera and driver model        | 2 min      | accurate         | said the driver has no head node; the T4 worker split one at runtime                                                                                         |
| 6   | haiku  | impl   | T3a pure minimap modules       | 6 min      | clean            |                                                                                                                                                              |
| 7   | haiku  | impl   | T2 HUD                         | 8 min      | clean            | visual pass later found the column overflows with 4 tips (brief gap: sizes not checked against height)                                                       |
| 8   | opus   | impl   | T1 last fare                   | 8 + 4 min  | fixed            | brief gap: fence missed economy.test.ts; review later found 3 seams (parked cab, pickup at zero, stale rank) the brief's rule list did not cover (brief gap) |
| 9   | opus   | impl   | T3b minimap                    | 12 + 5 min | fixed            | brief gap: "same marker size in every mode" was wrong for the big maps                                                                                       |
| 10  | opus   | impl   | T4 driver shot                 | 27 + 8 min | fixed            | brief gap: prompt and Enter were live during the glide; review S1 (no release on reconnect) also a brief gap                                                 |
| 11  | haiku  | docs   | docs                           | 5 min      | clean            | lead corrected one sentence (public only vs unshared party too); 3 code notes, 1 real                                                                        |
| 12  | opus   | review | merged range                   | 6 min      | S1 1, S2 4, S3 8 | all confirmed so far; no tests run by the reviewer                                                                                                           |
| 13  | opus   | impl   | F1 server review fixes         | 4 min      | clean            | each finding failed a test first                                                                                                                             |
| 14  | opus   | visual | visual pass                    | 18 min     | clean            | 3 overlaps fixed; touch results card cut off at 390px (not fixed)                                                                                            |
| 15  | haiku  | impl   | F2 client review fixes         | 4 min      | clean            | the one defect was in the lead's fix text: results guard read a stale snapshot (brief gap)                                                                   |
| 16  | sonnet | verify | fix rounds                     | 3 min      | accurate         | found the stale-snapshot S2 and a one-frame map stretch                                                                                                      |
| 17  | haiku  | docs   | docs follow-up                 | 2 min      | clean            |                                                                                                                                                              |
| 19  | opus   | merge  | main (persona) into the branch | 40 min     | clean            | moved the head turn onto the persona rig's bones; two personas checked on the GPU box                                                                        |
| 18  | opus   | merge  | main into the branch           | 6 min      | clean            | ported daily-event street marks to all four map modes, added a scale test                                                                                    |

## Verification

- Second merge of `main` (persona replaces the fixed drivers) at `6956376`: the runtime neck split is gone; the head turn rotates the persona rig's neck and head bones. Gate `npm run remote:gate -- 6956376`: install, test (90 s), typecheck and lint all pass. Squashed onto `main` from that tree.

- Gate `npm run remote:gate -- ef5a201` on the homelab box: install, test (87 s), typecheck and lint all pass. `ef5a201` contains `main` at `85d06c4`.
- Seen on the GPU box by workers and read by the lead: four minimap modes, landmark rings on medium and full, the see-through map, the tip and combo column with four tips at 1440x900, the driver shot behind the results card.
- Not seen in a browser: the reconnect release of the driver shot, daily-event street marks on the full and see-through maps, the gold star and stamped dot (seen by the visual worker only), the touch layout on a real phone.

## Left open

- The driving school has no mute control (user's call).
- On a 844x390 phone the results card covers the driver shot and its "Back to garage" button is cut off (the cut-off predates the shot; not fixed here).
- Tips earned in the last second of a shift vanish at shift end, because the column hides off shift to keep the driver shot clear.
- The off-screen crown pointer, name-tag crown and board crown stay; only the minimap pin was removed (lead's reading of the request).
